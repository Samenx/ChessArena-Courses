import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { body, listenAddress, rangeOf, send, sendFresh } from './http.js';

test('Azure: PORT given, no API_HOST → every interface on that port', () => {
  assert.deepEqual(listenAddress({ PORT: '8080' }), { port: 8080, host: '0.0.0.0' });
});

test('local development keeps 127.0.0.1:3001 and the API_* settings', () => {
  assert.deepEqual(listenAddress({}), { port: 3001, host: '127.0.0.1' });
  assert.deepEqual(listenAddress({ API_PORT: '4000', API_HOST: '0.0.0.0' }), { port: 4000, host: '0.0.0.0' });
});

test('answers are compressed for browsers that take it, and small ones are left alone', async () => {
  const server = http.createServer((req, res) => send(res, 200, { words: 'pawn '.repeat(req.url === '/big' ? 2000 : 2) })).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const get = (path, accept) => new Promise((resolve, reject) => http.get({ port: server.address().port, host: '127.0.0.1', path, headers: { 'accept-encoding': accept } }, res => {
    const parts = []; res.on('data', part => parts.push(part)); res.on('end', () => resolve({ encoding: res.headers['content-encoding'], data: Buffer.concat(parts) }));
  }).on('error', reject));
  try {
    const br = await get('/big', 'gzip, deflate, br'), gz = await get('/big', 'gzip'), plain = await get('/big', ''), small = await get('/small', 'br');
    assert.equal(br.encoding, 'br'); assert.equal(gz.encoding, 'gzip'); assert.equal(plain.encoding, undefined); assert.equal(small.encoding, undefined);
    assert.ok(br.data.length < 200);
    assert.equal(zlib.brotliDecompressSync(br.data).toString(), plain.data.toString());
    assert.equal(zlib.gunzipSync(gz.data).toString(), plain.data.toString());
  } finally { server.close(); }
});

test('Arabic text survives when a letter falls across two network chunks', async () => {
  const bytes = Buffer.from(JSON.stringify({ note: 'الحصان على الطرف' }));
  for (let cut = 1; cut < bytes.length; cut++)
    assert.equal((await body(Readable.from([bytes.subarray(0, cut), bytes.subarray(cut)]))).note, 'الحصان على الطرف');
});

test('a broken request is the sender’s mistake, with a clear status', async () => {
  for (const text of ['{oops', 'null', '5', '"text"']) await assert.rejects(body(Readable.from([Buffer.from(text)])), { status: 400 });
  await assert.rejects(body(Readable.from([Buffer.alloc(20)]), { max: 10 }), { status: 413 });
  assert.deepEqual(await body(Readable.from([])), {});
});

test('video players can ask for a part of a file', () => {
  assert.equal(rangeOf(undefined, 100), null);
  assert.equal(rangeOf('bytes=-', 100), null);
  assert.deepEqual(rangeOf('bytes=0-1', 100), { start: 0, end: 1 });
  assert.deepEqual(rangeOf('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(rangeOf('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(rangeOf('bytes=0-999', 100), { start: 0, end: 99 });
  assert.deepEqual(rangeOf('bytes=100-', 100), { outside: true });
});

test('data that did not change is not sent twice', async () => {
  let words = 'one';
  const server = http.createServer((req, res) => sendFresh(res, { words })).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const get = etag => fetch(`http://127.0.0.1:${server.address().port}/`, { headers: etag ? { 'if-none-match': etag } : {} });
  try {
    const first = await get(), etag = first.headers.get('etag');
    assert.equal(first.status, 200); await first.text();
    assert.equal((await get(etag)).status, 304);
    words = 'two';
    const changed = await get(etag);
    assert.equal(changed.status, 200); assert.equal((await changed.json()).words, 'two');
  } finally { server.close(); }
});

test('a request that is too large does not block the next one on the same connection', async () => {
  const server = http.createServer(async (req, res) => {
    try { send(res, 200, { got: Object.keys(await body(req, { max: 1000 })).length }); } catch (error) { send(res, error.status, {}); }
  }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const post = text => new Promise((resolve, reject) => {
    const req = http.request({ port: server.address().port, host: '127.0.0.1', method: 'POST', agent, timeout: 3000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('stuck'))); req.end(text);
  });
  try {
    assert.equal(await post(JSON.stringify({ a: 'x'.repeat(300_000) })), 413);
    assert.equal(await post('{"a":1}'), 200);
  } finally { agent.destroy(); server.close(); }
});
