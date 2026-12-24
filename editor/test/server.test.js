import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { callEvent, countSteps, createEditorServer } from '../server/server.js';

const DIALPLAN = '; Made with Blockly Asterisk.\n[lab]\nexten => 100,1,Answer()\n same => n,Hangup()\n';
let loaded = 2; // Steps the pretend Asterisk says it loaded.
let ami;
let server;
let folder;
let port;

const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'editor-test-'));
  ami = createServer((socket) => {
    socket.write('Asterisk Call Manager/9.0.0\r\n');
    socket.on('data', (data) => {
      const output = String(data).includes('dialplan show') ? `-= 1 extension (${loaded} priorities) =-` : 'ok';
      socket.write(`Response: Success\r\nOutput: ${output}\r\n\r\n`);
    });
  });
  server = createEditorServer({
    webDir: folder, dialplanDir: folder,
    ami: { host: '127.0.0.1', port: await listen(ami), user: 'editor', secret: 'x' },
  });
  port = await listen(server);
});

after(async () => {
  server.close();
  ami.close();
  await rm(folder, { recursive: true, force: true });
});

// node:http, unlike fetch, lets a test set the Host header.
const call = (path, { body, headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = request({ port, path, method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'text/plain', ...headers } }, (res) => {
    let text = '';
    res.on('data', (d) => (text += d));
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
  });
  req.on('error', reject);
  req.end(body);
});

test('counts the steps in each context', () => {
  assert.deepEqual([...countSteps(`${DIALPLAN}[empty]\n`)], [['lab', 2], ['empty', 0]]);
});

test('deploys, keeping a copy of a hand-written dialplan once', async () => {
  await writeFile(join(folder, 'extensions.conf'), '; written by hand\n');
  assert.deepEqual((await call('/api/deploy', { body: DIALPLAN })).body, { warnings: [], backedUp: true });
  assert.deepEqual((await call('/api/deploy', { body: DIALPLAN })).body, { warnings: [], backedUp: false });
  assert.equal(await readFile(join(folder, 'extensions.conf'), 'utf8'), DIALPLAN);
  assert.equal(await readFile(join(folder, 'extensions.conf.bak'), 'utf8'), '; written by hand\n');
});

test('warns when Asterisk skipped some steps', async () => {
  loaded = 1;
  const { body } = await call('/api/deploy', { body: DIALPLAN });
  assert.deepEqual(body.warnings, ['Asterisk loaded 1 of 2 steps in "lab".']);
});

test('refuses other websites and other text', async () => {
  const from = (headers) => call('/api/deploy', { body: DIALPLAN, headers }).then((r) => r.status);
  assert.equal(await from({ Origin: 'https://example.com' }), 403);
  assert.equal(await from({ Host: 'example.com' }), 403);
  assert.equal(await from({ 'Content-Type': 'application/x-www-form-urlencoded' }), 415);
  assert.equal((await call('/api/deploy', { body: '[lab]\n' })).status, 400);
  assert.equal((await call('/..%2f..%2fpackage.json')).status, 404);
});

test('picks out the steps, key presses and hang-ups of calls', () => {
  const message = (...lines) => lines.join('\r\n');
  assert.deepEqual(callEvent(message('Event: Newexten', 'Channel: PJSIP/6001-0000000a', 'Uniqueid: 1.2',
    'Context: lab', 'Extension: 600', 'Priority: 2', 'Application: Playback')),
  { type: 'step', call: '1.2', phone: '6001', context: 'lab', extension: '600', priority: 2, app: 'Playback' });
  assert.equal(callEvent(message('Event: DTMFEnd', 'Direction: Received', 'Digit: 1')).key, '1');
  assert.equal(callEvent(message('Event: DTMFEnd', 'Direction: Sent', 'Digit: 1')), null);
  assert.equal(callEvent(message('Event: VarSet', 'Variable: x')), null);
});
