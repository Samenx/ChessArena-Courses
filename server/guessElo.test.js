import test from 'node:test';
import assert from 'node:assert/strict';
import { findGame, movesOf, setEloTransport, shapeGame } from './lib/guessElo.js';

const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. c4 c6 12. cxb5 axb5 13. Nc3 Bb7 14. Bg5 b4 15. Nb1 h6 16. Bh4 c5 17. dxe5 Nxe4 1-0';
const game = (uuid, w, b, names = ['wh', 'bl']) => ({ uuid, rules: 'chess', rated: true, time_class: 'rapid', time_control: '600', end_time: 1765000000, pgn: PGN,
  white: { username: names[0], rating: w, result: 'win' }, black: { username: names[1], rating: b, result: 'resigned' } });

test('moves are read from the PGN and short games are left out', () => {
  assert.equal(movesOf(PGN).length, 34);
  assert.equal(movesOf('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'), null);
  assert.equal(movesOf('not a game'), null);
});

test('a stored game keeps no names and no link', () => {
  const g = shapeGame({ ...game('abc', 1400, 1450), url: 'https://www.chess.com/game/live/1' }, 'club');
  assert.equal(g.whiteRating, 1400);
  assert.equal(g.result, '1-0');
  assert.equal(g.termination, 'resigned');
  assert.equal(g.moves.length, 34);
  const text = JSON.stringify(g);
  for (const leak of ['"wh"', '"bl"', 'chess.com', '"abc"']) assert.ok(!text.includes(leak), leak);
  assert.match(g.sourceHash, /^[0-9a-f]{64}$/);
});

test('the walk hops to a stronger opponent until a game fits the level', async () => {
  const archives = {
    start: [game('g1', 900, 1000, ['start', 'mid'])],
    mid: [game('g2', 1000, 1250, ['mid', 'strong']), game('g1', 900, 1000, ['start', 'mid'])],
    strong: [game('g3', 1450, 1500, ['strong', 'club'])],
  };
  const asked = [];
  setEloTransport(async url => {
    asked.push(url);
    if (url.includes('/country/')) return { players: ['start'] };
    const name = /player\/([^/]+)\/games/.exec(url)[1];
    return { games: archives[name] || [] };
  }, async () => {});
  const found = await findGame('club', { rand: () => 0, now: new Date('2026-12-13T00:00:00Z') });
  assert.equal(found.whiteRating, 1450);
  assert.ok(asked.some(u => u.endsWith('/player/strong/games/2026/12')));
  // a game already stored is skipped
  const again = await findGame('club', { rand: () => 0, known: () => true, now: new Date('2026-12-13T00:00:00Z') });
  assert.equal(again, null);
});
