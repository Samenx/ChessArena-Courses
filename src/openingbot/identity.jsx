/*
 * Who the practice computer is: a bot trained on one book. Its name comes from the opening the book
 * teaches (or the author's choice), its crest is a knight on an open book with the book's cover
 * pinned to it, and each lesson that teaches a line can be played against it.
 */
import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { Check } from 'lucide-react';
import { t } from '../i18n.js';
import { api, enc } from '../app/api.js';
import { BookCover } from '../ui/common.jsx';
import { loadOpenings } from '../bots/openingBook.js';

/** The opening a line of moves (uci) reaches, as its family name: "Italian Game". */
export function openingFamily(ucis, openings) {
  if (!openings || !ucis?.length) return '';
  const chess = new Chess();
  let name = '';
  for (const u of ucis) {
    try { chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    name = openings[chess.fen().split(' ').slice(0, 4).join(' ')] || name;
  }
  return name.split(':')[0].trim();
}

const cache = new Map(); // bookId → Promise<{ bot, lines, opening }>
const listeners = new Set();

function load(bookId, clientId) {
  if (!cache.has(bookId)) {
    cache.set(bookId, Promise.all([api(`/api/books/${enc(bookId)}/practice/lines?clientId=${enc(clientId || '')}`), loadOpenings()])
      .then(([data, openings]) => ({ ...data, opening: openingFamily(data.bot?.main, openings) }))
      .catch(error => { cache.delete(bookId); throw error; }));
  }
  return cache.get(bookId);
}

/** Forget what we know about a book's bot (after a game is saved, or the book was bought). */
export function refreshBookBot(bookId) {
  cache.delete(bookId);
  for (const listener of listeners) listener(bookId);
}

/** The bot of a book: { bot, lines, opening, line(lessonId) }, or null while loading or when it has none. */
export function useBookBot(book, clientId) {
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const enabled = Boolean(book?.practice?.enabled);
  const canPlay = Boolean(book?.owned || book?.canManage);
  useEffect(() => {
    const listener = id => { if (id === book?.id) setVersion(v => v + 1); };
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, [book?.id]);
  useEffect(() => {
    if (!enabled || !book?.id) { setData(null); return undefined; }
    let live = true;
    load(book.id, clientId).then(found => { if (live) setData(found); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [book?.id, enabled, canPlay, clientId, version]);
  if (!data) return null;
  return { ...data, line: lessonId => data.lines?.find(l => String(l.lessonId) === String(lessonId)) || null };
}

/** "Italian Game Bot", the author's own name for it, or "The book's bot". */
export function botName(book, data) {
  const own = book?.practice?.name?.trim();
  if (own) return own;
  if (data?.opening) return t('{opening} Bot', { opening: data.opening });
  return t('The book’s bot');
}

/** The bot's face: a knight on an open book, with the book's cover pinned to it as a seal. */
export function BotCrest({ book, size = 56, seal = true, className = '' }) {
  const id = `crest-${String(book?.id || 'x').replace(/[^\w-]/g, '')}-${size}`;
  return (
    <span className={`bot-crest ${className}`} style={{ '--crest': `${size}px` }} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size} height={size}>
        <defs>
          <radialGradient id={`${id}-g`} cx="35%" cy="28%" r="80%">
            <stop offset="0" stopColor="#fff1c2" />
            <stop offset=".45" stopColor="#f2c14e" />
            <stop offset="1" stopColor="#b97d10" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill={`url(#${id}-g)`} />
        <circle cx="32" cy="32" r="27.5" fill="none" stroke="#7a4f05" strokeOpacity=".35" strokeWidth="1" strokeDasharray="2 2.6" />
        <path d="M12 44 C 20 40.5, 27 41, 32 45 C 37 41, 44 40.5, 52 44 L 52 49 C 44 45.5, 37 46, 32 50 C 27 46, 20 45.5, 12 49 Z" fill="#fffaf0" stroke="#5c3a03" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M32 45 L32 50" stroke="#5c3a03" strokeWidth="1.2" />
        <text x="32" y="41" textAnchor="middle" fontSize="30" fill="#2a1a00" fontFamily="'Segoe UI Symbol','Noto Sans Symbols 2','DejaVu Sans',serif">♞</text>
      </svg>
      {seal && book && <span className="bot-crest-seal"><BookCover book={book} size="xs" /></span>}
    </span>
  );
}

/**
 * The moves of a line as a strip of chips. `target` is the line the lesson teaches (san), `played`
 * the game's moves so far with { san, book }. Moves still to come show faded; the moves of the side
 * `hidden` ('w' or 'b') show as blanks (in Drill mode the student has to find them).
 */
export function LineRibbon({ target = null, played = [], bookPlies = null, hidden = null, done = false, outAt = null, compact = false }) {
  const inBook = bookPlies === null ? played.length : bookPlies;
  const shown = target
    ? Math.max(target.length, Math.min(played.length, inBook))
    : Math.min(played.length, inBook);
  const chips = [];
  let diverged = false;
  for (let i = 0; i < shown; i += 1) {
    const move = played[i];
    const want = target?.[i];
    if (move && i < inBook) {
      if (want && move.san !== want) diverged = true;
      chips.push({ i, san: move.san, state: 'played' });
    } else if (move) {
      chips.push({ i, san: move.san, state: 'off' });
    } else if (!diverged && i >= played.length) {
      const blank = hidden === (i % 2 === 0 ? 'w' : 'b');
      chips.push({ i, san: blank ? '?' : want, state: blank ? 'blank' : 'todo' });
    }
  }
  return (
    <div className={`line-ribbon ${compact ? 'is-compact' : ''}`} dir="ltr">
      <ol aria-label={t('The line')}>
        {chips.map(chip => (
          <li key={chip.i} className={`is-${chip.state}`}>
            {chip.i % 2 === 0 && <span className="line-num">{chip.i / 2 + 1}.</span>}
            <span className="line-san">{chip.san}</span>
          </li>
        ))}
        {!target && bookPlies === null && played.length > 0 && <li className="is-more" aria-hidden="true">…</li>}
      </ol>
      {done && <span className="line-stamp" dir="auto"><Check size={13} strokeWidth={3} /> {t('Line complete')}</span>}
      {!done && outAt !== null && <span className="line-out" dir="auto">{t('Out of book at move {n}', { n: Math.floor(outAt / 2) + 1 })}</span>}
    </div>
  );
}
