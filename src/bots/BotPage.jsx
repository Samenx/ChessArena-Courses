import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, Copy, Cpu, Crown, FileUp, Link2, Lock, PenLine, RefreshCw, Share2, Trash2, Users } from 'lucide-react';
import { minutesLeft } from './eta.js';
import { playCompleteSound } from '../ui/sound.js';
import { api, enc } from '../app/api.js';
import { EmptyState, Progress } from '../ui/common.jsx';
import { formatMoney } from '../commerce/money.js';
import { t, tn } from '../i18n.js';
import BotGame from './BotGame.jsx';
import BotProfile from './BotProfile.jsx';
import BotGames from './GameReview.jsx';
import { dateLabel } from './format.js';
import BotLanding from './BotLanding.jsx';
import SubscribeDialog, { SubscribeButton } from './SubscribeDialog.jsx';
import Avatar from '../ui/Avatar.jsx';
import AvatarEditor from '../ui/AvatarEditor.jsx';
import useConfirm from '../ui/useConfirm.jsx';
import { buildOnThisDevice, buildingElsewhere, onBuild } from './builder.js';
import { engineCount } from '../engine/pool.js';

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
const PLATFORM = { lichess: 'Lichess', chesscom: 'Chess.com', pgn: 'PGN' };
const building = bot => ['queued', 'fetching', 'waiting', 'analysing'].includes(bot?.latest?.status);
const needsDevice = bot => ['waiting', 'analysing'].includes(bot?.latest?.status);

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

function CreateBot({ me, notify, onCreated }) {
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState('lichess');
  const [username, setUsername] = useState('');
  const [file, setFile] = useState({ pgn: '', player: '' });
  const [busy, setBusy] = useState(false);
  const price = formatMoney(me.settings.price, me.settings.currency);
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      const bot = await api('/api/bots', { method: 'POST', body: { name: name.trim() || username.trim() || file.player, platform, username: username.trim(), pgn: file.pgn, player: file.player } });
      onCreated(bot);
    } catch (error) { notify(error.message); } finally { setBusy(false); }
  };
  const ready = platform === 'pgn' ? file.pgn && file.player : username.trim().length >= 2;
  return (
    <form className="panel bot-create" onSubmit={submit}>
      <header className="bot-create-head">
        <h2>{t('Build your bot')}</h2>
        <p className="muted">{t('One bot per account. Your first game with it is free; after that {price} for {days} days of unlimited games.', { price, days: me.settings.days })}</p>
      </header>
      <div className="bot-create-form">
        <div className="field"><span className="field-label">{t('Where are the games?')}</span>
          <div className="segmented" role="group">
            {Object.entries(PLATFORM).map(([key, label]) => <button type="button" key={key} className={platform === key ? 'is-on' : ''} onClick={() => setPlatform(key)}>{key === 'pgn' ? t('PGN file') : label}</button>)}
          </div>
        </div>
        <div className="bot-create-row">
          {platform === 'pgn'
            ? <PgnPicker value={file} onChange={setFile} notify={notify} />
            : <label className="field"><span className="field-label">{t('{site} username', { site: PLATFORM[platform] })}</span><input className="input input-lg" dir="ltr" value={username} onChange={e => setUsername(e.target.value)} placeholder={t('e.g. your own username')} autoComplete="off" spellCheck={false} /></label>}
          <label className="field"><span className="field-label">{t('Bot name')} <i>{t('optional')}</i></span><input className="input input-lg" value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder={username || file.player || t('e.g. Sara’s bot')} /></label>
        </div>
        <div className="bot-create-submit">
          <button className="btn btn-primary btn-lg" disabled={!ready || busy}>{busy ? t('Starting…') : t('Build my bot')}</button>
          <p className="field-hint">{t('At least {n} standard games are needed. Your own device builds the bot: usually 5 to 15 minutes on a computer, longer on a phone. Keep the page open while it builds.', { n: me.minGames })}</p>
          <p className="field-hint bot-disclaimer">{t('Bots imitate the style in public games. They are not the real player, and we are not affiliated with the player, Lichess or Chess.com. A player who wants their bot removed can ask us through Help and support.')} <a href="/terms" target="_blank" rel="noopener">{t('Terms of Service')}</a></p>
        </div>
      </div>
    </form>
  );
}

const canNotify = () => typeof window !== 'undefined' && 'Notification' in window;

/** The build running on this page (src/bots/builder.js), as React state. */
function useLocalBuild() {
  const [state, setState] = useState(null);
  useEffect(() => onBuild(next => setState(next ? { ...next } : null)), []);
  return state;
}

function BuildProgress({ bot, onDelete, onRetry, isOwner, samples = [] }) {
  const v = bot.latest;
  const local = useLocalBuild();
  const here = local?.versionId === v.id ? local : null;
  const stage = here ? here.stage : v.stage;
  const progress = here ? here.progress : v.progress;
  const current = STAGES.findIndex(([key]) => key === stage);
  const eta = here ? minutesLeft(here.samples || []) : v.status === 'queued' ? null : minutesLeft(samples);
  const [permission, setPermission] = useState(() => (canNotify() ? Notification.permission : 'unsupported'));
  let note;
  if (here?.error) note = <p className="callout callout-bad" role="alert" dir="auto">{here.error} {isOwner && <button className="btn btn-sm" onClick={onRetry}>{t('Try again')}</button>}</p>;
  else if (here) note = <p className="callout bot-device-note"><Cpu size={15} aria-hidden="true" /> {t('Your device is building this bot with {n} engines. Keep this page open; you can use other tabs and apps.', { n: engineCount() })}</p>;
  else if (['queued', 'fetching'].includes(v.status)) note = <p className="muted small">{t('Fetching the games…')}</p>;
  else if (isOwner && buildingElsewhere(v.id)) note = <p className="muted small">{t('This bot is being built in another tab of this browser.')}</p>;
  else if (isOwner) note = <p className="muted small">{t('The bot is built on your device. Open this page to continue.')} <button className="btn btn-sm" onClick={onRetry}>{t('Continue building')}</button></p>;
  else note = <p className="muted small">{t('The owner’s device is building this bot.')}</p>;
  return (
    <section className="panel bot-build" aria-live="polite">
      <div className="bot-build-head">
        <div><h2>{t('Building {name}', { name: bot.name })}</h2><p className="muted">{PLATFORM[bot.platform]} · <span dir="ltr">{bot.username}</span></p></div>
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
      {eta && !here?.error ? <p className="muted small">{tn(eta, 'About {n} minute left.', 'About {n} minutes left.')}</p> : null}
      {permission === 'default' && (
        <button className="btn btn-sm" onClick={() => Notification.requestPermission().then(setPermission).catch(() => {})}><Bell size={14} /> {t('Notify me when it is ready')}</button>
      )}
      {permission === 'granted' && <p className="muted small"><Bell size={13} /> {t('We will notify you when it is ready, if this tab is still open.')}</p>}
      {onDelete && <button className="btn btn-quiet btn-sm" onClick={onDelete}><Trash2 size={14} /> {t('Cancel and delete')}</button>}
    </section>
  );
}

function AccessLine({ access, me, onSubscribe }) {
  if (access.isAdmin) return <p className="bot-access is-ok"><Check size={15} /> {t('Admin: unlimited games')}</p>;
  if (access.subscription) return <p className="bot-access is-ok"><Check size={15} /> {t('Subscribed until {date}', { date: dateLabel(access.subscription.endsAt) })}</p>;
  if (access.freeAvailable) return <p className="bot-access is-ok">{t('Your first game with this bot is free.')}</p>;
  if (me.pending) return <p className="bot-access">{/^CA-/.test(me.pending.reference || '') ? t('Order {ref} is waiting for payment. We will unlock the bot as soon as it is confirmed.', { ref: me.pending.reference }) : t('Payment sent. We will unlock the bot as soon as it is confirmed.')}</p>;
  return (
    <p className="bot-access is-locked"><Lock size={15} /> {t('Your free game is used.')} <button className="btn btn-primary btn-sm" onClick={onSubscribe}>{t('Subscribe · from {price}', { price: formatMoney(me.settings.price, me.settings.currency) })}</button></p>
  );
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
      <header className="panel-head"><div><h3><Share2 size={16} /> {t('Share')}</h3><p className="muted small">{t('Anyone with the link can add the bot after signing in. They get one free game; after that they need their own subscription.')}</p></div></header>
      {link ? (
        <>
          <div className="bot-share-link"><input className="input" dir="ltr" readOnly value={link} onFocus={e => e.target.select()} /><button className="btn" onClick={copy}><Copy size={15} /> {t('Copy')}</button></div>
          <div className="inline-form"><button className="btn btn-quiet btn-sm" onClick={share}><RefreshCw size={14} /> {t('New link')}</button><button className="btn btn-quiet btn-sm" onClick={stop}>{t('Stop sharing')}</button></div>
        </>
      ) : <button className="btn" onClick={share}><Link2 size={15} /> {t('Create a share link')}</button>}
    </section>
  );
}

function UpdatePanel({ bot, access, notify, onChange, onSubscribe }) {
  const [file, setFile] = useState({ pgn: '', player: '' });
  const [versions, setVersions] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/bots/${enc(bot.id)}/versions`).then(setVersions).catch(() => {}); }, [bot.id, bot.latest?.id]);
  const allowed = access.isAdmin || access.subscription;
  const run = async (path, payload) => {
    setBusy(true);
    try { await api(`/api/bots/${enc(bot.id)}/${path}`, { method: 'POST', body: payload }); notify(t('The new version is being built. The current one stays active until it is ready.')); onChange(); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="panel bot-panel">
      <header className="panel-head"><div><h3><RefreshCw size={16} /> {t('Update the bot')}</h3><p className="muted small">{t('Builds a new version from fresh games. Games played against the bot are never used. The current version stays active until the new one passes its test.')}</p></div></header>
      {!allowed ? <p className="muted small"><Lock size={13} /> {t('Updating needs an active subscription.')} <button className="btn btn-sm" onClick={onSubscribe}>{t('Subscribe')}</button></p> : (
        <div className="bot-update">
          {bot.platform !== 'pgn' && <button className="btn" disabled={busy || building(bot)} onClick={() => run('refresh')}><RefreshCw size={15} /> {t('Fetch the latest games from {site}', { site: PLATFORM[bot.platform] })}</button>}
          <div className="bot-update-file"><PgnPicker value={file} onChange={setFile} notify={notify} /><button className="btn" disabled={busy || !file.pgn || !file.player || building(bot)} onClick={() => run('upload', file)}>{t('Build from this file')}</button></div>
        </div>
      )}
      {versions.length > 0 && (
        <div className="table-wrap"><table className="table bot-versions">
          <thead><tr><th>{t('Version')}</th><th>{t('Source')}</th><th>{t('Games')}</th><th>{t('Status')}</th></tr></thead>
          <tbody>{versions.map(v => (
            <tr key={v.id}><td>v{v.version}{v.active && <span className="badge badge-published">{t('Active')}</span>}</td><td>{t(v.source === 'import' ? 'First build' : v.source === 'refresh' ? 'Refresh' : 'PGN upload')}</td><td>{v.gameCount || '—'}</td>
              <td>{t(v.status === 'ready' ? 'Ready' : v.status === 'failed' ? 'Failed' : v.status === 'archived' ? 'Archived' : 'Building')}{v.error && <small className="muted bot-version-error" dir="auto">{t(v.status === 'failed' && /Stockfish/.test(v.error) ? 'This version did not learn the player well enough, so the current one stays active.' : v.error)}</small>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}


/** A ready bot: who it imitates, access, and its tabs. */
function BotHome({ bot, me, user, notify, reload, onSubscribe, onBack }) {
  const [confirm, confirmDialog] = useConfirm();
  const [tab, setTab] = useState('play');
  const [reviewId, setReviewId] = useState(null); // a game to open straight away in the Games tab
  const [editing, setEditing] = useState(false);
  const manage = bot.access.isOwner || bot.access.isAdmin;
  const del = async () => {
    if (!(await confirm({ title: t('Delete {name}?', { name: bot.name }), message: t('All its analysis is removed. Your free game is not given back.'), action: t('Delete'), danger: true }))) return;
    try { await api(`/api/bots/${enc(bot.id)}`, { method: 'DELETE' }); notify(t('Bot deleted.')); reload(); } catch (e) { notify(e.message); }
  };
  const leave = async () => { try { await api(`/api/bots/${enc(bot.id)}/leave`, { method: 'POST' }); reload(); onBack?.(); } catch (e) { notify(e.message); } };
  const saveAvatar = async avatar => {
    try { await api(`/api/bots/${enc(bot.id)}/avatar`, { method: 'PUT', body: { avatar } }); setEditing(false); notify(t('Avatar saved.')); reload(); } catch (e) { notify(e.message); }
  };
  const a = bot.active;
  return (
    <div className={`bot-home ${tab === 'play' || tab === 'games' ? 'is-play' : ''}`}>
      {confirmDialog}
      <section className="bot-head">
        <button className="bot-head-avatar" disabled={!manage} onClick={() => setEditing(true)} aria-label={manage ? t('Edit the bot’s face') : bot.name}>
          <Avatar avatar={bot.avatar} seed={bot.id} size={56} />{manage && <span><PenLine size={12} /></span>}
        </button>
        <div className="bot-head-text">
          <h2>{bot.name}</h2>
          <p className="muted">{t('Plays like')} <span dir="ltr">{bot.username}</span> · {PLATFORM[bot.platform]}{a ? ` · ${t('{n} games studied', { n: a.gameCount })}` : ''}{!bot.access.isOwner && bot.ownerName ? ` · ${t('shared by {name}', { name: bot.ownerName })}` : ''}</p>
        </div>
        <AccessLine access={bot.access} me={me} onSubscribe={onSubscribe} />
      </section>
      {building(bot) && bot.active && <p className="callout bot-rebuilding"><RefreshCw size={15} /> {t('A new version is being built ({pct}%). You can keep playing this one.', { pct: bot.latest.progress })}</p>}
      <div className="bot-tabs" role="tablist">
        {[['play', t('Play')], ['profile', t('Overview')], ['games', t('Games')], ...(manage ? [['settings', t('Settings')]] : [])].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'is-on' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === 'play' && <BotGame bot={bot} me={me} user={user} notify={notify} onSubscribe={onSubscribe} onFinished={reload} onReview={id => { setReviewId(id); setTab('games'); }} />}
      {tab === 'profile' && <BotProfile botId={bot.id} username={bot.username} />}
      {tab === 'games' && <BotGames bot={bot} user={user} notify={notify} initialOpenId={reviewId} onContinue={() => setTab('play')} />}
      {tab === 'settings' && manage && (
        <div className="bot-settings">
          <section className="panel bot-panel"><header className="panel-head"><div><h3><PenLine size={16} /> {t('The bot’s face')}</h3><p className="muted small">{t('Give the bot its own avatar. Everyone who plays it sees this face.')}</p></div><button className="btn" onClick={() => setEditing(true)}>{t('Edit avatar')}</button></header></section>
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
      <p className="muted"><b>{info.name}</b> · {t('plays like')} <span dir="ltr">{info.username}</span> · {PLATFORM[info.platform]}</p>
      <p>{t('Your first game with it is free.')}</p>
      <button className="btn btn-primary btn-lg" onClick={join}>{user ? t('Add to my bots') : t('Sign in to play')}</button>
    </section>
  );
}

export default function BotPage({ user, go, notify, shareToken, clearShareToken, copy }) {
  const [confirm, confirmDialog] = useConfirm();
  const [me, setMe] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [subscribe, setSubscribe] = useState(false);
  const timer = useRef(null);
  const samples = useRef({}); // version id -> [{ at, progress }] for the time estimate
  const wasBuilding = useRef(new Set());
  const load = () => api('/api/bots/me').then(next => {
    const bots = [next.bot, ...(next.shared || [])].filter(Boolean);
    for (const bot of bots) {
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
          if (canNotify() && Notification.permission === 'granted' && document.hidden) { try { new Notification(message); } catch { /* some browsers only allow service-worker notifications */ } }
        }
      }
    }
    setMe(next);
  }).catch(e => notify(e.message));
  const [guestSettings, setGuestSettings] = useState(null);
  useEffect(() => { if (user) load(); else api('/api/bot-settings').then(setGuestSettings).catch(() => {}); }, [user?.id]);
  useEffect(() => {
    clearTimeout(timer.current);
    if (me && (building(me.bot) || me.shared.some(building))) timer.current = setTimeout(load, 3000);
    return () => clearTimeout(timer.current);
  }, [me]);

  // The owner's device builds the bot: start as soon as the games are fetched (once per page visit;
  // a failure waits for "Try again"). Versions from before on-device builds fetch their games first.
  const tried = useRef(new Set());
  const startDeviceBuild = (bot, again = false) => {
    const v = bot?.latest;
    if (!v) return;
    if (v.status === 'queued') { if (!tried.current.has(`fetch:${v.id}`)) { tried.current.add(`fetch:${v.id}`); api(`/api/bot-versions/${enc(v.id)}/fetch`, { method: 'POST' }).then(load).catch(() => {}); } return; }
    if (!needsDevice(bot) || buildingElsewhere(v.id) || (tried.current.has(v.id) && !again)) return;
    tried.current.add(v.id);
    buildOnThisDevice(v.id).then(load).catch(() => load());
  };
  useEffect(() => { if (me?.bot) startDeviceBuild(me.bot); }, [me]);

  const head = <header className="page-head bot-page-head"><div><h1>{t('Chess bots')}</h1><p className="lede">{t('Play against a bot that learned one real player: their openings, habits, traps and mistakes.')}</p></div></header>;
  if (shareToken) return <div className="page bot-page">{head}<SharedLanding token={shareToken} user={user} go={go} notify={notify} onJoined={id => { clearShareToken(); setOpenId(id); load(); }} /></div>;
  if (!user) return <div className="page bot-page is-landing"><BotLanding settings={guestSettings} user={null} go={go} copy={copy} /></div>;
  if (!me) return <div className="page bot-page">{head}</div>;
  const own = me.bot;
  const opened = openId ? (own?.id === openId ? own : me.shared.find(b => b.id === openId)) : own;
  const del = async () => { if (!(await confirm({ title: t('Cancel building and delete this bot?'), action: t('Delete'), cancel: t('Keep building'), danger: true }))) return; try { await api(`/api/bots/${enc(own.id)}`, { method: 'DELETE' }); load(); } catch (e) { notify(e.message); } };

  let body;
  if (opened && opened.active) body = <BotHome key={opened.id} bot={opened} me={me} user={user} notify={notify} reload={load} onSubscribe={() => setSubscribe(true)} onBack={() => setOpenId(null)} />;
  else if (opened && building(opened)) body = <BuildProgress bot={opened} isOwner={opened === own} onRetry={() => startDeviceBuild(opened, true)} onDelete={opened === own ? del : null} samples={samples.current[opened.latest?.id] || []} />;
  else if (opened && opened === own) body = (
    <section className="panel bot-failed">
      <h2>{t('The bot could not be built')}</h2>
      <p dir="auto">{t(opened.latest?.error || 'Something went wrong while analysing the games.')}</p>
      <p className="muted small">{t('Delete it and try again, for example with another username or a PGN file.')}</p>
      <button className="btn" onClick={del}><Trash2 size={15} /> {t('Delete and start over')}</button>
    </section>
  );
  else body = <BotLanding settings={me.settings} user={user} go={go} copy={copy} form={me.settings.enabled || user?.role === 'admin' ? <CreateBot me={me} notify={notify} onCreated={() => load()} /> : <EmptyState title={t('Personal bots are not available right now.')} />} />;
  const landing = !opened || (!opened.active && !building(opened) && opened !== own);

  return (
    <div className={`page bot-page ${opened?.active ? 'is-playing' : ''} ${landing ? 'is-landing' : ''}`}>
      {confirmDialog}
      {!opened?.active && !landing && head}
      <div className="bot-topbar">
        {(me.shared.length > 0) && (
          <nav className="bot-switch" aria-label={t('Your bots')}>
            <button className={!openId || openId === own?.id ? 'is-on' : ''} onClick={() => setOpenId(own?.id || null)}>{own ? own.name : t('My bot')}</button>
            {me.shared.map(b => <button key={b.id} className={openId === b.id ? 'is-on' : ''} onClick={() => setOpenId(b.id)}><Users size={13} /> {b.name}</button>)}
          </nav>
        )}
        <span className="bot-topbar-end">
          <button className="pricing-pill is-button" onClick={() => go('pricing')}><Crown size={14} aria-hidden="true" />{t('Pricing')}</button>
          <SubscribeButton me={me} user={user} onSubscribe={() => setSubscribe(true)} />
        </span>
      </div>
      {body}
      {subscribe && <SubscribeDialog settings={me.settings} notify={notify} onClose={() => setSubscribe(false)} onSent={() => { setSubscribe(false); notify(t('Thanks. We will unlock your bots as soon as the payment is confirmed.')); load(); }} />}
    </div>
  );
}
