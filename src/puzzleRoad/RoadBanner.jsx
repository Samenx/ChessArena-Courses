import React, { useMemo } from 'react';
import { Lock, Play } from 'lucide-react';
import { t } from '../i18n.js';
import { openPuzzles, roadStatus, totalPuzzles } from './core.js';
import { nextText } from './pieces.jsx';
import RoadTrack from './RoadTrack.jsx';
import useRoad from './useRoad.js';

/** The way in, on the book's page: where the learner stands on the road, and the button to play. */
export default function RoadBanner({ book, user, onOpen }) {
  const puzzles = useMemo(() => openPuzzles(book), [book]);
  const total = useMemo(() => totalPuzzles(book), [book]);
  if (!total) return null;
  return <Banner book={book} user={user} onOpen={onOpen} puzzles={puzzles} total={total} />;
}

function Banner({ book, user, onOpen, puzzles, total }) {
  const { road } = useRoad(book.id, user?.id);
  const status = roadStatus(puzzles, road.results, total);
  const started = Object.keys(road.results).length > 0;
  return (
    <section className="road-banner" aria-labelledby="road-banner-title">
      <div className="road-banner-copy">
        <h2 id="road-banner-title">{t('Road to Queen')}</h2>
        <p>{started ? nextText(status) : t('Start as a pawn, solve this book’s puzzles, finish as a queen. Puzzles on the road: {n}.', { n: total })}</p>
      </div>
      {puzzles.length
        ? <button type="button" className="btn btn-primary btn-lg" onClick={onOpen}><Play size={16} className="flip-rtl" /> {started ? t('Continue the road') : puzzles.length < total ? t('Play the free puzzles') : t('Play the puzzles')}</button>
        : <p className="road-banner-lock"><Lock size={14} aria-hidden="true" /> {Number(book.price) > 0 ? t('Opens with the full course') : t('Opens when you enroll, free')}</p>}
      <RoadTrack status={status} />
    </section>
  );
}
