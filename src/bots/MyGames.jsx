import React, { useState } from 'react';
import { Bot, BookOpen, Gamepad2 } from 'lucide-react';
import { t } from '../i18n.js';
import { EmptyState } from '../ui/common.jsx';
import BotGames from './GameReview.jsx';

const FILTERS = [
  ['all', 'All games', Gamepad2, null],
  ['bot', 'Against bots', Bot, g => g.opponent?.kind === 'bot'],
  ['book', 'Opening practice', BookOpen, g => g.opponent?.kind === 'book'],
];

/** Every game the player has played: against bots and against books' opening computers. */
export default function MyGames({ user, notify, go }) {
  const [filter, setFilter] = useState('all');
  const current = FILTERS.find(f => f[0] === filter);
  return (
    <div className="page bot-page my-games">
      <header className="page-head">
        <div>
          <h1>{t('My games')}</h1>
          <p className="lede">{t('Every game you played against bots and opening computers. Open a game to review it move by move.')}</p>
        </div>
      </header>
      <div className="segmented my-games-filter" role="tablist" aria-label={t('Show')}>
        {FILTERS.map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={filter === key} className={filter === key ? 'is-on' : ''} onClick={() => setFilter(key)}>
            <Icon size={15} aria-hidden="true" /> {t(label)}
          </button>
        ))}
      </div>
      <BotGames
        key={filter}
        source="/api/bot-games"
        user={user}
        notify={notify}
        filter={current[3]}
        title={t(current[1])}
        label={t('My games')}
        onContinue={() => go('bots')}
        empty={(
          <EmptyState title={t('No games yet')} action={<button className="btn btn-primary" onClick={() => go('bots')}>{t('Play a bot')}</button>}>
            {t('Games you finish against a bot or a book’s opening computer appear here.')}
          </EmptyState>
        )}
      />
    </div>
  );
}
