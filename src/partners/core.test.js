import test from 'node:test';
import assert from 'node:assert/strict';
import { boardFor, initials, knightPath, MAX_PARTNERS, normalizePartners } from './core.js';

const isKnightMove = (a, b) => {
  const x = Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), y = Math.abs(a[1] - b[1]);
  return x * y === 2;
};

test('every next partner is one knight move away, on a board that fits them all', () => {
  for (const [count, size] of [[0, 5], [1, 5], [24, 5], [25, 6], [35, 6], [36, 8], [MAX_PARTNERS, 8]]) {
    const board = boardFor(count);
    assert.equal(board.size, size, `${count} partners`);
    assert.equal(board.squares.length, count);
    const all = [board.home, ...board.squares];
    assert.equal(new Set(all).size, all.length, 'no square is used twice');
    for (const square of all) assert.ok(square.charCodeAt(0) - 96 <= size && square[1] >= 1 && square[1] <= size);
    for (let i = 1; i < all.length; i++) assert.ok(isKnightMove(all[i - 1], all[i]), `${all[i - 1]} to ${all[i]}`);
  }
});

test('the knight takes the shortest legal way', () => {
  assert.deepEqual(knightPath('c3', 'c3', 5), []);
  assert.deepEqual(knightPath('c3', 'b5', 5), ['b5']);
  const path = knightPath('a1', 'e5', 5);
  assert.equal(path.length, 4);
  assert.equal(path.at(-1), 'e5');
  ['a1', ...path].reduce((from, to) => { assert.ok(isKnightMove(from, to)); return to; });
});

test('partners are cleaned, and problems name the partner', () => {
  const [first, second] = normalizePartners([
    { id: 'a', name: ' Royal Club ', link: 'royal.example', image: '/media/x.png', info: ' Hi ', extra: 1 },
    { id: 'a', name: 'Two' },
  ]);
  assert.deepEqual(first, { id: 'a', name: 'Royal Club', image: '/media/x.png', link: 'https://royal.example/', info: 'Hi', infoAr: '' });
  assert.notEqual(second.id, 'a');
  assert.throws(() => normalizePartners([{ name: 'A' }, { name: ' ' }]), error => error.index === 1);
  for (const link of ['javascript:alert(1)', 'data:text/html,x', 'nonsense']) assert.throws(() => normalizePartners([{ name: 'A', link }]), /website address/);
  for (const image of ['https://other.example/x.png', '/media/../x', '/media/x"y.png']) assert.throws(() => normalizePartners([{ name: 'A', image }]), /uploaded/);
  assert.throws(() => normalizePartners(Array.from({ length: MAX_PARTNERS + 1 }, () => ({ name: 'A' }))), /full/);
  assert.throws(() => normalizePartners({}), /not valid/);
});

test('initials stand in for a missing image', () => {
  assert.equal(initials('Royal chess club'), 'RC');
  assert.equal(initials('نادي عمان'), 'ن ع');
  assert.equal(initials(''), '');
});
