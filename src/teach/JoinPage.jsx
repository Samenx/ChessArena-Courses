import React, { useEffect, useState } from 'react';
import { Check, EyeOff } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { EmptyState } from '../ui/common.jsx';
import { t } from '../i18n.js';
import { forgetJoin, rememberJoin } from './pendingJoin.js';

/** /join/<code>: what the class is and what its coach will see, before the student joins. */
export default function JoinPage({ code, user, go, signIn, onJoined }) {
  const [room, setRoom] = useState(null);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    setRoom(null); setProblem('');
    api(`/api/join/${enc(code)}`).then(data => on && setRoom(data), e => { if (on) { forgetJoin(); setProblem(e.message); } });
    return () => { on = false; };
  }, [code, user?.id]);
  const join = async () => {
    setBusy(true); setError('');
    try { await api(`/api/join/${enc(code)}`, { method: 'POST', body: {} }); forgetJoin(); await onJoined(room); } catch (e) { setError(e.message); setBusy(false); }
  };
  const leaveFor = mode => { rememberJoin(code); signIn(mode); };
  if (problem) return <div className="page"><EmptyState page title={t('This class could not be opened')} action={<button className="btn" onClick={() => go('home')}>{t('Go to the home page')}</button>}>{problem}</EmptyState></div>;
  if (!room) return <div className="page"><div className="loading"><span className="spinner" /></div></div>;
  return (
    <div className="page join-page">
      <section className="panel join-card">
        <header>
          <p>{t('{teacher} invites you to a class', { teacher: room.teacher })}</p>
          <h1><bdi>{room.name}</bdi></h1>
        </header>
        <ul className="join-facts">
          <li><Check size={18} aria-hidden="true" /><span>{t('You get the lessons and the homework in your library.')}</span></li>
          <li><Check size={18} aria-hidden="true" /><span>{t('Your coach sees your name, your progress in the books of this class, and the exercises you got wrong in them.')}</span></li>
          <li><EyeOff size={18} aria-hidden="true" /><span>{t('Your coach does not see your email, your other books or your games.')}</span></li>
        </ul>
        {room.own ? <p className="callout">{t('This is your own class. Send this link to your students.')}</p>
          : room.member ? <><p className="callout callout-good"><Check size={16} aria-hidden="true" /> {t('You are in this class.')}</p><button className="btn btn-primary btn-lg" onClick={() => { forgetJoin(); go('library'); }}>{t('Open my library')}</button></>
            : user ? <><button className="btn btn-primary btn-lg" disabled={busy} onClick={join}>{t('Join the class')}</button><p className="muted small">{t('You can leave the class at any time from your library.')}</p></>
              : <><button className="btn btn-primary btn-lg" onClick={() => leaveFor('signup')}>{t('Create a free account to join')}</button><button className="btn" onClick={() => leaveFor('signin')}>{t('I have an account')}</button></>}
        {error && <p className="field-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
