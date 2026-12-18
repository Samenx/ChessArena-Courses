/**
 * Sets up card payments: creates the two Polar products and the webhook, and saves the settings.
 * The sandbox writes to .env here; production writes to the website's Azure settings. The access token is typed
 * without showing it and is sent only to Polar and to where it is saved. See docs/card-payments.md.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EVENTS = ['order.paid', 'order.refunded', 'dispute.updated'];

const lines = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let hidden = false;
const write = lines._writeToOutput.bind(lines);
lines._writeToOutput = text => { if (!hidden) write(text); };
const ask = (question, secret = false) => new Promise(resolve => {
  lines.question(question, answer => { if (secret) process.stdout.write('\n'); hidden = false; resolve(answer.trim()); });
  hidden = secret;
});

const live = (await ask('Set up real payments? Type production for real money, or sandbox: ')).toLowerCase() === 'production';
const api = live ? 'https://api.polar.sh' : 'https://sandbox-api.polar.sh';
console.log(`Paste the ${live ? 'PRODUCTION' : 'SANDBOX'} access token. Nothing appears while you paste.`);
const token = await ask('Access token: ', true);
if (!token) throw new Error('No token was pasted.');

async function polar(method, url, body) {
  const response = await fetch(api + url, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Polar answered ${response.status}: ${JSON.stringify(data.detail || data.error || data).slice(0, 400)}`);
  return data;
}

const { items: [organization] = [] } = await polar('GET', '/v1/organizations/?limit=1');
if (!organization) throw new Error('This token does not see an organization. Make it again with the organization chosen.');

/** One product per kind of sale (pay what you want, so the server sets each price), found by name when the script is run again. */
async function product(name, description) {
  const { items = [] } = await polar('GET', '/v1/products/?limit=100&is_archived=false');
  const found = items.find(item => item.name === name);
  if (found) return found.id;
  return (await polar('POST', '/v1/products/', {
    name, description, organization_id: organization.id,
    prices: [{ amount_type: 'custom', price_currency: 'usd', minimum_amount: 50, preset_amount: 1000 }],
  })).id;
}

const settings = {
  POLAR_ACCESS_TOKEN: token,
  POLAR_PRODUCT_COURSES: await product('Chess course', 'Interactive chess courses on chessarenas.games'),
  POLAR_PRODUCT_PASSES: await product('Chess Arena Pro or Premium', 'A period of Pro or Premium access on chessarenas.games, paid once'),
};
console.log('The two products are ready.');

const site = (live ? 'https://chessarenas.games' : await ask('Public address of your test server (empty to skip the webhook): ')).replace(/\/+$/, '');
if (site) {
  const url = `${site}/api/card/webhook`;
  const { items: hooks = [] } = await polar('GET', '/v1/webhooks/endpoints?limit=100');
  const old = hooks.find(item => item.url === url);
  // the secret is only shown when an endpoint is made, so an old one is replaced
  if (old) await polar('DELETE', `/v1/webhooks/endpoints/${old.id}`);
  settings.POLAR_WEBHOOK_SECRET = (await polar('POST', '/v1/webhooks/endpoints', { url, format: 'raw', events: EVENTS, organization_id: organization.id })).secret;
  console.log('The webhook is ready.');
}

if (!live) {
  const file = path.join(root, '.env');
  const all = { POLAR_ENVIRONMENT: 'sandbox', ...settings };
  const kept = (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split('\n').filter(line => !Object.keys(all).includes(line.split('=')[0]));
  fs.writeFileSync(file, `${kept.join('\n').trimEnd()}\n${Object.entries(all).map(([name, value]) => `${name}=${value}`).join('\n')}\n`, { mode: 0o600 });
  console.log('Saved in .env. Restart the server to see the card button.');
} else {
  if ((await ask('Turn card payments ON on the website now? Type yes, or anything else to save and keep them off: ')).toLowerCase() === 'yes')
    settings.POLAR_ENVIRONMENT = 'production';
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'polar-'));
  const file = path.join(folder, 'settings.json');
  try {
    fs.writeFileSync(file, JSON.stringify(Object.entries(settings).map(([name, value]) => ({ name, value }))), { mode: 0o600 });
    console.log('Saving to Azure...');
    execFileSync('az', ['webapp', 'config', 'appsettings', 'set', '-n', 'chessarena-courses', '-g', 'chessarena-rg', '--settings', `@${file}`, '-o', 'none'], { stdio: ['ignore', 'ignore', 'inherit'] });
    console.log('Done. The website restarts for about a minute.');
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}
lines.close();
