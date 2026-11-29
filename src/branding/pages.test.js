import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPageSections, normalizePages, pageKeyFor, pageSections } from './pages.js';

test('pages keep their own content once and accept home page sections around it', () => {
  const pages = normalizePages({ bots: { sections: [{ type: 'text', content: { title: 'Hello', body: 'x' } }, { type: 'page', hidden: true, content: { title: 'Meet your rival', subtitle: '' } }] } });
  const [text, own] = pages.bots.sections;
  assert.equal(text.type, 'text');
  assert.equal(own.id, 'page');
  assert.equal(own.hidden, false);
  assert.equal(own.content.title, 'Meet your rival');
});

test('pages refuse missing or doubled page content and unknown pages', () => {
  assert.throws(() => normalizePages({ store: { sections: [{ type: 'text', content: { title: 'a' } }] } }), /exactly once/);
  assert.throws(() => normalizePages({ store: { sections: [{ type: 'page' }, { type: 'page' }] } }), /exactly once/);
  assert.throws(() => normalizePages({ editor: { sections: defaultPageSections() } }), /not a page/);
});

test('texts are kept only for pages whose own wording can be edited', () => {
  const pages = normalizePages({ store: { sections: [{ type: 'page', content: { title: 'Ignored' } }] } });
  assert.equal(pages.store.sections[0].content.title, '');
});

test('views map to editable pages and unedited pages show only their content', () => {
  assert.equal(pageKeyFor('signup'), 'auth');
  assert.equal(pageKeyFor('bots'), 'bots');
  assert.equal(pageKeyFor('editor'), '');
  assert.deepEqual(pageSections({}, 'bots').map(s => s.type), ['page']);
});
