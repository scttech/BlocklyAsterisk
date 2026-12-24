// Serves the built editor and deploys dialplans to the phone lab.
// No dependencies: it writes extensions.conf to the folder shared with Asterisk,
// then reloads through the Asterisk Manager Interface (AMI).
import { createReadStream } from 'node:fs';
import { copyFile, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const GENERATED = '; Made with Blockly Asterisk';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.cur': 'image/x-icon', '.mp3': 'audio/mpeg',
};

// Log in, run each CLI command, and return their output.
export function runCommands({ host, port, user, secret }, commands) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, host);
    const results = [];
    const actions = [
      `Action: Login\r\nUsername: ${user}\r\nSecret: ${secret}\r\nEvents: off`,
      ...commands.map((c) => `Action: Command\r\nCommand: ${c}`),
    ];
    let buffer = '';
    let sent = 0;
    const fail = (message) => {
      socket.destroy();
      reject(new Error(message));
    };
    const send = () => socket.write(`${actions[sent++]}\r\n\r\n`);

    socket.setTimeout(5000, () => fail('Asterisk did not answer.'));
    socket.on('error', () => fail('Could not reach Asterisk. Is the phone lab running?'));
    socket.on('close', () => reject(new Error('Asterisk closed the connection.')));
    socket.once('data', () => {
      send(); // The first data is the AMI banner.
      socket.on('data', (data) => {
        buffer += data;
        let end;
        while ((end = buffer.indexOf('\r\n\r\n')) >= 0) {
          const message = buffer.slice(0, end);
          buffer = buffer.slice(end + 4);
          if (!message.startsWith('Response:')) continue;
          if (sent === 1 && !message.startsWith('Response: Success')) return fail('Asterisk refused the login.');
          if (sent > 1) results.push(message.match(/^Output: .*$/gm)?.map((l) => l.slice(8)).join('\n') ?? '');
          if (sent < actions.length) send();
          else {
            resolve(results);
            socket.end();
          }
        }
      });
    });
  });
}

// An AMI message ("Name: value" lines) as an object.
const fields = (message) => Object.fromEntries(message.split('\r\n').map((line) => {
  const colon = line.indexOf(':');
  return [line.slice(0, colon), line.slice(colon + 1).trim()];
}));

// The parts of Asterisk's events that the editor shows, or null to ignore one.
export function callEvent(message) {
  const e = fields(message);
  const call = e.Uniqueid;
  const phone = e.Channel?.match(/^PJSIP\/(.+)-[0-9a-f]+$/)?.[1];
  if (e.Event === 'Newexten') {
    return { type: 'step', call, phone, context: e.Context, extension: e.Extension,
      priority: Number(e.Priority), app: e.Application };
  }
  if (e.Event === 'DTMFEnd' && e.Direction === 'Received') return { type: 'key', call, phone, key: e.Digit };
  if (e.Event === 'Hangup') return { type: 'hangup', call, phone };
  return null;
}

// Stay logged in and report call events until "close" is called.
export function watchCalls({ host, port, user, secret }, onEvent, onClose) {
  const socket = connect(port, host);
  let buffer = '';
  socket.on('error', () => {});
  socket.on('close', onClose);
  socket.once('data', () => {
    socket.on('data', (data) => {
      buffer += data;
      let end;
      while ((end = buffer.indexOf('\r\n\r\n')) >= 0) {
        const message = buffer.slice(0, end);
        buffer = buffer.slice(end + 4);
        if (message.startsWith('Response: Error')) return socket.destroy();
        const event = message.startsWith('Response:') ? { type: 'ready' } : callEvent(message);
        if (event) onEvent(event);
      }
    });
    socket.write(`Action: Login\r\nUsername: ${user}\r\nSecret: ${secret}\r\nEvents: on\r\n\r\n`);
  });
  return { close: () => socket.destroy() };
}

// How many steps each context should have once loaded.
export function countSteps(dialplan) {
  const contexts = new Map();
  let current;
  for (const line of dialplan.split('\n')) {
    const header = line.match(/^\[([A-Za-z0-9_-]+)\]/);
    if (header) contexts.set((current = header[1]), contexts.get(current) ?? 0);
    else if (current && /^\s*(exten|same)\s*=>/.test(line)) contexts.set(current, contexts.get(current) + 1);
  }
  return contexts;
}

async function deploy(dialplan, { dialplanDir, ami }) {
  const file = join(dialplanDir, 'extensions.conf');
  // Keep a copy of a hand-written dialplan before replacing it.
  const previous = await readFile(file, 'utf8').catch(() => null);
  const backedUp = previous !== null && !previous.startsWith(GENERATED);
  if (backedUp) await copyFile(file, `${file}.bak`);
  await writeFile(file, dialplan);

  const expected = [...countSteps(dialplan)].filter(([, steps]) => steps > 0);
  const [, ...shown] = await runCommands(ami, ['dialplan reload', ...expected.map(([c]) => `dialplan show ${c}`)]);
  // Asterisk skips lines it can't read, so compare what it loaded with what was sent.
  const warnings = expected.flatMap(([context, steps], i) => {
    const loaded = Number(shown[i].match(/\((\d+) priorit/)?.[1] ?? 0);
    return loaded === steps ? [] : [`Asterisk loaded ${loaded} of ${steps} steps in "${context}".`];
  });
  return { warnings, backedUp };
}

// The editor is only for this computer. Checking these headers stops other web
// pages from using your browser to change the dialplan.
function isLocal(request) {
  const { host, origin } = request.headers;
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '')) return false;
  return !origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readBody(request, limit = 200_000) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > limit) throw new Error('That dialplan is too large.');
  }
  return body;
}

export function createEditorServer({ webDir, dialplanDir, ami }) {
  let queue = Promise.resolve(); // One deploy at a time.

  return createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (!isLocal(request)) return json(response, 403, { error: 'Only available from this computer.' });

    if (path === '/api/status' && request.method === 'GET') {
      try {
        await runCommands(ami, []);
        return json(response, 200, { ready: true });
      } catch (error) {
        return json(response, 200, { ready: false, error: error.message });
      }
    }

    // Server-sent events: the browser reconnects by itself if Asterisk restarts.
    if (path === '/api/trace' && request.method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      response.write('retry: 3000\n\n');
      const watcher = watchCalls(ami,
        (event) => response.write(`data: ${JSON.stringify(event)}\n\n`),
        () => response.end());
      response.on('close', () => watcher.close());
      return;
    }

    if (path === '/api/deploy' && request.method === 'POST') {
      if (request.headers['content-type'] !== 'text/plain') return json(response, 415, { error: 'Expected text/plain.' });
      try {
        const dialplan = await readBody(request);
        if (!dialplan.startsWith(GENERATED)) return json(response, 400, { error: 'Not a dialplan from this editor.' });
        const result = queue.then(() => deploy(dialplan, { dialplanDir, ami }));
        queue = result.catch(() => {});
        return json(response, 200, await result);
      } catch (error) {
        console.error(error);
        return json(response, 500, { error: error.message });
      }
    }

    const file = join(webDir, normalize(path === '/' ? '/index.html' : path));
    const found = file.startsWith(normalize(webDir + sep)) && (await stat(file).catch(() => null))?.isFile();
    if (!found) return json(response, 404, { error: 'Not found' });
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {
    PORT = '8080', WEB_DIR = 'dist', DIALPLAN_DIR = '../phone-lab/dialplan',
    AMI_HOST = 'asterisk', AMI_PORT = '5038', AMI_USER = 'editor', AMI_SECRET,
  } = process.env;
  createEditorServer({
    webDir: WEB_DIR,
    dialplanDir: DIALPLAN_DIR,
    ami: { host: AMI_HOST, port: Number(AMI_PORT), user: AMI_USER, secret: AMI_SECRET },
  }).listen(Number(PORT), () => console.log(`Editor listening on port ${PORT}`));
  process.on('SIGTERM', () => process.exit(0));
}
