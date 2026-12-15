import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { listenAddress, send } from './http.js';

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
