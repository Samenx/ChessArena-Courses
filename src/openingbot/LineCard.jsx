import React, { useMemo } from 'react';
import { Chess } from 'chess.js';
import { Award, Lock, Play, Target } from 'lucide-react';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { BotCrest, botName, LineRibbon, useBookBot } from './identity.jsx';

function fenAfterUci(ucis) {
  const chess = new Chess();
  for (const u of ucis || []) {
    try { chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
  }
  return chess.fen();
}

/**
 * "Now play it": after a lesson that teaches an opening line, the book's bot offers to play that
 * very line against the student. Readers without the book see it locked.
 */
export default function LineCard({ book, lesson, clientId, onPlay, onUnlock, unlockLabel }) {
  const bot = useBookBot(book, clientId);
  const line = bot && lesson ? bot.line(lesson.id) : null;
  const fen = useMemo(() => (line?.uci ? fenAfterUci(line.uci) : null), [line?.uci]);
  if (!book?.practice?.enabled || !line) return null;
  const canPlay = Boolean(book.owned || book.canManage);
  const name = botName(book, bot);
  return (
    <section className={`line-card ${canPlay ? '' : 'is-locked'}`} aria-label={t('Play this line')}>
      {fen && (
        <div className="line-card-board">
          <Board fen={fen} orientation={line.side === 'b' ? 'black' : 'white'} coordinates={false} sound={false} animation={0} label={t('Where the line ends')} />
        </div>
      )}
      <div className="line-card-body">
        <div className="line-card-who">
          <BotCrest book={book} size={38} />
          <span className="spar-kicker">{t('Trained on this book')}</span>
        </div>
        <h2 dir="auto">{t('Now play it against the {name}', { name })}</h2>
        <p dir="auto">{canPlay ? t('It will play “{line}” against you, move for move.', { line: lesson.title }) : t('Get the book, and its bot plays “{line}” against you, move for move.', { line: lesson.title })}</p>
        {line.main && <LineRibbon target={line.main} compact />}
        {line.mastered && <span className="spar-mastered"><Award size={14} /> {t('You have mastered this line')}</span>}
        <div className="line-card-actions">
          {canPlay ? (
            <>
              <button className="btn btn-gold" onClick={() => onPlay('free')}><Play size={16} /> {t('Play this line')}</button>
              <button className="btn" onClick={() => onPlay('drill')}><Target size={16} /> {line.mastered ? t('Drill it again') : t('Drill it')}</button>
            </>
          ) : onUnlock && (
            <button className="btn btn-gold" onClick={onUnlock}><Lock size={15} /> {unlockLabel}</button>
          )}
        </div>
      </div>
    </section>
  );
}
