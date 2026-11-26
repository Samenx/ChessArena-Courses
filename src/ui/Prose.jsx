import React from 'react';

const TOKENS = /(\*\*[^*]+\*\*|\*[^*]+\*|\[\[img:[A-Za-z0-9_-]{1,60}\]\])/g;

function inline(text, keyBase, renderMedia) {
  const parts = [];
  let last = 0;
  let match;
  let i = 0;
  TOKENS.lastIndex = 0;
  while ((match = TOKENS.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyBase}-${i++}`;
    if (token.startsWith('[[img:')) {
      // A picture placed in the text. Without pictures (e.g. a heading) the marker is hidden.
      const node = renderMedia?.(token.slice(6, -2), key);
      if (node) parts.push(node);
    } else {
      parts.push(token.startsWith('**')
        ? <strong key={key}>{token.slice(2, -2)}</strong>
        : <em key={key}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+\)\s+/;
const HEADING = /^\s*#{2,4}\s+/;

/** Group a paragraph's lines into text, bullet lists, numbered lists and sub-headings. */
function blocks(para) {
  const out = [];
  for (const line of para.split('\n')) {
    const kind = HEADING.test(line) ? 'h' : BULLET.test(line) ? 'ul' : NUMBERED.test(line) ? 'ol' : 'p';
    const text = line.replace(kind === 'h' ? HEADING : kind === 'ul' ? BULLET : kind === 'ol' ? NUMBERED : /^/, '');
    const last = out.at(-1);
    if (kind === 'h') out.push({ kind, lines: [text] });
    else if (last && last.kind === kind) last.lines.push(text);
    else out.push({ kind, lines: [text] });
  }
  return out;
}

/**
 * Author text → reading text. Blank-line paragraphs, line breaks, **bold**, *italic*,
 * "- " bullet lists, "1) " numbered lists, "#### " sub-headings, and [[img:id]] pictures
 * placed anywhere in the text (rendered with `renderMedia(id, key)`).
 */
export default function Prose({ text, className = '', renderMedia }) {
  const source = String(text || '').trim();
  if (!source) return null;
  return (
    <div className={`prose ${renderMedia ? 'has-media' : ''} ${className}`}>
      {source.split(/\n\s*\n/).flatMap((para, p) => blocks(para).map((block, b) => {
        const key = `${p}-${b}`;
        if (block.kind === 'h') return <h4 key={key} dir="auto">{inline(block.lines[0], key, renderMedia)}</h4>;
        if (block.kind === 'ul' || block.kind === 'ol') {
          const List = block.kind;
          return <List key={key} dir="auto">{block.lines.map((line, i) => <li key={i}>{inline(line, `${key}-${i}`, renderMedia)}</li>)}</List>;
        }
        return (
          <p key={key} dir="auto">
            {block.lines.map((line, l, all) => (
              <React.Fragment key={l}>{inline(line, `${key}-${l}`, renderMedia)}{l < all.length - 1 && <br />}</React.Fragment>
            ))}
          </p>
        );
      }))}
    </div>
  );
}

/** One line of author text with **bold** / *italic* (used for headlines). */
export function InlineText({ text }) {
  return <>{inline(String(text || ''), 'inline')}</>;
}
