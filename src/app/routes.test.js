import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePath, pathFor, titleFor } from './routes.js';

test('simple views round-trip', () => {
  for (const view of ['home', 'store', 'start', 'library', 'cart', 'account', 'signin', 'signup', 'recover', 'help', 'review', 'bots', 'partners', 'editor']) {
    assert.equal(parsePath(pathFor({ view })).view, view);
  }
});

test('course and lesson addresses carry the book and 1-based positions', () => {
  assert.equal(pathFor({ view: 'product', activeId: 'italian-game' }), '/courses/italian-game');
  assert.equal(pathFor({ view: 'learn', activeId: 'italian-game', lessonNo: 3, stepNo: 0 }), '/learn/italian-game/4');
  assert.equal(pathFor({ view: 'learn', activeId: 'italian-game', lessonNo: 3, stepNo: 2 }), '/learn/italian-game/4/3');
  assert.deepEqual(parsePath('/learn/italian-game/4/3'), { view: 'learn', activeId: 'italian-game', lessonNo: 3, stepNo: 2 });
  assert.deepEqual(parsePath('/courses/italian-game/'), { view: 'product', activeId: 'italian-game', lessonNo: 0, stepNo: 0 });
  assert.equal(pathFor({ view: 'practice', activeId: 'italian-game' }), '/practice/italian-game');
  assert.deepEqual(parsePath('/practice/italian-game'), { view: 'practice', activeId: 'italian-game', lessonNo: 0, stepNo: 0 });
  assert.equal(pathFor({ view: 'practice', activeId: 'italian-game', lessonNo: 2, line: true }), '/practice/italian-game/3');
  assert.deepEqual(parsePath('/practice/italian-game/3'), { view: 'practice', activeId: 'italian-game', lessonNo: 2, stepNo: 0, line: true });
  assert.equal(parsePath('/practice/italian-game/0').view, 'notfound');
});

test('ids with special characters are encoded', () => {
  const path = pathFor({ view: 'product', activeId: 'a b/c' });
  assert.equal(path, '/courses/a%20b%2Fc');
  assert.equal(parsePath(path).activeId, 'a b/c');
});

test('bad numbers fall back to the first lesson and step', () => {
  assert.deepEqual(parsePath('/learn/x/zero/-2'), { view: 'learn', activeId: 'x', lessonNo: 0, stepNo: 0 });
});

test('unknown addresses are not found', () => {
  assert.equal(parsePath('/nope').view, 'notfound');
  assert.equal(parsePath('/courses').view, 'store');
  assert.equal(parsePath('/courses/a/b').view, 'notfound');
  assert.equal(parsePath('/courses/%E0%A4%A').view, 'notfound');
  assert.equal(parsePath('/').view, 'home');
  assert.equal(parsePath('/index.html').view, 'home');
});

test('titles', () => {
  assert.equal(titleFor('home', { brandName: 'Arena' }), 'Arena');
  assert.equal(titleFor('store', { brandName: 'Arena' }), 'Courses · Arena');
  assert.equal(titleFor('learn', { brandName: 'Arena', bookTitle: 'Book', lessonTitle: 'L1' }), 'L1 · Book · Arena');
});

test('legal pages have their own addresses and titles', () => {
  for (const view of ['terms', 'privacy', 'refunds']) {
    const path = pathFor({ view });
    assert.equal(parsePath(path).view, view);
    assert.notEqual(titleFor(view), 'Chess Arena');
  }
});

test('event addresses', () => {
  for (const view of ['events', 'eventNew', 'myEvents']) assert.equal(parsePath(pathFor({ view })).view, view);
  assert.equal(pathFor({ view: 'eventNew' }), '/events/new');
  for (const view of ['event', 'eventEdit', 'eventManage', 'organizer']) {
    const parsed = parsePath(pathFor({ view, activeId: 'amman-open-2026' }));
    assert.equal(parsed.view, view);
    assert.equal(parsed.activeId, 'amman-open-2026');
  }
  assert.equal(parsePath('/events/x/delete').view, 'notfound');
  assert.equal(titleFor('event', { pageTitle: 'Amman Open', brandName: 'A' }), 'Amman Open · A');
});

test('Elodle lives at /elodle, and its first address still opens it', () => {
  assert.equal(pathFor({ view: 'guess' }), '/elodle');
  assert.equal(parsePath('/elodle').view, 'guess');
  assert.equal(parsePath('/guess-the-elo').view, 'guess');
  assert.equal(pathFor({ view: 'puzzles', activeId: 'italian' }), '/puzzles/italian');
  assert.equal(parsePath('/puzzles/italian').activeId, 'italian');
});

test('class links and instructor pages have addresses', () => {
  for (const [view, path, id] of [['join', '/join/ABCD2345', 'ABCD2345'], ['instructor', '/instructors/rana-haddad', 'rana-haddad']]) {
    assert.equal(pathFor({ view, activeId: id }), path);
    assert.deepEqual([parsePath(path).view, parsePath(path).activeId], [view, id]);
  }
});
