import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeEmbedUrl, youtubeId } from './youtube.js';

test('reads the video id from every common YouTube link', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    '  https://www.youtube.com/live/dQw4w9WgXcQ  ',
  ]) assert.equal(youtubeId(url), 'dQw4w9WgXcQ', url);
});

test('refuses links that are not a YouTube video', () => {
  for (const url of ['', 'not a link', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/channel/UC123', 'javascript:alert(1)', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>'])
    assert.equal(youtubeId(url), '', url);
});

test('builds the privacy-friendly player address', () => {
  assert.equal(youtubeEmbedUrl('dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1');
  assert.equal(youtubeEmbedUrl('bad'), '');
});
