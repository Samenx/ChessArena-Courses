import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { between, classifyMove, isWeakPawn, themeSentence } from './themes.js';

const theme = (fen, uci, extra) => classifyMove(fen, uci, extra).theme;

test('a pawn move that meets an enemy pawn is a pawn break', () => {
  // the Queen's Gambit: c4 strikes at d5
  assert.equal(theme('rnbqkb1r/ppp1pppp/5n2/3p4/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq - 2 3', 'c2c4'), 'pawn_break');
});

test('a knight on a square no enemy pawn can attack is an outpost', () => {
  assert.equal(theme('r1bq1rk1/pp3ppp/3p1n2/8/4P3/4N3/PPP2PPP/R2Q1RK1 w - - 0 1', 'e3d5'), 'outpost');
});

test('a rook to a file without pawns takes the open file', () => {
  const result = classifyMove('r4rk1/pp3ppp/2n2n2/8/8/2N2N2/PP3PPP/R4RK1 w - - 0 1', 'f1d1');
  assert.equal(result.theme, 'open_file');
  assert.equal(result.detail.file, 'd');
});

test('guarding the square the opponent wants is prophylaxis', () => {
  // Black would like ...Nb4; a3 takes the square away
  assert.equal(theme('r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4', 'a2a3', { threat: 'c6b4' }), 'prophylaxis');
});

test('running away from a capture is defence, not prophylaxis', () => {
  // ...exd4 would win the knight; moving it away is not a strategic idea
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq - 0 1';
  const black = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/3NP3/8/PPP2PPP/RNBQKB1R w KQkq - 0 1';
  assert.notEqual(theme(black, 'd4f5', { threat: 'e5d4' }), 'prophylaxis');
  assert.notEqual(theme(fen, 'd4f5', { threat: 'c6d4' }), 'prophylaxis');
});

test('a pawn going forward without contact gains space', () => {
  assert.equal(theme('4k3/8/8/8/7P/8/8/4K3 w - - 0 1', 'h4h5'), 'space');
});

test('castling is king safety', () => {
  assert.equal(theme('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1g1'), 'king_safety');
});

test('a move with no named idea falls back to improve', () => {
  assert.equal(theme('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a2'), 'improve');
  assert.equal(theme('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a9'), 'improve');
});

test('squares between two squares on a line', () => {
  assert.deepEqual(between('a1', 'd4'), ['b2', 'c3']);
  assert.deepEqual(between('e2', 'e5'), ['e3', 'e4']);
  assert.deepEqual(between('a1', 'b3'), []);
});

test('theme sentences carry the move', () => {
  const s = themeSentence({ theme: 'open_file', detail: { file: 'd' } }, 'Rd1');
  assert.equal(s.params.move, 'Rd1');
  assert.equal(s.params.file, 'd');
  assert.ok(s.text.includes('{move}'));
});

test('material lost along a line is counted for the side to move', async () => {
  const { materialLoss } = await import('./themes.js');
  // Black to move: a king move leaves the knight to the queen; moving the knight keeps it
  assert.equal(materialLoss('4k3/8/8/8/3n4/8/8/3QK3 b - - 0 1', ['e8e7', 'd1d4'], 8), 3);
  assert.equal(materialLoss('4k3/8/8/8/3n4/8/8/3QK3 b - - 0 1', ['d4c6', 'e1e2'], 8), 0);
});

test('an isolated or backward pawn is weak, a protected one is not', () => {
  // Black's d5 pawn is isolated; White's b2 pawn has a neighbour level with it (a2), so it is not
  const chess = new Chess('r3k2r/pp3ppp/8/3p4/8/8/PP3PPP/1N1RK2R w Kkq - 0 1');
  assert.equal(isWeakPawn(chess, 'd5', 'b'), true);
  assert.equal(isWeakPawn(chess, 'b7', 'b'), false);
  assert.equal(isWeakPawn(chess, 'b2', 'w'), false);
});

test('a piece that joins the pressure on a weak pawn attacks a weakness', () => {
  // the rook already eyes the isolated d5 pawn; the knight joins it
  const r = classifyMove('r3k2r/pp3ppp/8/3p4/8/8/PP3PPP/1N1RK2R w Kkq - 0 1', 'b1c3');
  assert.equal(r.theme, 'weak_pawn');
  assert.equal(r.detail.square, 'd5');
  assert.equal(r.lasts, true);
});
