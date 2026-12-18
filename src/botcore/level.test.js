import test from 'node:test';
import assert from 'node:assert/strict';
import { ACPL_TABLE, botAcpl, levelProbs, personalAcpl, scaleFor, targetAcpl, temperatureFor } from './level.js';

/** A typical middlegame: a few good moves, then ever worse ones. */
const position = () => [0, 3, 8, 15, 25, 40, 60, 90, 130, 180, 250, 330].map((loss, i) => ({ sev: loss / 11, natural: 1, mated: false, loss, i }));
const expectedLoss = (rating, acpl) => { const items = position(), p = levelProbs(items, { rating, acpl: acpl ?? targetAcpl(rating) }); return items.reduce((s, x, i) => s + p[i] * x.loss, 0); };

test('the level table: the stronger the rating, the fewer centipawns a move gives away', () => {
  for (let i = 1; i < ACPL_TABLE.length; i++) assert.ok(ACPL_TABLE[i][1] < ACPL_TABLE[i - 1][1]);
  assert.ok(Math.abs(targetAcpl(1600) - ACPL_TABLE.find(r => r[0] === 1600)[1]) < 1e-9);
  assert.ok(targetAcpl(1400) > targetAcpl(1600) && targetAcpl(1400) < targetAcpl(1200));
  assert.equal(targetAcpl(100), targetAcpl(400));
  assert.equal(targetAcpl(3500), targetAcpl(2800));
});

test('a bot plays at its player’s own level, pulled towards the table when the evidence is thin', () => {
  assert.equal(personalAcpl(Array(59).fill({ phase: 'middlegame', loss: 40 })), null, 'too few moves');
  assert.equal(personalAcpl(Array(200).fill({ phase: 'opening', loss: 40 })), null, 'the opening does not count');
  const mine = personalAcpl([...Array(100).fill({ phase: 'middlegame', loss: 20 }), ...Array(100).fill({ phase: 'endgame', loss: 60 })]);
  assert.deepEqual(mine, { acpl: 40, moves: 200 });
  assert.equal(botAcpl(1600, null), targetAcpl(1600));
  const few = botAcpl(1600, { acpl: 20, moves: 60 }), many = botAcpl(1600, { acpl: 20, moves: 3000 });
  assert.ok(many < few && few < targetAcpl(1600), 'more evidence, closer to the player');
  assert.ok(many >= targetAcpl(1600) * 0.6 - 1e-9, 'never beyond the allowed range');
  assert.ok(botAcpl(1600, { acpl: 500, moves: 3000 }) <= targetAcpl(1600) * 1.7 + 1e-9);
});

test('every rating has a calibrated scale, and a worse player means a looser one', () => {
  for (const [rating] of ACPL_TABLE) { const s = scaleFor(rating); assert.ok(s.k > 0 && s.cap > 0, `rating ${rating}`); }
  for (const rating of [800, 1500, 2200]) assert.ok(temperatureFor(rating, 90) > temperatureFor(rating, 30), `${rating}: a looser player has a larger scale`);
});

test('weights: they add up to one, better moves are likelier, nothing past the cap or mated is played', () => {
  const items = position();
  items.push({ sev: 400, natural: 1, mated: false }, { sev: 1, natural: 1, mated: true });
  const p = levelProbs(items, { rating: 1500 });
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9);
  assert.ok(p[0] > p[1] && p[1] > p[2] && p[2] > p[5]);
  assert.equal(p[12], 0, 'past the rating’s cap');
  assert.equal(p[13], 0, 'a move that gets mated');
  assert.equal(levelProbs([{ sev: 80, natural: 1 }, { sev: 60, natural: 1 }], { rating: 1500 })[1], 1, 'everything past the cap: the least bad');
  const back = levelProbs([{ sev: 0, natural: 0 }, { sev: 2, natural: 1 }], { rating: 1500 });
  assert.equal(back[0], 0, 'a move nobody plays (straight back) is not played');
});

test('a weaker rating gives away more, and so does a player who measured worse', () => {
  const losses = [800, 1200, 1600, 2000, 2400, 2800].map(r => expectedLoss(r));
  for (let i = 1; i < losses.length; i++) assert.ok(losses[i] < losses[i - 1], `${i}: ${losses.map(Math.round)}`);
  assert.ok(expectedLoss(1600, 80) > expectedLoss(1600, 54) && expectedLoss(1600, 54) > expectedLoss(1600, 35));
  assert.ok(expectedLoss(2800) < 40, 'a master-level bot stays close to the best move');
});

test('the obvious move is found, except for the small miss chance', () => {
  const items = [{ sev: 0, natural: 1 }, { sev: 28, natural: 1 }, { sev: 29, natural: 1 }, { sev: 30, natural: 1 }];
  const p = levelProbs(items, { rating: 1200, obvious: [0], miss: 0.02 });
  assert.ok(p[0] > 0.97, `took ${p[0]}`);
  assert.ok(p[1] > 0 && p[1] < 0.02);
});
