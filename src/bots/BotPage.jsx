import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpCircle, Bell, BellOff, Check, Copy, Cpu, Crown, FileUp, Link2, Loader2, Lock, PenLine, Plus, RefreshCw, RotateCcw, Share2, Sparkles, Trash2, Users, Zap } from 'lucide-react';
import { durationLabel, estimateMinutes, minutesLeft } from './eta.js';
import { playCompleteSound } from '../ui/sound.js';
import { api, enc } from '../app/api.js';
import { notificationPermission, showNotice, turnOnNotifications } from '../app/push.js';
import { EmptyState, Progress } from '../ui/common.jsx';
import { formatMoney } from '../commerce/money.js';
import { t, tn } from '../i18n.js';
import BotGame from './BotGame.jsx';
import BotProfile from './BotProfile.jsx';
import BotGames from './GameReview.jsx';
import Leaderboard from './Leaderboard.jsx';
import { dateLabel } from './format.js';
import BotLanding from './BotLanding.jsx';
import SubscribeDialog, { SubscribeButton } from './SubscribeDialog.jsx';
import { cheapestPass, playPriceLabel, usePlay } from '../commerce/playBilling.js';
import Avatar from '../ui/Avatar.jsx';
import AvatarEditor from '../ui/AvatarEditor.jsx';
import useConfirm from '../ui/useConfirm.jsx';
import { buildOnThisDevice, buildingElsewhere, interruptedBuild, onBuild, queuedBuilds } from './builder.js';
import { engineCount, isMobileDevice } from '../engine/pool.js';
import { PLATFORMS, PlatformName } from '../ui/brandIcons.jsx';
import { BOT_TIERS, botTierName, tierAtLeast, SUB_TIER_NAMES } from './plans.js';

const STAGES = [
  ['fetching', 'Fetching the games'],
  ['positions', 'Reading every position'],
  ['engine', 'Analysing every move'],
  ['classifying', 'Finding tactics and mistakes'],
  ['behaviour', 'Learning habits and repeated lines'],
  ['model', 'Training the move model'],
  ['validating', 'Testing it on games it has not seen'],
  ['saving', 'Saving the bot'],
];
const building = bot => ['queued', 'fetching', 'waiting', 'analysing'].includes(bot?.latest?.status);
const needsDevice = bot => ['waiting', 'analysing'].includes(bot?.latest?.status);
const tierOf = bot => bot?.active?.tier || bot?.latest?.tier || 'fast';
const LAST_PLATFORM = 'chessarena-bot-platform';
const deviceMinutes = tier => estimateMinutes(tier, { engines: engineCount(), mobile: isMobileDevice() });

function readFile(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 5_000_000) { reject(new Error(t('The PGN file is too large (5 MB at most).'))); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(t('The file could not be read.')));
    reader.readAsText(file);
  });
}

/** Choose a PGN file and the player in it. Calls onChange({ pgn, player }). */
function PgnPicker({ value, onChange, notify }) {
  const [players, setPlayers] = useState([]);
  const [fileName, setFileName] = useState('');
  const pick = async file => {
    if (!file) return;
    try {
      const pgn = await readFile(file);
      const { players: names } = await api('/api/bots/players', { method: 'POST', body: { pgn } });
      setFileName(file.name);
      setPlayers(names);
      onChange({ pgn, player: names[0]?.name || '' });
      if (!names.length) notify(t('No player names were found in this file.'));
    } catch (error) { notify(error.message); }
  };
  return (
    <div className="bot-pgn">
      <label className="btn"><FileUp size={15} /> {fileName || t('Choose a PGN file')}<input type="file" accept=".pgn,text/plain" hidden onChange={e => pick(e.target.files?.[0])} /></label>
      {players.length > 0 && (
        <label className="field"><span className="field-label">{t('Which player is it?')}</span>
          <select className="select" value={value.player} onChange={e => onChange({ ...value, player: e.target.value })}>
            {players.map(p => <option key={p.name} value={p.name}>{p.name} · {tn(p.games, '{n} game', '{n} games')}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/** Lichess · Chess.com · PGN file as big tiles with the sites' marks: a radio group with arrow keys. */
function PlatformTiles({ value, onChange }) {
  const keys = Object.keys(PLATFORMS);
  const move = (event, i) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const dir = document.documentElement.dir === 'rtl' && event.key.startsWith('Arrow') && ['ArrowLeft', 'ArrowRight'].includes(event.key) ? -step : step;
    const next = keys[(i + dir + keys.length) % keys.length];
    onChange(next);
    event.currentTarget.parentElement.querySelector(`[data-key="${next}"]`)?.focus();
  };
  return (
    <div className="platform-tiles" role="radiogroup" aria-label={t('Where are their games?')}>
      {keys.map((key, i) => {
        const { Icon, name } = PLATFORMS[key];
        const on = value === key;
        return (
          <button key={key} type="button" role="radio" aria-checked={on} data-key={key} tabIndex={on ? 0 : -1}
            className={`platform-tile is-${key} ${on ? 'is-on' : ''}`} onClick={() => onChange(key)} onKeyDown={e => move(e, i)}>
            <span className="platform-tile-icon"><Icon size={28} /></span>
            <span className="platform-tile-name">{t(name)}</span>
            {on && <Check size={15} className="platform-tile-check" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The username, checked against the site as the person types: their avatar and ratings when found,
 * a clear message when not. A network problem never blocks the form.
 */
function UsernameField({ platform, value, onChange, onChecked, minGames = 20 }) {
  const [check, setCheck] = useState({ status: 'idle' });
  const { Icon, name } = PLATFORMS[platform];
  useEffect(() => {
    const username = value.trim();
    if (username.length < 2) { setCheck({ status: 'idle' }); onChecked(null); return undefined; }
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(username)) { setCheck({ status: 'invalid' }); onChecked(false); return undefined; }
    setCheck({ status: 'checking' });
    onChecked(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api(`/api/bots/lookup?platform=${platform}&username=${enc(username)}`, { signal: controller.signal })
        .then(player => {
          // The site's count includes every game; below the minimum there cannot be enough standard ones.
          const few = player.games != null && player.games < minGames;
          setCheck({ status: few ? 'few' : 'found', player }); onChecked(!few);
        })
        .catch(error => {
          if (controller.signal.aborted) return;
          if (error.status === 404) { setCheck({ status: 'missing' }); onChecked(false); } else { setCheck({ status: 'unknown' }); onChecked(true); }
        });
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [platform, value, minGames]);
  const other = platform === 'lichess' ? 'Chess.com' : 'Lichess';
  const p = check.player;
  return (
    <div className="field username-field">
      <label className="field-label" htmlFor="bot-username">{t('{site} username', { site: name })}</label>
      <div className={`username-input is-${check.status}`}>
        <span className="username-prefix" aria-hidden="true"><Icon size={18} /></span>
        <input id="bot-username" className="input input-lg" dir="ltr" value={value} onChange={e => onChange(e.target.value)} placeholder={t('{site} username', { site: name })}
          autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="bot-username-status" aria-invalid={check.status === 'missing' || check.status === 'invalid'} />
        <span className="username-state" aria-hidden="true">
          {check.status === 'checking' && <Loader2 size={16} className="spin" />}
          {check.status === 'found' && <Check size={16} />}
        </span>
      </div>
      <div id="bot-username-status" className="username-status" aria-live="polite">
        {(check.status === 'found' || check.status === 'few') && (
          <div className="player-found">
            {p.avatar ? <img src={p.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span className="player-found-mark"><Icon size={22} /></span>}
            <div>
              <b dir="ltr">{p.title && <em className="player-title">{p.title}</em>}{p.username}</b>
              <small>
                {Object.entries(p.ratings).map(([tc, r]) => <span key={tc}>{t({ bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', correspondence: 'Daily' }[tc] || tc)} <b dir="ltr">{r}</b></span>)}
                {p.games ? <span>{tn(p.games, '{n} game', '{n} games')}</span> : null}
              </small>
            </div>
          </div>
        )}
        {check.status === 'few' && <p className="field-error">{t('{name} has played only {n} games. A bot needs at least {min} standard games.', { name: p.username, n: p.games, min: minGames })}</p>}
        {check.status === 'missing' && <p className="field-error">{t('No {site} account has this username. Check the spelling, or try {other}.', { site: name, other })}</p>}
        {check.status === 'invalid' && <p className="field-error">{t('Usernames use letters, numbers, - and _ only.')}</p>}
        {check.status === 'unknown' && <p className="field-hint">{t('We could not check this name right now. You can still build the bot.')}</p>}
      </div>
    </div>
  );
}

/** Fast · In-depth · Master: what each learns from, how long it takes here, and what it costs. */
function TierCards({ value, onChange, me }) {
  const sub = me.subscription;
  const play = usePlay();
  // in the Android app the starting price is Google Play's
  const from = (tier, price) => {
    if (!play.inApp) return formatMoney(price, me.settings.currency);
    const cheapest = cheapestPass(tier, play);
    return cheapest ? playPriceLabel(cheapest, document.documentElement.lang) : '';
  };
  const cards = [
    { key: 'fast', icon: <Zap size={18} />, title: 'Fast', price: t('Free · unlimited games'), lines: [t('Latest {n} games', { n: me.games?.fast ?? 50 }), t('Good for quick practice')] },
    { key: 'deep', icon: <Sparkles size={18} />, title: 'In-depth', badge: 'Most accurate', price: tierAtLeast(sub, 'pro') ? t('Included in your plan') : (from('pro', me.settings.price) ? t('{tier} · from {price}', { tier: t('Pro'), price: from('pro', me.settings.price) }) : t('Pro')), lines: [t('Latest {n} games', { n: me.games?.deep ?? 200 }), t('Closest to how they really play: opening traps, typical mistakes, time-trouble habits')] },
    { key: 'master', icon: <Crown size={18} />, title: 'Master', price: tierAtLeast(sub, 'premium') ? t('Included in your plan') : (from('premium', me.settings.premiumPrice) ? t('{tier} · from {price}', { tier: t('Premium'), price: from('premium', me.settings.premiumPrice) }) : t('Premium')), lines: [t('Up to {n} games analysed', { n: (me.games?.master ?? 2000).toLocaleString() }), t('Our most detailed bot')] },
  ];
  return (
    <div className="tier-cards" role="radiogroup" aria-label={t('How well should it know them?')}>
      {cards.map(card => {
        const on = value === card.key;
        const needs = BOT_TIERS[card.key].needs;
        const locked = needs && !tierAtLeast(sub, needs) && me.user?.role !== 'admin';
        return (
          <label key={card.key} className={`tier-card is-${card.key} ${on ? 'is-on' : ''}`}>
            <input type="radio" name="bot-tier" checked={on} onChange={() => onChange(card.key)} />
            <span className="tier-card-head">{card.icon}<b>{t(card.title)}</b>{card.badge && <em>{t(card.badge)}</em>}</span>
            <span className="tier-card-price">{locked && <Lock size={12} aria-hidden="true" />}{card.price}</span>
            <ul>{card.lines.map(line => <li key={line}>{line}</li>)}</ul>
            <span className="tier-card-time">{t('Ready in {time} on this device', { time: durationLabel(deviceMinutes(card.key), t) })}</span>
          </label>
        );
      })}
    </div>
  );
}

function CreateBot({ me, notify, onCreated, onSubscribe, onCancel }) {
  const [name, setName] = useState('');
  const [platform, setPlatformState] = useState(() => { try { return PLATFORMS[localStorage.getItem(LAST_PLATFORM)] ? localStorage.getItem(LAST_PLATFORM) : 'lichess'; } catch { return 'lichess'; } });
  const [username, setUsername] = useState('');
  const [checked, setChecked] = useState(null); // true: found (or could not check), false: not found, null: checking
  const [file, setFile] = useState({ pgn: '', player: '' });
  const [tier, setTier] = useState('fast');
  const [busy, setBusy] = useState(false);
  const setPlatform = next => { setPlatformState(next); try { localStorage.setItem(LAST_PLATFORM, next); } catch { /* private mode */ } };
  const needs = BOT_TIERS[tier].needs;
  const mustSubscribe = needs && !tierAtLeast(me.subscription, needs) && me.user?.role !== 'admin';
  const submit = async event => {
    event.preventDefault();
    if (mustSubscribe) { onSubscribe(needs); return; }
    setBusy(true);
    try {
      const bot = await api('/api/bots', { method: 'POST', body: { name: name.trim() || username.trim() || file.player, platform, username: username.trim(), pgn: file.pgn, player: file.player, tier } });
      onCreated(bot);
    } catch (error) {
      if (error.data?.upgrade) onSubscribe(error.data.upgrade);
      notify(error.message);
    } finally { setBusy(false); }
  };
  const source = platform === 'pgn' ? Boolean(file.pgn && file.player) : checked === true;
  const label = mustSubscribe ? t('Subscribe to build {kind}', { kind: t(botTierName(tier)) })
    : tier === 'fast' ? t('Build Fast bot · free') : t('Build {kind} bot', { kind: t(botTierName(tier)) });
  return (
    <form className="panel bot-create" onSubmit={submit} noValidate>
      <header className="bot-create-head">
        <h2>{t('Build a bot')}</h2>
        <p className="muted">{t('Pick a player, choose how well the bot should know them, and your device does the rest.')}</p>
        {onCancel && <button type="button" className="btn btn-quiet btn-sm bot-create-cancel" onClick={onCancel}>{t('Cancel')}</button>}
      </header>
      <ol className="bot-create-steps">
        <li className="bot-create-step">
          <h3><span className="step-n">1</span>{t('Where are their games?')}</h3>
          <PlatformTiles value={platform} onChange={next => { setPlatform(next); setChecked(null); }} />
          <div className="bot-create-source">
            {platform === 'pgn'
              ? <PgnPicker value={file} onChange={setFile} notify={notify} />
              : <UsernameField key={platform} platform={platform} value={username} onChange={setUsername} onChecked={setChecked} minGames={me.minGames} />}
          </div>
        </li>
        <li className={`bot-create-step ${source ? '' : 'is-waiting'}`}>
          <h3><span className="step-n">2</span>{t('How well should it know them?')}</h3>
          <TierCards value={tier} onChange={setTier} me={me} />
        </li>
        <li className={`bot-create-step ${source ? '' : 'is-waiting'}`}>
          <h3><span className="step-n">3</span>{t('Name it')} <i className="muted">{t('optional')}</i></h3>
          <input className="input input-lg" aria-label={t('Bot name')} value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder={username || file.player || t('e.g. Sara’s bot')} />
          <div className="bot-create-submit">
            <button className="btn btn-primary btn-lg" disabled={(!source && !mustSubscribe) || busy}>{busy ? t('Starting…') : label}</button>
            <p className="field-hint">{t('At least {n} standard games are needed. Your device builds the bot in {time}; keep this page open while it does.', { n: me.minGames, time: durationLabel(deviceMinutes(tier), t) })}</p>
          </div>
        </li>
      </ol>
      <p className="field-hint bot-disclaimer">{t('Bots imitate the style in public games. They are not the real player, and we are not affiliated with the player, Lichess or Chess.com. A player who wants their bot removed can ask us through Help and support.')} <a href="/terms" target="_blank" rel="noopener">{t('Terms of Service')}</a></p>
    </form>
  );
}


/** The build running on this page (src/bots/builder.js), as React state. */
function useLocalBuild() {
  const [state, setState] = useState(null);
  useEffect(() => onBuild(next => setState(next ? { ...next } : null)), []);
  return state;
}

function BuildProgress({ bot, onDelete, onRetry, isOwner, samples = [], waitingFor, notify }) {
  const v = bot.latest;
  const local = useLocalBuild();
  const here = local?.versionId === v.id ? local : null;
  const stage = here ? here.stage : v.stage;
  const progress = here ? here.progress : v.progress;
  const current = STAGES.findIndex(([key]) => key === stage);
  const eta = here ? minutesLeft(here.samples || []) : v.status === 'queued' ? null : minutesLeft(samples);
  const [permission, setPermission] = useState(notificationPermission);
  const tier = v.tier || 'fast';
  let note;
  if (here?.error) note = <p className="callout callout-bad" role="alert" dir="auto">{here.error} {isOwner && <button className="btn btn-sm" onClick={onRetry}>{t('Try again')}</button>}</p>;
  else if (here) note = <p className="callout bot-device-note"><Cpu size={15} aria-hidden="true" /> {t('Your device is building this bot. Keep this page open; you can use other tabs and apps.')}</p>;
  else if (isOwner && interruptedBuild(v.id)) note = (
    <div className="callout bot-device-note" role="alert">
      <RotateCcw size={15} aria-hidden="true" />
      <div><b>{t('The last build stopped before it finished.')}</b> {t('The page was closed or the device ran short of memory. It continues from where it stopped, at a gentler pace so the device stays comfortable.')}
        <div className="inline-form"><button className="btn btn-sm btn-primary" onClick={onRetry}>{t('Continue building')}</button></div>
      </div>
    </div>
  );
  else if (waitingFor) note = <p className="callout bot-device-note"><Cpu size={15} aria-hidden="true" /> {t('Waiting for {name} to finish building, then this one starts.', { name: waitingFor })}</p>;
  else if (['queued', 'fetching'].includes(v.status)) note = <p className="muted small">{t('Fetching the games…')}</p>;
  else if (isOwner && buildingElsewhere(v.id)) note = <p className="muted small">{t('This bot is being built in another tab of this browser.')}</p>;
  else if (isOwner) note = <p className="muted small">{t('The bot is built on your device. Open this page to continue.')} <button className="btn btn-sm" onClick={onRetry}>{t('Continue building')}</button></p>;
  else note = <p className="muted small">{t('The owner’s device is building this bot.')}</p>;
  return (
    <section className="panel bot-build" aria-live="polite">
      <div className="bot-build-head">
        <div>
          <h2>{t('Building {name}', { name: bot.name })} <TierBadge tier={tier} /></h2>
          <p className="muted"><PlatformName platform={bot.platform} /> · <span dir="ltr">{bot.username}</span></p>
        </div>
        <b className="bot-build-pct">{progress}%</b>
      </div>
      <Progress value={progress} label={t('Building progress')} />
      <ol className="bot-stages">
        {STAGES.map(([key, label], i) => (
          <li key={key} className={i < current ? 'is-done' : i === current ? 'is-now' : ''}>
            <span className="bot-stage-dot">{i < current ? <Check size={12} /> : i + 1}</span>{t(label)}
          </li>
        ))}
      </ol>
      {note}
      {here?.resumed ? <p className="muted small"><RotateCcw size={13} aria-hidden="true" /> {t('Resuming: the work already done on this device is kept.')}</p> : null}
      {eta && !here?.error ? <p className="muted small">{tn(eta, 'About {n} minute left.', 'About {n} minutes left.')}</p>
        : !here?.error && v.status !== 'failed' ? <p className="muted small">{t('Usually {time} on this device.', { time: durationLabel(deviceMinutes(tier), t) })}</p> : null}
      {tier === 'master' && <p className="muted small">{t('If you close the page, the build continues from where it stopped next time you open it here.')}</p>}
      {permission === 'default' && (
        <button className="btn btn-sm" onClick={() => turnOnNotifications().then(r => setPermission(r.permission)).catch(e => notify?.(e.message))}><Bell size={14} /> {t('Notify me when it is ready')}</button>
      )}
      {permission === 'granted' && <p className="muted small"><Bell size={13} /> {t('We will send you a notification when it is ready.')}</p>}
      {permission === 'denied' && <p className="muted small"><BellOff size={13} /> {t('Notifications are turned off for Chess Arena. Turn them on in your phone or browser settings to hear when the bot is ready.')}</p>}
      {onDelete && <button className="btn btn-quiet btn-sm" onClick={onDelete}><Trash2 size={14} /> {t('Cancel and delete')}</button>}
    </section>
  );
}

export function TierBadge({ tier }) {
  return <span className={`tier-badge is-${tier}`}>{tier === 'fast' ? <Zap size={11} aria-hidden="true" /> : tier === 'master' ? <Crown size={11} aria-hidden="true" /> : <Sparkles size={11} aria-hidden="true" />}{t(botTierName(tier))}</span>;
}

/**
 * Why a bot cannot be played right now, and the ways out: renew, switch to a free Fast bot, or make it
 * the account's free bot. Used on the bot's page and in place of the game setup.
 */
export function LockPanel({ bot, me, onSubscribe, actions, compact = false }) {
  const { lockReason } = bot.access;
  const owner = bot.access.isOwner;
  let title, text;
  if (lockReason === 'extra_bot') {
    title = t('Without a subscription you can play one bot');
    text = owner ? t('{name} is not your free bot. Make it your free bot, or subscribe to play all your bots.', { name: bot.name }) : t('Subscribe to play this bot.');
  } else {
    const tierName = t(SUB_TIER_NAMES[lockReason] || 'Pro');
    title = owner && bot.access.subscription === null ? t('Your {kind} bot is locked', { kind: t(botTierName(bot.access.tier)) }) : t('{kind} bots need {tier}', { kind: t(botTierName(bot.access.tier)), tier: tierName });
    text = owner ? t('Renew {tier} to play it again, or switch it to a free Fast bot. The {kind} version is kept and comes back when you renew.', { tier: tierName, kind: t(botTierName(bot.access.tier)) }) : t('Subscribe to {tier} to play it.', { tier: tierName });
  }
  return (
    <div className={`bot-lock ${compact ? 'is-compact' : ''}`} role="status">
      <span className="bot-lock-icon"><Lock size={18} /></span>
      <div className="bot-lock-text"><b>{title}</b><p>{text}</p>
        {me.pending && <p className="small muted">{t('Payment sent. We will unlock the bot as soon as it is confirmed.')}</p>}
      </div>
      <div className="bot-lock-actions">
        <button className="btn btn-primary" onClick={() => onSubscribe(lockReason === 'extra_bot' ? 'pro' : lockReason)}>{lockReason === 'extra_bot' ? t('Subscribe') : t('Renew {tier}', { tier: t(SUB_TIER_NAMES[lockReason] || 'Pro') })}</button>
        {owner && lockReason !== 'extra_bot' && actions?.switchToFast && <button className="btn" onClick={actions.switchToFast}><Zap size={15} /> {t('Switch to Fast · free')}</button>}
        {owner && lockReason === 'extra_bot' && actions?.makeFree && <button className="btn" onClick={actions.makeFree}>{t('Make this my free bot')}</button>}
      </div>
    </div>
  );
}

function AccessLine({ access }) {
  if (access.isAdmin) return <p className="bot-access is-ok"><Check size={15} /> {t('Admin: unlimited games')}</p>;
  if (access.locked) return <p className="bot-access is-locked"><Lock size={15} /> {t('Locked')}</p>;
  if (access.subscription) return <p className="bot-access is-ok"><Check size={15} /> {t('{tier} until {date}', { tier: t(SUB_TIER_NAMES[access.subscription.tier] || 'Pro'), date: dateLabel(access.subscription.endsAt) })}</p>;
  return <p className="bot-access is-ok"><Check size={15} /> {t('Free · unlimited games')}</p>;
}

/** One click on the bot's home screen: makes the share link if there is none, then opens the phone's share sheet or copies the link. */
function ShareButton({ bot, notify, onChange }) {
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      let token = bot.shareToken;
      if (!token) { ({ shareToken: token } = await api(`/api/bots/${enc(bot.id)}/share`, { method: 'POST' })); onChange(); }
      const link = `${window.location.origin}/bots?bot=${token}`;
      const text = t('Play against {name}, a bot that plays like {player}.', { name: bot.name, player: bot.username });
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: bot.name, text, url: link }); } catch { /* closed */ }
      } else {
        try { await navigator.clipboard.writeText(link); notify(t('Link copied.')); } catch { notify(link); }
      }
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return <button type="button" className="btn btn-sm bot-share-btn" onClick={share} disabled={busy}><Share2 size={15} aria-hidden="true" /> {t('Share')}</button>;
}

function ShareBox({ bot, notify, onChange }) {
  const [confirm, confirmDialog] = useConfirm();
  const link = bot.shareToken ? `${window.location.origin}/bots?bot=${bot.shareToken}` : '';
  const share = async () => { try { await api(`/api/bots/${enc(bot.id)}/share`, { method: 'POST' }); onChange(); } catch (e) { notify(e.message); } };
  const stop = async () => {
    if (!(await confirm({ title: t('Stop sharing?'), message: t('The link stops working and everyone you shared it with loses access.'), action: t('Stop sharing'), danger: true }))) return;
    try { await api(`/api/bots/${enc(bot.id)}/share`, { method: 'DELETE' }); onChange(); } catch (e) { notify(e.message); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); notify(t('Link copied.')); } catch { notify(link); } };
  return (
    <section className="panel bot-panel">
      {confirmDialog}
      <header className="panel-head"><div><h3><Share2 size={16} /> {t('Share')}</h3><p className="muted small">{t('Anyone with the link can add the bot after signing in. Fast bots are free for them too; In-depth and Master bots need their own subscription.')}</p></div></header>
      {link ? (
        <>
          <div className="bot-share-link"><input className="input" dir="ltr" readOnly value={link} onFocus={e => e.target.select()} /><button className="btn" onClick={copy}><Copy size={15} /> {t('Copy')}</button></div>
          <div className="inline-form"><button className="btn btn-quiet btn-sm" onClick={share}><RefreshCw size={14} /> {t('New link')}</button><button className="btn btn-quiet btn-sm" onClick={stop}>{t('Stop sharing')}</button></div>
        </>
      ) : <button className="btn" onClick={share}><Link2 size={15} /> {t('Create a share link')}</button>}
    </section>
  );
}

/** Upgrade, switch kinds, or bring back a kept In-depth / Master version. */
function KindPanel({ bot, me, actions, onSubscribe }) {
  const tier = tierOf(bot);
  const sub = me.subscription;
  const admin = me.user?.role === 'admin';
  const busy = building(bot);
  const offer = kind => {
    const needs = BOT_TIERS[kind].needs;
    if (admin || tierAtLeast(sub, needs)) actions.upgrade(kind); else onSubscribe(needs);
  };
  return (
    <section className="panel bot-panel">
      <header className="panel-head"><div><h3><ArrowUpCircle size={16} /> {t('Kind of bot')}</h3><p className="muted small">{t('This bot is {kind}. A different kind is built as a new version; the current one stays playable until it is ready.', { kind: t(botTierName(tier)) })}</p></div></header>
      <div className="bot-kinds">
        {bot.restorable && <button className="btn btn-primary" disabled={busy} onClick={actions.restore}><RotateCcw size={15} /> {t('Restore {kind} · instant', { kind: t(botTierName(bot.restorable.tier)) })}</button>}
        {tier !== 'deep' && <button className="btn" disabled={busy} onClick={() => offer('deep')}><Sparkles size={15} /> {t('Make it In-depth · {n} games', { n: me.games?.deep ?? 200 })}</button>}
        {tier !== 'master' && <button className="btn" disabled={busy} onClick={() => offer('master')}><Crown size={15} /> {t('Make it Master · up to {n} games', { n: (me.games?.master ?? 2000).toLocaleString() })}</button>}
        {tier !== 'fast' && <button className="btn btn-quiet" disabled={busy} onClick={actions.switchToFast}><Zap size={15} /> {t('Switch to Fast · free')}</button>}
      </div>
    </section>
  );
}

function UpdatePanel({ bot, access, notify, onChange, onSubscribe }) {
  const [file, setFile] = useState({ pgn: '', player: '' });
  const [versions, setVersions] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/bots/${enc(bot.id)}/versions`).then(setVersions).catch(() => {}); }, [bot.id, bot.latest?.id]);
  const allowed = access.isAdmin || !access.locked;
  const run = async (path, payload) => {
    setBusy(true);
    try { await api(`/api/bots/${enc(bot.id)}/${path}`, { method: 'POST', body: payload }); notify(t('The new version is being built. The current one stays active until it is ready.')); onChange(); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="panel bot-panel">
      <header className="panel-head"><div><h3><RefreshCw size={16} /> {t('Update the bot')}</h3><p className="muted small">{t('Builds a new version from fresh games. Games played against the bot are never used. The current version stays active until the new one passes its test.')}</p></div></header>
      {!allowed ? <p className="muted small"><Lock size={13} /> {t('Unlock the bot to update it.')} <button className="btn btn-sm" onClick={() => onSubscribe(access.lockReason === 'premium' ? 'premium' : 'pro')}>{t('Subscribe')}</button></p> : (
        <div className="bot-update">
          {bot.platform !== 'pgn' && <button className="btn" disabled={busy || building(bot)} onClick={() => run('refresh')}><RefreshCw size={15} /> {t('Fetch the latest games from {site}', { site: PLATFORMS[bot.platform]?.name })}</button>}
          <div className="bot-update-file"><PgnPicker value={file} onChange={setFile} notify={notify} /><button className="btn" disabled={busy || !file.pgn || !file.player || building(bot)} onClick={() => run('upload', file)}>{t('Build from this file')}</button></div>
        </div>
      )}
      {versions.length > 0 && (
        <div className="table-wrap"><table className="table bot-versions">
          <thead><tr><th>{t('Version')}</th><th>{t('Kind')}</th><th>{t('Games')}</th><th>{t('Status')}</th></tr></thead>
          <tbody>{versions.map(v => (
            <tr key={v.id}><td>v{v.version}{v.active && <span className="badge badge-published">{t('Active')}</span>}</td><td>{v.tier ? <TierBadge tier={v.tier} /> : '—'}</td><td>{v.gameCount || '—'}</td>
              <td>{t(v.status === 'ready' ? 'Ready' : v.status === 'failed' ? 'Failed' : v.status === 'archived' ? 'Archived' : 'Building')}{v.error && <small className="muted bot-version-error" dir="auto">{t(v.status === 'failed' && /Stockfish/.test(v.error) ? 'This version did not learn the player well enough, so the current one stays active.' : v.error)}</small>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

/** A ready bot: who it imitates, access, and its tabs. */
function BotHome({ bot, me, user, notify, reload, onSubscribe, onBack, actions }) {
  const [confirm, confirmDialog] = useConfirm();
  const [tab, setTab] = useState('play');
  const [reviewId, setReviewId] = useState(null); // a game to open straight away in the Games tab
  const [editing, setEditing] = useState(false);
  const manage = bot.access.isOwner || bot.access.isAdmin;
  const tier = tierOf(bot);
  const del = async () => {
    if (!(await confirm({ title: t('Delete {name}?', { name: bot.name }), message: t('All its analysis and the games played against it are removed.'), action: t('Delete'), danger: true }))) return;
    try { await api(`/api/bots/${enc(bot.id)}`, { method: 'DELETE' }); notify(t('Bot deleted.')); onBack?.(); reload(); } catch (e) { notify(e.message); }
  };
  const leave = async () => { try { await api(`/api/bots/${enc(bot.id)}/leave`, { method: 'POST' }); reload(); onBack?.(); } catch (e) { notify(e.message); } };
  const saveAvatar = async avatar => {
    try { await api(`/api/bots/${enc(bot.id)}/avatar`, { method: 'PUT', body: { avatar } }); setEditing(false); notify(t('Avatar saved.')); reload(); } catch (e) { notify(e.message); }
  };
  const a = bot.active;
  const lock = bot.access.locked ? <LockPanel bot={bot} me={me} onSubscribe={onSubscribe} actions={actions} /> : null;
  return (
    <div className={`bot-home ${tab === 'play' || tab === 'games' ? 'is-play' : ''}`}>
      {confirmDialog}
      <section className="bot-head">
        <button className="bot-head-avatar" disabled={!manage} onClick={() => setEditing(true)} aria-label={manage ? t('Edit the bot’s face') : bot.name}>
          <Avatar avatar={bot.avatar} seed={bot.id} size={56} />{manage && <span><PenLine size={12} /></span>}
        </button>
        <div className="bot-head-text">
          <h2>{bot.name} <TierBadge tier={tier} /></h2>
          <p className="muted">{t('Plays like')} <span dir="ltr">{bot.username}</span> · <PlatformName platform={bot.platform} />{a ? ` · ${t('{n} games studied', { n: a.gameCount })}` : ''}{!bot.access.isOwner && bot.ownerName ? ` · ${t('shared by {name}', { name: bot.ownerName })}` : ''}</p>
        </div>
        <AccessLine access={bot.access} />
        {(bot.access.isOwner || bot.access.isAdmin) && !bot.access.locked && <ShareButton bot={bot} notify={notify} onChange={reload} />}
      </section>
      {building(bot) && bot.active && <p className="callout bot-rebuilding"><RefreshCw size={15} /> {t('A new version is being built ({pct}%). You can keep playing this one.', { pct: bot.latest.progress })}</p>}
      {bot.access.isOwner && !bot.access.locked && tier === 'fast' && !building(bot) && (
        bot.restorable
          ? <div className="bot-upsell"><RotateCcw size={16} aria-hidden="true" /><span>{t('Your {kind} version is kept.', { kind: t(botTierName(bot.restorable.tier)) })}</span><button className="btn btn-sm btn-primary" onClick={() => (tierAtLeast(me.subscription, BOT_TIERS[bot.restorable.tier].needs) ? actions.restore() : onSubscribe(BOT_TIERS[bot.restorable.tier].needs))}>{t('Restore {kind}', { kind: t(botTierName(bot.restorable.tier)) })}</button></div>
          : <div className="bot-upsell"><Sparkles size={16} aria-hidden="true" /><span>{t('Want it to play more like {name}? Upgrade to In-depth: {n} games, {time}.', { name: bot.username, n: me.games?.deep ?? 200, time: durationLabel(deviceMinutes('deep'), t) })}</span><button className="btn btn-sm" onClick={() => (tierAtLeast(me.subscription, 'pro') || me.user?.role === 'admin' ? actions.upgrade('deep') : onSubscribe('pro'))}>{t('Upgrade')}</button></div>
      )}
      {tab !== 'play' && lock}
      <div className="bot-tabs" role="tablist">
        {[['play', t('Play')], ['profile', t('Overview')], ['games', t('Games')], ['leaders', t('Leaderboard')], ...(manage ? [['settings', t('Settings')]] : [])].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'is-on' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === 'play' && <BotGame bot={bot} me={me} user={user} notify={notify} onSubscribe={onSubscribe} lockPanel={lock && <LockPanel bot={bot} me={me} onSubscribe={onSubscribe} actions={actions} compact />} onFinished={reload} onReview={id => { setReviewId(id); setTab('games'); }} />}
      {tab === 'profile' && <BotProfile botId={bot.id} username={bot.username} />}
      {tab === 'leaders' && <Leaderboard bot={bot} onPlay={() => setTab('play')} />}
      {tab === 'games' && <BotGames bot={bot} user={user} notify={notify} initialOpenId={reviewId} onContinue={() => setTab('play')} />}
      {tab === 'settings' && manage && (
        <div className="bot-settings">
          <section className="panel bot-panel"><header className="panel-head"><div><h3><PenLine size={16} /> {t('The bot’s face')}</h3><p className="muted small">{t('Give the bot its own avatar. Everyone who plays it sees this face.')}</p></div><button className="btn" onClick={() => setEditing(true)}>{t('Edit avatar')}</button></header></section>
          {bot.platform !== 'pgn' && <KindPanel bot={bot} me={me} actions={actions} onSubscribe={onSubscribe} />}
          <ShareBox bot={bot} notify={notify} onChange={reload} />
          <UpdatePanel bot={bot} access={bot.access} notify={notify} onChange={reload} onSubscribe={onSubscribe} />
          <section className="panel bot-panel bot-danger"><header className="panel-head"><div><h3>{t('Delete the bot')}</h3><p className="muted small">{t('Removes the bot, its versions, its analysis and the games played against it.')}</p></div><button className="btn" onClick={del}><Trash2 size={15} /> {t('Delete')}</button></header></section>
        </div>
      )}
      {!bot.access.isOwner && !bot.access.isAdmin && <button className="btn btn-quiet btn-sm bot-leave" onClick={leave}>{t('Remove from my bots')}</button>}
      {editing && <AvatarEditor value={bot.avatar} seed={bot.id} title={t('The bot’s face')} onClose={() => setEditing(false)} onSave={saveAvatar} />}
    </div>
  );
}

function SharedLanding({ token, user, go, notify, onJoined }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/bots/shared/${enc(token)}`).then(setInfo).catch(e => setError(e.message)); }, [token]);
  if (error) return <EmptyState title={t('This share link is no longer valid.')}>{t('Ask the person who shared it for a new link.')}</EmptyState>;
  if (!info) return null;
  const join = async () => {
    if (!user) { go('signin'); return; }
    try { const { id } = await api(`/api/bots/shared/${enc(token)}/join`, { method: 'POST' }); onJoined(id); } catch (e) { notify(e.message); }
  };
  return (
    <section className="panel bot-landing">
      <Avatar avatar={info.avatar} seed={info.id} size={72} />
      <h2>{t('{name} shared a bot with you', { name: info.ownerName || t('Someone') })}</h2>
      <p className="muted"><b>{info.name}</b> · {t('plays like')} <span dir="ltr">{info.username}</span> · <PlatformName platform={info.platform} /></p>
      <button className="btn btn-primary btn-lg" onClick={join}>{user ? t('Add to my bots') : t('Sign in to play')}</button>
    </section>
  );
}

/** The account's bots as cards, the bots shared with it, and a tile to make another one. */
function BotShelf({ me, openId, onOpen, onNew, onSubscribe }) {
  const canAdd = me.bots.length < me.limit;
  const status = bot => (building(bot) ? t('Building {pct}%', { pct: bot.latest.progress }) : bot.access.locked ? t('Locked') : bot.active ? (bot.lastPlayedAt ? t('Played {date}', { date: dateLabel(bot.lastPlayedAt) }) : t('Ready')) : t('Not built'));
  const card = (bot, shared = false) => (
    <button key={bot.id} type="button" className={`bot-shelf-card ${openId === bot.id ? 'is-on' : ''} ${bot.access.locked ? 'is-locked' : ''}`} onClick={() => onOpen(bot.id)} aria-current={openId === bot.id ? 'true' : undefined}>
      <Avatar avatar={bot.avatar} seed={bot.id} size={36} />
      <span className="bot-shelf-text">
        <b>{bot.name}</b>
        <small><PlatformName platform={bot.platform} size="0.95em" /> · {shared ? <><Users size={11} aria-hidden="true" /> {t('shared')}</> : <TierBadge tier={tierOf(bot)} />}</small>
        <small className="bot-shelf-status">{bot.access.locked && <Lock size={11} aria-hidden="true" />}{status(bot)}{bot.freePick && !shared && !me.subscription && me.bots.length > 1 ? ` · ${t('free bot')}` : ''}</small>
      </span>
    </button>
  );
  // at the limit: no subscription → Pro; Pro with fewer bots than Premium allows → Premium
  const upgrade = canAdd ? null : !me.subscription ? 'pro' : !tierAtLeast(me.subscription, 'premium') && me.bots.length < (me.settings?.limits?.maxBots ?? 0) ? 'premium' : null;
  return (
    <nav className="bot-shelf" aria-label={t('Your bots')}>
      {me.bots.map(b => card(b))}
      {me.shared.map(b => card(b, true))}
      <button type="button" className={`bot-shelf-card is-new ${openId === 'new' ? 'is-on' : ''}`} onClick={() => (canAdd ? onNew() : upgrade ? onSubscribe(upgrade) : null)} disabled={!canAdd && !upgrade}>
        <span className="bot-shelf-plus">{canAdd ? <Plus size={18} /> : <Lock size={16} />}</span>
        <span className="bot-shelf-text"><b>{t('New bot')}</b>
          <small>{canAdd ? t('{n} of {max} used', { n: me.bots.length, max: me.limit }) : upgrade === 'premium' ? t('More bots with Premium') : me.subscription ? t('{max} bots is the most', { max: me.limit }) : t('More bots with a subscription')}</small>
        </span>
      </button>
    </nav>
  );
}

export default function BotPage({ user, go, notify, shareToken, clearShareToken, copy }) {
  const [confirm, confirmDialog] = useConfirm();
  const [me, setMe] = useState(null);
  const [openId, setOpenId] = useState(null); // a bot id, 'new' for the form, or null for the default
  const [subscribe, setSubscribe] = useState(null); // the tier to open the dialog on
  const timer = useRef(null);
  const samples = useRef({}); // version id -> [{ at, progress }] for the time estimate
  const wasBuilding = useRef(new Set());
  const load = () => api('/api/bots/me').then(next => {
    for (const bot of [...next.bots, ...(next.shared || [])]) {
      if (building(bot)) {
        const list = (samples.current[bot.latest.id] ||= []);
        if (!list.length || list.at(-1).progress !== bot.latest.progress) list.push({ at: Date.now(), progress: bot.latest.progress });
        wasBuilding.current.add(bot.id);
      } else if (wasBuilding.current.has(bot.id)) {
        wasBuilding.current.delete(bot.id);
        if (bot.active && bot.latest?.status !== 'failed') {
          const message = t('{name} is ready to play.', { name: bot.name });
          notify(message);
          playCompleteSound();
          if (notificationPermission() === 'granted' && document.hidden) showNotice(message, { body: t('Open it and play your first game.'), tag: `bot-ready-${bot.id}`, url: '/bots' });
        }
      }
    }
    setMe({ ...next, user });
  }).catch(e => notify(e.message));
  const [guestSettings, setGuestSettings] = useState(null);
  useEffect(() => { if (user) load(); else api('/api/bot-settings').then(setGuestSettings).catch(() => {}); }, [user?.id]);
  useEffect(() => {
    clearTimeout(timer.current);
    if (me && (me.bots.some(building) || me.shared.some(building))) timer.current = setTimeout(load, 3000);
    return () => clearTimeout(timer.current);
  }, [me]);

  // The owner's device builds the bots: each starts as soon as its games are fetched (once per page
  // visit; a failure waits for "Try again"); several wait their turn. Versions from before on-device
  // builds fetch their games first.
  const tried = useRef(new Set());
  const startDeviceBuild = (bot, again = false) => {
    const v = bot?.latest;
    if (!v) return;
    if (v.status === 'queued') { if (!tried.current.has(`fetch:${v.id}`)) { tried.current.add(`fetch:${v.id}`); api(`/api/bot-versions/${enc(v.id)}/fetch`, { method: 'POST' }).then(load).catch(() => {}); } return; }
    if (!needsDevice(bot) || buildingElsewhere(v.id) || (tried.current.has(v.id) && !again)) return;
    // a build that stopped mid-way (closed tab, out of memory) waits for "Continue" instead of crashing again
    if (!again && interruptedBuild(v.id)) return;
    tried.current.add(v.id);
    buildOnThisDevice(v.id).then(load).catch(() => load());
  };
  useEffect(() => { for (const bot of me?.bots || []) startDeviceBuild(bot); }, [me]);

  const head = <header className="page-head bot-page-head"><div><h1>{t('Chess bots')}</h1><p className="lede">{t('Play against a bot that learned one real player: their openings, habits, traps and mistakes.')}</p></div></header>;
  if (shareToken) return <div className="page bot-page">{head}<SharedLanding token={shareToken} user={user} go={go} notify={notify} onJoined={id => { clearShareToken(); setOpenId(id); load(); }} /></div>;
  if (!user) return <div className="page bot-page is-landing"><BotLanding settings={guestSettings} user={null} go={go} copy={copy} /></div>;
  if (!me) return <div className="page bot-page">{head}</div>;

  const all = [...me.bots, ...me.shared];
  const opened = openId === 'new' ? null : all.find(b => b.id === openId) || (openId ? null : me.bots[0] || null);
  const isOwn = bot => me.bots.some(b => b.id === bot?.id);
  const run = async (bot, path, message, body) => {
    try { await api(`/api/bots/${enc(bot.id)}/${path}`, { method: 'POST', body }); if (message) notify(message); load(); }
    catch (e) { if (e.data?.upgrade) setSubscribe(e.data.upgrade); notify(e.message); }
  };
  const actionsFor = bot => ({
    upgrade: kind => run(bot, 'upgrade', t('Building the {kind} version. You can keep playing meanwhile.', { kind: t(botTierName(kind)) }), { tier: kind }),
    restore: () => run(bot, 'restore', t('{kind} version restored.', { kind: t(botTierName(bot.restorable?.tier)) })),
    makeFree: () => run(bot, 'free-pick', t('{name} is now your free bot.', { name: bot.name })),
    switchToFast: async () => {
      if (!(await confirm({ title: t('Switch {name} to Fast?', { name: bot.name }), message: t('A free Fast bot is built from the latest {n} games. Your {kind} version is kept and you can restore it when you renew.', { n: me.games?.fast ?? 50, kind: t(botTierName(tierOf(bot))) }), action: t('Switch to Fast') }))) return;
      run(bot, 'fast', t('Building the Fast version.'));
    },
  });
  const del = async bot => { if (!(await confirm({ title: t('Cancel building and delete this bot?'), action: t('Delete'), cancel: t('Keep building'), danger: true }))) return; try { await api(`/api/bots/${enc(bot.id)}`, { method: 'DELETE' }); setOpenId(null); load(); } catch (e) { notify(e.message); } };
  const waitingFor = bot => {
    if (!queuedBuilds().includes(bot.latest?.id)) return '';
    return me.bots.find(b => b.latest?.id !== bot.latest?.id && needsDevice(b) && !queuedBuilds().includes(b.latest?.id))?.name || '';
  };
  const form = me.settings.enabled || user?.role === 'admin'
    ? <CreateBot me={me} notify={notify} onSubscribe={tier => setSubscribe(tier)} onCancel={me.bots.length ? () => setOpenId(null) : null} onCreated={bot => { setOpenId(bot.id); load(); }} />
    : <EmptyState title={t('Personal bots are not available right now.')} />;

  let body;
  if (opened && opened.active) body = <BotHome key={opened.id} bot={opened} me={me} user={user} notify={notify} reload={load} onSubscribe={tier => setSubscribe(tier || 'pro')} onBack={() => setOpenId(null)} actions={actionsFor(opened)} />;
  else if (opened && building(opened)) body = <BuildProgress bot={opened} notify={notify} isOwner={isOwn(opened)} waitingFor={waitingFor(opened)} onRetry={() => startDeviceBuild(opened, true)} onDelete={isOwn(opened) ? () => del(opened) : null} samples={samples.current[opened.latest?.id] || []} />;
  else if (opened && isOwn(opened)) body = (
    <section className="panel bot-failed">
      <h2>{t('The bot could not be built')}</h2>
      <p dir="auto">{t(opened.latest?.error || 'Something went wrong while analysing the games.')}</p>
      <p className="muted small">{t('Delete it and try again, for example with another username or a PGN file.')}</p>
      <button className="btn" onClick={() => del(opened)}><Trash2 size={15} /> {t('Delete and start over')}</button>
    </section>
  );
  else if (openId === 'new' && me.bots.length) body = form;
  else body = <BotLanding settings={me.settings} user={user} go={go} copy={copy} form={form} />;
  const landing = !opened && !(openId === 'new' && me.bots.length);
  const hasBots = all.length > 0;

  return (
    <div className={`page bot-page ${opened?.active ? 'is-playing' : ''} ${landing ? 'is-landing' : ''}`}>
      {confirmDialog}
      {!opened?.active && !landing && head}
      <div className="bot-topbar">
        {hasBots && <BotShelf me={me} openId={opened?.id || openId} onOpen={setOpenId} onNew={() => setOpenId('new')} onSubscribe={tier => setSubscribe(tier)} />}
        <span className="bot-topbar-end">
          <button className="pricing-pill is-button" onClick={() => go('pricing')}><Crown size={14} aria-hidden="true" />{t('Pricing')}</button>
          <SubscribeButton me={me} user={user} onSubscribe={() => setSubscribe(me.subscription?.tier || 'pro')} />
        </span>
      </div>
      {body}
      {subscribe && <SubscribeDialog settings={me.settings} initialTier={subscribe} notify={notify} onClose={() => setSubscribe(null)} onSent={data => { setSubscribe(null); notify(data?.activated ? t('Your subscription is active. Enjoy the bots.') : t('Thanks. We will unlock it as soon as the payment is confirmed.')); load(); }} />}
    </div>
  );
}
