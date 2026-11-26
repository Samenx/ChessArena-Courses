import React from 'react';

function inline(text, keyBase) {
  const parts = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let match;
  let i = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    parts.push(token.startsWith('**')
      ? <strong key={`${keyBase}-${i++}`}>{token.slice(2, -2)}</strong>
      : <em key={`${keyBase}-${i++}`}>{token.slice(1, -1)}</em>);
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
 * "- " bullet lists, "1) " numbered lists and "#### " sub-headings.
 */
export default function Prose({ text, className = '' }) {
  const source = String(text || '').trim();
  if (!source) return null;
  return (
    <div className={`prose ${className}`}>
      {source.split(/\n\s*\n/).flatMap((para, p) => blocks(para).map((block, b) => {
        const key = `${p}-${b}`;
        if (block.kind === 'h') return <h4 key={key} dir="auto">{inline(block.lines[0], key)}</h4>;
        if (block.kind === 'ul' || block.kind === 'ol') {
          const List = block.kind;
          return <List key={key} dir="auto">{block.lines.map((line, i) => <li key={i}>{inline(line, `${key}-${i}`)}</li>)}</List>;
        }
        return (
          <p key={key} dir="auto">
            {block.lines.map((line, l, all) => (
              <React.Fragment key={l}>{inline(line, `${key}-${l}`)}{l < all.length - 1 && <br />}</React.Fragment>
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
