import test from 'node:test';
import assert from 'node:assert/strict';

test('the Google redirect address ignores request headers when a fixed address is known', async () => {
  const { googleRedirectUri } = await import('./features.js');
  const forged = { headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' } };
  assert.equal(googleRedirectUri(forged, { GOOGLE_REDIRECT_URI: 'https://chess.example.com/api/auth/google/callback' }), 'https://chess.example.com/api/auth/google/callback');
  assert.equal(googleRedirectUri(forged, { APP_URL: 'https://chess.example.com/' }), 'https://chess.example.com/api/auth/google/callback');
  assert.equal(googleRedirectUri(forged, { NODE_ENV: 'production' }), null, 'production without a fixed address: Google sign-in stays off');
  assert.equal(googleRedirectUri({ headers: { host: 'localhost:5173' } }, {}), 'http://localhost:5173/api/auth/google/callback', 'local development still works');
});
