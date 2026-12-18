import test from 'node:test';
import assert from 'node:assert/strict';
import { buyWithPlay, cheapestPass, coursePlayOffer, passPlayOffer, playPriceLabel, playState, resetPlayBilling, restorePlayPurchases, startPlayBilling } from './playBilling.js';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const config = { enabled: true, courses: [{ bookId: 'b1', productId: 'course_one' }, { bookId: 'b2', productId: 'course_missing' }], passes: [{ productId: 'pro_d30', tier: 'pro', planId: 'd30', days: 30 }, { productId: 'pro_d90', tier: 'pro', planId: 'd90', days: 90 }] };
const prices = { course_one: { currency: 'USD', value: '4.99' }, pro_d30: { currency: 'USD', value: '2.99' }, pro_d90: { currency: 'USD', value: '6.99' } };

function playWindow({ owned = [] } = {}) {
  const calls = { consumed: [] };
  const service = {
    getDetails: async ids => ids.filter(id => prices[id]).map(itemId => ({ itemId, price: prices[itemId] })),
    listPurchases: async () => owned,
  };
  return { calls, win: { location: { search: '?source=app' }, getDigitalGoodsService: async url => { assert.equal(url, 'https://play.google.com/billing'); return service; } } };
}

function serve(routes) {
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url, body: init.body ? JSON.parse(init.body) : undefined });
    const answer = routes[url];
    return typeof answer === 'function' ? answer(JSON.parse(init.body || 'null')) : answer || json(404, { error: 'API route not found.' });
  };
  return seen;
}

test('in a normal browser nothing changes: not in the app', async () => {
  resetPlayBilling();
  const seen = serve({});
  const s = await startPlayBilling({});
  assert.equal(s.checked, true);
  assert.equal(s.inApp, false);
  assert.equal(seen.length, 0, 'no request is made outside the app');
});

test('in the app: only products Google has a price for are offered', async () => {
  resetPlayBilling();
  serve({ '/api/play/config': json(200, config) });
  await startPlayBilling(playWindow().win);
  const s = playState();
  assert.equal(s.inApp, true);
  assert.equal(s.enabled, true);
  assert.deepEqual(coursePlayOffer('b1'), { productId: 'course_one', price: prices.course_one });
  assert.equal(coursePlayOffer('b2'), null, 'set in the Studio but missing in the Play Console');
  assert.equal(coursePlayOffer('b3'), null);
  assert.deepEqual(passPlayOffer('pro', 'd90'), { productId: 'pro_d90', price: prices.pro_d90 });
  assert.equal(passPlayOffer('premium', 'd30'), null);
  assert.deepEqual(cheapestPass('pro'), prices.pro_d30);
  assert.equal(cheapestPass('premium'), null);
});

test('in the app with billing off on the server: in the app, nothing for sale', async () => {
  resetPlayBilling();
  serve({ '/api/play/config': json(200, { enabled: false }) });
  await startPlayBilling(playWindow().win);
  assert.equal(playState().inApp, true);
  assert.equal(playState().enabled, false);
  assert.equal(coursePlayOffer('b1'), null);
});

test('buying: the Play sheet, then the server checks the token; closing the sheet is a cancel', async () => {
  resetPlayBilling();
  const seen = serve({ '/api/play/config': json(200, config), '/api/play/verify': json(201, { granted: true, kind: 'course', bookId: 'b1' }) });
  await startPlayBilling(playWindow().win);
  let completed = '';
  let methods;
  class Paid { constructor(m) { methods = m; } async show() { return { details: { purchaseToken: 'token-123456789' }, complete: async r => { completed = r; } }; } }
  const result = await buyWithPlay(coursePlayOffer('b1'), Paid);
  assert.equal(methods[0].supportedMethods, 'https://play.google.com/billing');
  assert.equal(methods[0].data.sku, 'course_one');
  assert.equal(result.granted, true);
  assert.equal(completed, 'success');
  assert.deepEqual(seen.at(-1).body.purchaseToken, 'token-123456789');

  class Closed { async show() { throw Object.assign(new Error('closed'), { name: 'AbortError' }); } }
  await assert.rejects(buyWithPlay(coursePlayOffer('b1'), Closed), e => e.cancelled === true);
});

test('a purchase the server refuses tells Google it failed', async () => {
  resetPlayBilling();
  serve({ '/api/play/config': json(200, config), '/api/play/verify': json(409, { error: 'This purchase was cancelled.' }) });
  await startPlayBilling(playWindow().win);
  let completed = '';
  class Paid { async show() { return { details: { purchaseToken: 'token-123456789' }, complete: async r => { completed = r; } }; } }
  await assert.rejects(buyWithPlay(coursePlayOffer('b1'), Paid), /cancelled/);
  assert.equal(completed, 'fail');
});

test('on opening: purchases the server has not recorded are sent again and counted', async () => {
  resetPlayBilling();
  const owned = [{ itemId: 'course_one', purchaseToken: 'new-token-1234' }, { itemId: 'course_one', purchaseToken: 'old-token-1234' }, { itemId: 'pro_d30', purchaseToken: 'other-account-1' }];
  serve({
    '/api/play/config': json(200, config),
    '/api/play/verify': body => body.purchaseToken === 'new-token-1234' ? json(201, { granted: true })
      : body.purchaseToken === 'old-token-1234' ? json(200, { granted: true, already: true }) : json(409, { error: 'This purchase belongs to another account.' }),
  });
  await startPlayBilling(playWindow({ owned }).win);
  assert.equal(await restorePlayPurchases(), 1);
});

test('Google prices are written in the reader\'s language', () => {
  assert.equal(playPriceLabel({ currency: 'USD', value: '4.99' }, 'en'), '$4.99');
  assert.match(playPriceLabel({ currency: 'JOD', value: '3.5' }, 'ar'), /د.أ/);
  assert.equal(playPriceLabel(null), '');
});

test('the app without Google Play billing is still the app: no website checkout, the reason is kept', async () => {
  resetPlayBilling();
  const seen = serve({});
  const store = new Map();
  const win = { location: { search: '?source=app' }, document: { referrer: '' }, sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  const s = await startPlayBilling(win);
  assert.equal(s.inApp, true);
  assert.equal(s.enabled, false);
  assert.equal(s.problem, 'no-digital-goods');
  assert.equal(seen.length, 0);
  // later pages of the same visit, without ?source=app, are still the app
  resetPlayBilling();
  const later = await startPlayBilling({ ...win, location: { search: '' }, getDigitalGoodsService: async () => { throw new Error('Billing unavailable'); } });
  assert.equal(later.inApp, true);
  assert.equal(later.problem, 'play: Billing unavailable');
  // an android-app referrer counts too; a normal visit does not
  resetPlayBilling();
  assert.equal((await startPlayBilling({ location: { search: '' }, document: { referrer: 'android-app://games.chessarenas.app/' } })).inApp, true);
  resetPlayBilling();
  assert.equal((await startPlayBilling({ location: { search: '?q=1' }, document: { referrer: 'https://google.com/' } })).inApp, false);
});

test('phone Chrome is not the app: links from other apps and Chrome\'s own billing service keep the card checkout', async () => {
  // a link opened from WhatsApp or Gmail
  resetPlayBilling();
  assert.equal((await startPlayBilling({ location: { search: '' }, document: { referrer: 'android-app://com.whatsapp/' } })).inApp, false);
  resetPlayBilling();
  assert.equal((await startPlayBilling({ location: { search: '' }, document: { referrer: 'android-app://games.chessarenas.app.evil/' } })).inApp, false);
  // Chrome offers the billing service, but the page was not opened by our app
  resetPlayBilling();
  const seen = serve({ enabled: true, courses: [], passes: [] });
  const s = await startPlayBilling({ location: { search: '' }, document: { referrer: '' }, getDigitalGoodsService: async () => ({ getDetails: async () => [] }) });
  assert.equal(s.inApp, false);
  assert.equal(s.enabled, false);
  assert.equal(seen.length, 0);
});
