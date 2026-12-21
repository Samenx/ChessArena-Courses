/**
 * The installable app: its web manifest, the service worker's version, and the Digital Asset Links
 * file that lets the Google Play app (a Trusted Web Activity) open this site full screen.
 * Pure functions, so they are testable without a server.
 */
import { createHash } from 'node:crypto';

const DEFAULT_NAME = 'Chess Arena';

/** The web manifest, named after the site (Site settings can rename it). */
export function webManifest(name = '') {
  const full = String(name || '').trim().slice(0, 45) || DEFAULT_NAME;
  return {
    id: '/',
    name: full,
    short_name: full.length > 12 ? full.split(/\s+/)[0].slice(0, 12) : full,
    description: 'Interactive chess books, bots that play like real people, and chess events.',
    start_url: '/?source=homescreen', // the website on the home screen; ?source=app is the Google Play app's (android/twa-manifest.json)
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#161512',
    theme_color: '#161512',
    categories: ['education', 'games'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

/** A short version for the service worker: changes whenever a new build is deployed. */
export const buildVersion = indexHtml => createHash('sha256').update(String(indexHtml)).digest('hex').slice(0, 12);

/** The service worker source with its version filled in. */
export const serviceWorker = (source, indexHtml) => String(source).replace(/__VERSION__/g, buildVersion(indexHtml));

const PACKAGE = /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * Digital Asset Links for the Android app, or null when it is not configured. ANDROID_PACKAGE is
 * the app id (com.example.app); ANDROID_SHA256 is one or more signing-key fingerprints, comma separated
 * (the Play app-signing key, and the upload key for testing builds).
 */
export function assetLinks(env = process.env) {
  const pkg = String(env.ANDROID_PACKAGE || '').trim();
  const prints = String(env.ANDROID_SHA256 || '').split(',').map(p => p.trim().toUpperCase()).filter(p => FINGERPRINT.test(p));
  if (!PACKAGE.test(pkg) || !prints.length) return null;
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: prints },
  }];
}
