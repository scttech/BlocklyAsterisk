// End-to-end check of the running lab: two pretend phones register, call the test
// extensions and each other, and confirm audio gets through. Needs Node 18 or later.
//   node test/smoke.mjs
import dgram from 'node:dgram';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const env = { LAB_IP: '127.0.0.1', PASSWORD_6001: 'learn-6001', PASSWORD_6002: 'learn-6002' };
const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2];
  }
}
const LAB = env.LAB_IP;
const id = () => randomBytes(8).toString('hex');
const md5 = (s) => createHash('md5').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bind() {
  const socket = dgram.createSocket('udp4');
  return new Promise((r) => socket.bind(0, LAB, () => r(socket)));
}

function parse(text) {
  const [head, ...body] = text.split('\r\n\r\n');
  const [start, ...lines] = head.split('\r\n');
  const headers = {};
  for (const line of lines) {
    const i = line.indexOf(':');
    (headers[line.slice(0, i).toLowerCase()] ??= []).push(line.slice(i + 1).trim());
  }
  const h = (name) => headers[name.toLowerCase()]?.[0] ?? '';
  return { start, h, all: (n) => headers[n.toLowerCase()] ?? [], body: body.join('\r\n\r\n'),
    status: start.startsWith('SIP/') ? Number(start.split(' ')[1]) : 0, method: start.split(' ')[0] };
}

async function phone(number) {
  const sip = await bind();
  const rtp = await bind();
  const me = `${LAB}:${sip.address().port}`;
  const inbox = [];
  const waiting = [];
  let audioReceived = 0;
  let audioTarget;
  rtp.on('message', () => audioReceived++);

  const send = (start, headers, body = '') => sip.send(
    [start, ...headers, `Content-Length: ${Buffer.byteLength(body)}`, '', body].join('\r\n'), 5060, LAB);

  const reply = (req, status, extra = [], body = '') => send(`SIP/2.0 ${status}`, [
    ...req.all('via').map((v) => `Via: ${v}`),
    `From: ${req.h('from')}`,
    `To: ${req.h('to')}${req.h('to').includes(';tag=') ? '' : `;tag=${number}`}`,
    `Call-ID: ${req.h('call-id')}`, `CSeq: ${req.h('cseq')}`, `Contact: <sip:${number}@${me}>`, ...extra,
  ], body);

  sip.on('message', (data) => {
    const msg = parse(data.toString());
    if (msg.method === 'OPTIONS') return reply(msg, '200 OK');
    const i = waiting.findIndex((w) => w.match(msg));
    if (i >= 0) waiting.splice(i, 1)[0].resolve(msg);
    else inbox.push(msg);
  });

  const next = (match, what) => {
    const i = inbox.findIndex(match);
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${number}: timed out waiting for ${what}`)), 8000);
      waiting.push({ match, resolve: (m) => { clearTimeout(timer); resolve(m); } });
    });
  };

  const sdp = () => ['v=0', `o=- 1 1 IN IP4 ${LAB}`, 's=-', `c=IN IP4 ${LAB}`, 't=0 0',
    `m=audio ${rtp.address().port} RTP/AVP 0 101`, 'a=rtpmap:0 PCMU/8000',
    'a=rtpmap:101 telephone-event/8000', ''].join('\r\n');

  // Send a request, answering the password challenge if there is one.
  async function request(method, uri, { to = `<${uri}>`, body = '', extra = [] } = {}) {
    const callId = id();
    const fromTag = id();
    let auth = [];
    for (let cseq = 1; cseq <= 2; cseq++) {
      const headers = [`Via: SIP/2.0/UDP ${me};branch=z9hG4bK${id()};rport`, 'Max-Forwards: 70',
        `From: <sip:${number}@${LAB}>;tag=${fromTag}`, `To: ${to}`, `Call-ID: ${callId}`,
        `CSeq: ${cseq} ${method}`, `Contact: <sip:${number}@${me}>`, ...extra, ...auth];
      send(`${method} ${uri} SIP/2.0`, headers, body);
      const res = await next((m) => m.status >= 200 && m.h('call-id') === callId &&
        m.h('cseq') === `${cseq} ${method}`, `answer to ${method}`);
      const ack = () => send(`ACK ${uri} SIP/2.0`, headers.filter((h) => !/^(To|CSeq|Content-Type)/.test(h))
        .concat(`To: ${res.h('to')}`, `CSeq: ${cseq} ACK`));
      if (method === 'INVITE') ack();
      if (res.status !== 401 || cseq === 2) return { res, callId, fromTag, cseq };
      const challenge = res.h('www-authenticate');
      const get = (k) => challenge.match(new RegExp(`${k}="?([^",]+)`))?.[1];
      const [realm, nonce, opaque] = [get('realm'), get('nonce'), get('opaque')];
      const cnonce = id();
      const ha1 = md5(`${number}:${realm}:${env[`PASSWORD_${number}`]}`);
      const response = md5(`${ha1}:${nonce}:00000001:${cnonce}:auth:${md5(`${method}:${uri}`)}`);
      auth = [`Authorization: Digest username="${number}", realm="${realm}", nonce="${nonce}", uri="${uri}", ` +
        `response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="${cnonce}"` +
        (opaque ? `, opaque="${opaque}"` : '')];
    }
  }

  // Where the other end asked us to send audio.
  const useSdp = (msg) => {
    const address = msg.body.match(/^c=IN IP4 (\S+)/m)?.[1];
    const port = Number(msg.body.match(/^m=audio (\d+)/m)?.[1]);
    if (address !== LAB) throw new Error(`Asterisk advertised ${address} for audio, expected ${LAB}`);
    audioTarget = { address, port };
  };

  // Send silent audio for a while, as a real phone would.
  async function talk(ms) {
    const packet = Buffer.alloc(172, 0xff);
    packet[0] = 0x80;
    packet[1] = 0;
    for (let i = 0; i < ms / 20; i++) {
      packet.writeUInt16BE(i, 2);
      packet.writeUInt32BE(i * 160, 4);
      rtp.send(packet, audioTarget.port, audioTarget.address);
      await sleep(20);
    }
  }

  // Press a key, sent as telephone events (RFC 4733) like a real phone.
  async function press(key) {
    const packet = Buffer.alloc(16);
    packet.writeUInt32BE(0x12345678, 8);
    packet[12] = '0123456789*#'.indexOf(key);
    for (let i = 0; i < 8; i++) {
      packet[0] = 0x80;
      packet[1] = i === 0 ? 0xe5 : 0x65; // Payload type 101, marked on the first packet.
      packet.writeUInt16BE(1000 + i, 2);
      packet.writeUInt32BE(800000, 4);
      packet[13] = i >= 5 ? 0x8a : 0x0a; // The last three say the key was released.
      packet.writeUInt16BE(Math.min(i + 1, 6) * 160, 14);
      rtp.send(packet, audioTarget.port, audioTarget.address);
      await sleep(20);
    }
  }

  return {
    press,
    number, request, reply, next, sdp, useSdp, talk, send, me,
    get audioReceived() { return audioReceived; },
    resetAudio: () => { audioReceived = 0; },
    register: async () => {
      const { res } = await request('REGISTER', `sip:${LAB}`, { to: `<sip:${number}@${LAB}>`, extra: ['Expires: 120'] });
      if (res.status !== 200) throw new Error(`${number}: registration failed: ${res.start}`);
    },
    close: () => { sip.close(); rtp.close(); },
  };
}

const invite = (from, target) => from.request('INVITE', `sip:${target}@${LAB}`,
  { body: from.sdp(), extra: ['Content-Type: application/sdp'] });

// Hang up, and wait until Asterisk confirms it.
async function hangUp(from, target, call) {
  from.send(`BYE sip:${target}@${LAB}:5060 SIP/2.0`, [
    `Via: SIP/2.0/UDP ${from.me};branch=z9hG4bK${id()};rport`, 'Max-Forwards: 70',
    `From: <sip:${from.number}@${LAB}>;tag=${call.fromTag}`, `To: ${call.res.h('to')}`,
    `Call-ID: ${call.callId}`, `CSeq: ${call.cseq + 1} BYE`]);
  const res = await from.next((m) => m.status >= 200 && m.h('call-id') === call.callId &&
    m.h('cseq').endsWith('BYE'), 'confirmation of hang-up');
  // 481 means Asterisk had already ended the call itself.
  if (res.status !== 200 && res.status !== 481) throw new Error(`hang-up failed: ${res.start}`);
}

// Wait for Asterisk to hang up one particular call. Matching on the call matters:
// a phone may still hold a hang-up from an earlier one.
async function hungUp(phone, callId, what = 'hang-up') {
  const bye = await phone.next((m) => m.method === 'BYE' && m.h('call-id') === callId, what);
  phone.reply(bye, '200 OK');
}

async function testExtension(from, target) {
  const call = await invite(from, target);
  if (call.res.status !== 200) throw new Error(`call to ${target} failed: ${call.res.start}`);
  from.useSdp(call.res);
  from.resetAudio();
  await from.talk(3000);
  await hangUp(from, target, call);
  if (from.audioReceived < 50) throw new Error(`${target}: only ${from.audioReceived} audio packets came back`);
  console.log(`ok  ${from.number} called ${target} and received ${from.audioReceived} audio packets`);
}

// Pressing 1 in the menu goes to "hello world", which hangs up. That happens well
// before the menu would give up on its own.
async function testMenuKey(from) {
  const call = await invite(from, '602');
  if (call.res.status !== 200) throw new Error(`call to 602 failed: ${call.res.start}`);
  from.useSdp(call.res);
  const answered = Date.now();
  await from.talk(1000);
  await from.press('1');
  const talking = from.talk(3000);
  await hungUp(from, call.callId, 'hang-up after pressing 1');
  await talking;
  if (Date.now() - answered > 6000) throw new Error('602: pressing 1 did not choose "hello world"');
  console.log(`ok  ${from.number} pressed 1 in the menu and reached "hello world"`);
}

async function testPhoneToPhone(a, b) {
  const calling = invite(a, b.number);
  const ringing = await b.next((m) => m.method === 'INVITE', 'the incoming call');
  b.useSdp(ringing);
  b.reply(ringing, '200 OK', ['Content-Type: application/sdp'], b.sdp());
  const call = await calling;
  if (call.res.status !== 200) throw new Error(`call to ${b.number} failed: ${call.res.start}`);
  a.useSdp(call.res);
  a.resetAudio();
  b.resetAudio();
  await Promise.all([a.talk(3000), b.talk(3000)]);
  await hangUp(a, b.number, call);
  await hungUp(b, ringing.h('call-id'));
  if (a.audioReceived < 50 || b.audioReceived < 50) {
    throw new Error(`one-way or no audio: ${a.number} got ${a.audioReceived}, ${b.number} got ${b.audioReceived}`);
  }
  console.log(`ok  ${a.number} called ${b.number}: audio both ways (${a.audioReceived}/${b.audioReceived} packets)`);
}

const phones = [await phone('6001'), await phone('6002')];
try {
  for (const p of phones) await p.register();
  console.log('ok  both phones registered');
  for (const target of ['600', '601', '602']) await testExtension(phones[0], target);
  await testMenuKey(phones[0]);
  await testPhoneToPhone(phones[0], phones[1]);
  await testPhoneToPhone(phones[1], phones[0]);
} catch (error) {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
} finally {
  phones.forEach((p) => p.close());
}
