import test from 'node:test';
import assert from 'node:assert/strict';
import { insertAt, mediaToken, nextMediaId, normalizeStepMedia, placedMediaIds, removeToken, stepMediaStyle } from './stepMedia.js';

test('fills defaults and clamps sizes', () => {
  const [item] = normalizeStepMedia([{ id: 'a', kind: 'image', url: '/media/x.png', width: 400, layout: 'wrap-end', radius: -3 }]);
  assert.equal(item.width, 100);
  assert.equal(item.radius, 0);
  assert.equal(item.layout, 'wrap-end');
  assert.equal(item.controls, true);
  assert.equal(normalizeStepMedia([{ url: '/media/a.png', layout: 'inline' }])[0].layout, 'inline');
  assert.equal(normalizeStepMedia([{ url: '/media/a.png', layout: 'above' }])[0].layout, 'above');
  assert.equal(normalizeStepMedia([{ url: '/media/a.png', layout: 'sideways' }])[0].layout, 'wrap-start');
});

test('rejects unsafe links and autoplaying videos are muted', () => {
  assert.throws(() => normalizeStepMedia([{ url: 'javascript:alert(1)' }]), /uploaded file or an HTTPS link/);
  assert.equal(normalizeStepMedia([{ kind: 'video', url: '/media/v.mp4', autoplay: true }])[0].muted, true);
  assert.throws(() => normalizeStepMedia([{ kind: 'video', url: 'https://example.com/v.mp4' }]), /YouTube/);
});

test('pictures are placed anywhere in the text with markers', () => {
  const text = `The king ${mediaToken('pic1')} walks forward.\n\n${mediaToken('pic2')}`;
  assert.deepEqual(placedMediaIds(text), ['pic1', 'pic2']);
  assert.equal(removeToken(text, 'pic1'), 'The king walks forward.\n\n[[img:pic2]]');
  assert.deepEqual(insertAt('abcd', 2, 'X'), { text: 'abXcd', cursor: 3 });
  assert.equal(nextMediaId([{ id: 'pic1' }, { id: 'pic3' }]), 'pic4');
  assert.equal(nextMediaId([{ id: 'pic2' }]), 'pic3');
});

test('wrapping decides how text flows around the picture', () => {
  assert.equal(stepMediaStyle({ layout: 'wrap-start', width: 40 }).float, 'inline-start');
  assert.equal(stepMediaStyle({ layout: 'inline', width: 20 }).display, 'inline-block');
  assert.equal(stepMediaStyle({ layout: 'break', width: 50, align: 'center' }).marginInlineStart, 'auto');
});
