import React from 'react';
import { t } from '../i18n.js';
import { RANKS } from './core.js';
import { Piece, pieceName } from './pieces.jsx';

/** Ranks stand evenly along the strip; the walk between two of them is measured by the puzzles solved. */
function placeOf(status) {
  const here = RANKS[status.rankIndex], next = RANKS[status.rankIndex + 1];
  if (!next) return 1;
  const part = Math.min(1, Math.max(0, (status.solved / (status.total || 1) - here.at) / (next.at - here.at)));
  return (status.rankIndex + part) / (RANKS.length - 1);
}

/** The road itself: a strip of board squares from pawn to queen, with the learner's piece standing on it. */
export default function RoadTrack({ status, small = false }) {
  return (
    <div
      className={`road-track ${small ? 'is-small' : ''}`} style={{ '--at': placeOf(status) }}
      role="progressbar" aria-valuemin={0} aria-valuemax={status.total} aria-valuenow={status.solved}
      aria-valuetext={t('{piece}. {n} of {total} puzzles solved.', { piece: pieceName(status.rank), n: status.solved, total: status.total })} aria-label={t('Road to Queen')}
    >
      <span className="road-strip"><span className="road-walked" /></span>
      {RANKS.map((rank, i) => (
        <span key={rank.id} className={`road-stop ${i <= status.rankIndex ? 'is-reached' : ''} ${i === status.rankIndex ? 'is-mine' : ''}`} style={{ '--stop': i / (RANKS.length - 1) }}>
          <Piece id={rank.id} size={small ? 18 : 26} />
          {!small && <span className="road-stop-name">{pieceName(rank.id)}</span>}
        </span>
      ))}
      {status.percent < 100 && <span className="road-me"><Piece id={status.rank} size={small ? 24 : 38} /></span>}
    </div>
  );
}
