import React from 'react';
import GameReplay from '../ui/GameReplay.jsx';
import { formatMoney } from '../commerce/money.js';
import { t } from '../i18n.js';
import { ChessComIcon, LichessIcon } from '../ui/brandIcons.jsx';

/** The chess bot product page: shown to guests, and to signed-in people before they build a bot. */
export default function BotLanding({ settings, user, go, form, copy = {} }) {
  const price = settings ? formatMoney(settings.price, settings.currency) : '';
  const scrollToForm = () => document.getElementById('bot-build')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="bl">
      <section className="table-hero is-page">
        <div className="table-hero-inner">
          <div className="table-hero-copy">
            <h1 dir="auto">{copy.title || t('Your next opponent, rebuilt from real games.')}</h1>
            <p dir="auto">{copy.subtitle || t('Enter any Lichess or Chess.com username. We analyse their games and train a bot on how that player really thinks: favourite openings, pet traps, tactical habits and typical mistakes.')}</p>
            <div className="table-hero-actions">
              {user
                ? <button className="btn btn-lg btn-ivory" onClick={scrollToForm}>{t('Build my bot')}</button>
                : <><button className="btn btn-lg btn-ivory" onClick={() => go('signup')}>{t('Create a free account')}</button><button className="btn btn-lg btn-ghost-light" onClick={() => go('signin')}>{t('Sign in')}</button></>}
            </div>
            <ul className="table-hero-facts">
              <li><b>{t('Free')}</b> {t('Fast bots, unlimited games')}</li>
              <li><b>{Number(settings?.limits?.deepGames ?? 200).toLocaleString('en-US')}</b> {t('games for In-depth bots')}</li>
              <li><b>{Number(settings?.limits?.masterGames ?? 2000).toLocaleString('en-US')}</b> {t('games for Master bots')}</li>
              {/* keeps its place while the price loads */}
              {(price || !settings) && <li style={price ? undefined : { visibility: 'hidden' }}><b>{price || '0'}</b> {t('Pro, per {days} days', { days: settings?.days || 30 })}</li>}
            </ul>
          </div>
          <GameReplay game="immortal" className="table-hero-board" />
        </div>
      </section>

      <section className="bl-steps" aria-label={t('How it works')}>
        {[
          [t('Connect a player'), <>{t('A Lichess or Chess.com username, or a PGN file of games.')} <span className="bl-step-brands"><LichessIcon size={18} label="Lichess" /><ChessComIcon size={18} label="Chess.com" /></span></>],
          [t('We learn their chess'), t('Every move is checked and sorted into openings, tactics, habits and mistakes.')],
          [t('Play the bot'), t('It answers with the moves that player would choose, at their level.')],
        ].map(([title, text], i) => (
          <article key={i} className="bl-step">
            <span className="bl-step-n">{i + 1}</span>
            <div><h3>{title}</h3><p>{text}</p></div>
          </article>
        ))}
      </section>

      <section className="bl-features">
        {[
          [t('Same openings and traps'), t('Plays the lines the player repeats, even the dubious ones.')],
          [t('Same tactical habits'), t('Goes for the forks, pins and sacrifices they like.')],
          [t('Same level'), t('Makes the kind of mistakes the player makes, no more and no fewer.')],
          [t('A full style report'), t('Spider chart, openings, weak spots and habits on one page.')],
        ].map(([title, text]) => (
          <div key={title} className="bl-feature"><h3>{title}</h3><p>{text}</p></div>
        ))}
      </section>

      {form && <section id="bot-build" className="bl-build">{form}</section>}
    </div>
  );
}
