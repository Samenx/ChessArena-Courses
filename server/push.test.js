import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTimeZone, pushSubject, validSubscription } from './lib/push.js';
import { dailyMessage, dueNow, localTime } from './lib/dailyReminder.js';

const KEYS = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };

test('only subscriptions on the browsers’ push services are accepted', () => {
  assert.deepEqual(validSubscription({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: KEYS }), { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...KEYS });
  assert.ok(validSubscription({ endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', keys: KEYS }));
  assert.ok(validSubscription({ endpoint: 'https://web.push.apple.com/x', keys: KEYS }));
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://user:pw@fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'not a url'])
    assert.equal(validSubscription({ endpoint, keys: KEYS }), null, endpoint);
  assert.equal(validSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'short', auth: KEYS.auth } }), null);
  assert.equal(validSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { ...KEYS, auth: 'bad auth!' } }), null);
  assert.equal(validSubscription(null), null);
});

test('time zones and the push subject fall back safely', () => {
  assert.equal(cleanTimeZone('Asia/Amman'), 'Asia/Amman');
  assert.equal(cleanTimeZone('Mars/Base'), 'UTC');
  assert.equal(cleanTimeZone(''), 'UTC');
  assert.equal(pushSubject({ APP_URL: 'https://chessarenas.games/' }), 'https://chessarenas.games');
  assert.equal(pushSubject({ APP_URL: 'http://localhost:3001', MAIL_FROM: 'Chess Arena <hello@example.org>' }), 'mailto:hello@example.org');
});

test('the reminder goes out once, in the learner’s evening', () => {
  const now = new Date('2026-12-13T15:30:00Z'); // 18:30 in Amman (UTC+3), 15:30 in London
  assert.deepEqual(localTime('Asia/Amman', now), { date: '2026-12-13', hour: 18 });
  assert.equal(dueNow(localTime('Asia/Amman', now), null), true);
  assert.equal(dueNow(localTime('Asia/Amman', now), '2026-12-12'), true);
  assert.equal(dueNow(localTime('Asia/Amman', now), '2026-12-13'), false); // already sent today
  assert.equal(dueNow(localTime('Europe/London', now), null), false); // too early there
  assert.equal(dueNow(localTime('Asia/Amman', new Date('2026-12-13T19:30:00Z')), null), false); // 22:30: too late
});

test('the daily message: nothing after studying, the streak first, then course or puzzle', () => {
  const date = '2026-12-13';
  assert.equal(dailyMessage({ date, days: ['2026-12-13'] }), null);

  const streak = dailyMessage({ date, days: ['2026-12-11', '2026-12-12'], course: { id: 'c1', title: 'Italian Game', lessonIndex: 2 } });
  assert.equal(streak.title, 'Keep your 2-day streak');
  assert.equal(streak.url, '/review');

  const course = { id: 'italian game', title: 'Italian Game', lessonIndex: 2 };
  const onlyCourse = dailyMessage({ date, course });
  assert.equal(onlyCourse.title, 'Continue Italian Game');
  assert.equal(onlyCourse.url, '/learn/italian%20game/3');

  assert.equal(dailyMessage({ date, puzzle: { step: {} } }).title, 'Today’s puzzle is ready');
  assert.equal(dailyMessage({ date }).title, 'Time for some chess');

  // with both a course and a puzzle, the days alternate between them
  const titles = new Set(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map(d => dailyMessage({ date: d, course, puzzle: { step: {} } }).title));
  assert.deepEqual([...titles].sort(), ['Continue Italian Game', 'Today’s puzzle is ready']);

  const ar = dailyMessage({ date, days: ['2026-12-11', '2026-12-12'] }, 'ar');
  assert.equal(ar.title, 'حافظ على سلسلة أيامك (2)');
  assert.equal(ar.tag, 'daily-reminder');
});

test('on Sunday evenings the weekly summary replaces the reminder', async () => {
  const { isSunday, weeklyMessage } = await import('./lib/dailyReminder.js');
  assert.equal(isSunday('2026-12-13'), true);
  assert.equal(isSunday('2026-12-14'), false);
  const week = ['2026-12-07', '2026-12-09', '2026-12-13'];
  assert.equal(weeklyMessage({ date: '2026-12-13', days: week, goal: 3, lessons: 4 }).title, 'Weekly goal reached: 3 of 3 days');
  assert.equal(weeklyMessage({ date: '2026-12-13', days: week, goal: 5 }).title, 'This week: 3 of 5 days');
  assert.equal(weeklyMessage({ date: '2026-12-13', days: week, goal: 3, lessons: 4 }).body, 'You finished 4 lessons. See your progress.');
  assert.equal(weeklyMessage({ date: '2026-12-13', days: ['2026-12-01'], goal: 3 }).title, 'A new week starts tomorrow');
});
