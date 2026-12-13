import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t } from '../i18n.js';
import Avatar from '../ui/Avatar.jsx';
import { EmptyState } from '../ui/common.jsx';

/** Who plays this bot: wins first, then the quickest win. Share the bot to fill it with friends. */
export default function Leaderboard({ bot, onPlay }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/bots/${enc(bot.id)}/leaderboard`).then(setData).catch(e => setError(e.message)); }, [bot.id]);
  if (error) return <p className="callout callout-bad">{error}</p>;
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  if (!data.players.length) return (
    <EmptyState glyph="♔" title={t('No finished games yet')} action={<button className="btn btn-primary" onClick={onPlay}>{t('Play now')}</button>}>
      {t('Win a game to take the first place. Share the bot so friends can try to beat your score.')}
    </EmptyState>
  );
  return (
    <section className="panel bot-panel leaderboard">
      <header className="panel-head"><div><h3><Trophy size={16} aria-hidden="true" /> {t('Leaderboard')}</h3><p className="muted small">{t('Everyone who plays {name}. Most wins first; the quickest win breaks a tie.', { name: bot.name })}</p></div></header>
      <ol className="leaderboard-list">
        {data.players.map((p, i) => (
          <li key={i} className={p.me ? 'is-me' : ''}>
            <span className="leaderboard-rank">{i + 1}</span>
            <Avatar avatar={p.avatar} seed={p.name} size={32} />
            <b className="leaderboard-name"><bdi>{p.me ? t('You') : p.name}</bdi></b>
            <span className="leaderboard-stat"><b>{p.wins}</b> <small>{t('wins')}</small></span>
            <span className="leaderboard-stat"><b>{p.fastest ? t('{n} moves', { n: p.fastest }) : '—'}</b> <small>{t('fastest win')}</small></span>
            <span className="leaderboard-stat is-quiet"><b>{p.games}</b> <small>{t('games')}</small></span>
          </li>
        ))}
      </ol>
    </section>
  );
}
