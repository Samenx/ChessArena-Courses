import test from 'node:test';
import assert from 'node:assert/strict';
import { listenAddress } from './http.js';

test('Azure: PORT given, no API_HOST → every interface on that port', () => {
  assert.deepEqual(listenAddress({ PORT: '8080' }), { port: 8080, host: '0.0.0.0' });
});

test('local development keeps 127.0.0.1:3001 and the API_* settings', () => {
  assert.deepEqual(listenAddress({}), { port: 3001, host: '127.0.0.1' });
  assert.deepEqual(listenAddress({ API_PORT: '4000', API_HOST: '0.0.0.0' }), { port: 4000, host: '0.0.0.0' });
});
