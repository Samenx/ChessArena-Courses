import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assetLinks, buildVersion, serviceWorker, webManifest } from './webApp.js';

const PRINT = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, '0').toUpperCase()).join(':');

test('the manifest is installable and named after the site', () => {
  const m = webManifest('Chess Arena');
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/?source=homescreen', 'never the Google Play app address');
  for (const size of ['192x192', '512x512']) assert.ok(m.icons.some(icon => icon.sizes === size && icon.purpose === 'any'), size);
  assert.ok(m.icons.some(icon => icon.purpose === 'maskable'));
  for (const icon of m.icons) assert.ok(fs.existsSync(new URL(`../../public${icon.src}`, import.meta.url)), `${icon.src} exists`);
  assert.equal(webManifest('').name, 'Chess Arena');
  assert.equal(webManifest('Amman Chess Academy Online').short_name, 'Amman');
});

test('the service worker version follows the build', () => {
  const a = serviceWorker("const VERSION = '__VERSION__';", '<html>1</html>');
  assert.match(a, /const VERSION = '[0-9a-f]{12}';/);
  assert.notEqual(buildVersion('<html>1</html>'), buildVersion('<html>2</html>'));
  assert.ok(fs.readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8').includes('__VERSION__'));
});

test('asset links exist only when the Android app is configured', () => {
  assert.equal(assetLinks({}), null);
  assert.equal(assetLinks({ ANDROID_PACKAGE: 'com.chessarena.app' }), null);
  assert.equal(assetLinks({ ANDROID_PACKAGE: 'not a package', ANDROID_SHA256: PRINT }), null);
  const [link] = assetLinks({ ANDROID_PACKAGE: 'com.chessarena.app', ANDROID_SHA256: ` ${PRINT.toLowerCase()} , bad ` });
  assert.deepEqual(link.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(link.target.package_name, 'com.chessarena.app');
  assert.deepEqual(link.target.sha256_cert_fingerprints, [PRINT]);
});
