import React, { useEffect, useState } from 'react';
import { Loader2, MailCheck } from 'lucide-react';
import { api } from '../app/api.js';
import { BOOK_FEE } from '../commerce/instructor.js';
import { usePlay } from '../commerce/playBilling.js';
import Board from '../ui/Board.jsx';
import { Dialog } from '../ui/common.jsx';
import { t } from '../i18n.js';
import { Coach, Follow, Line, Send, Write } from './Posters.jsx';
import { answerTo, ASK, LINE, PIN, START } from './trial.js';
import { forgetTeach, pendingTeach, rememberTeach } from './pending.js';

/** The visitor plays the student; the notes of a coach answer each move. */
function Trial({ track }) {
  const [step, setStep] = useState(-1); // how far the winning line has played; -1: their move
  const [answer, setAnswer] = useState(null); // { note, n } after a wrong move
  const over = step === LINE.length - 1;
  useEffect(() => {
    if (step < 0 || over) return undefined;
    const id = setTimeout(() => setStep(step + 1), 1900);
    return () => clearTimeout(id);
  }, [step, over]);
  const play = (from, to) => {
    const result = answerTo(from, to);
    if (!result) return false;
    if (!answer) track('teach_play');
    if (result.right) { setStep(0); return true; }
    setAnswer(old => ({ note: result.note, n: (old?.n || 0) + 1 }));
    return false;
  };
  const now = LINE[step];
  return (
    <div className="tc-trial">
      <div className={`tc-note${step >= 0 ? ' is-right' : ''}`} role="status">
        <p key={`${step} ${answer?.n || 0}`}>{t(now?.note || answer?.note || ASK)}</p>
        {over && <p className="tc-note-end">{t('The coach wrote these words once. Every student who plays this hears them.')} <button type="button" className="link" onClick={() => { setStep(-1); setAnswer(null); }}>{t('Play it again')}</button></p>}
      </div>
      <Board fen={now?.fen || START} movable={step < 0 ? 'w' : false} onMove={play} lastMove={now ? [now.from, now.to] : null} arrows={step < 0 ? PIN : []} drawable={false} animation={260} label={t('A lesson to try')} />
    </div>
  );
}

/** The last step before teaching: a confirmed email address and the terms. */
function StartDialog({ user, language, onClose, onStarted, onUser, notify }) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [needsEmail, setNeedsEmail] = useState(false); // the server says so, and only when the site can send email
  // they open the link in another tab and come back
  useEffect(() => {
    if (!needsEmail) return undefined;
    const check = () => api('/api/auth/me').then(({ user: fresh }) => { if (fresh.emailVerified) { onUser(fresh); setNeedsEmail(false); setError(''); } }).catch(() => {});
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [needsEmail]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = async () => {
    setBusy(true); setError('');
    try { const { user: next } = await api('/api/instructor/start', { method: 'POST', body: { agree } }); await onStarted(next); }
    catch (e) { if (e.data?.needsEmail) setNeedsEmail(true); else setError(e.message); setBusy(false); }
  };
  const resend = async () => {
    setBusy(true); setError('');
    try { await api('/api/auth/verify/resend', { method: 'POST', body: { language } }); setSent(true); notify(t('We sent you a new link.')); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (needsEmail) {
    return (
      <Dialog title={t('Confirm your email first')} onClose={onClose} footer={<button className="btn" disabled={busy || sent} onClick={resend}>{sent ? t('Sent') : t('Send the link again')}</button>}>
        <p className="tc-mail"><MailCheck size={22} aria-hidden="true" /><span>{t('We sent a link to')} <b dir="ltr">{user.email}</b>{t('. Open it, then come back to this page. Look in the spam folder if you cannot find it.')}</span></p>
        {error && <p className="field-error" role="alert">{error}</p>}
      </Dialog>
    );
  }
  return (
    <Dialog title={t('Start teaching')} onClose={onClose} footer={<><button className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={!agree || busy} onClick={start}>{busy && <Loader2 size={15} className="spin" />} {t('Open my Studio')}</button></>}>
      <div className="stack">
        <ul className="tc-terms">
          <li>{t('Your books stay yours. Publish only your own work, or work you have permission to use.')}</li>
          <li>{t('We read every book before students can see it.')}</li>
          <li>{t('Copied work is removed, and the account can no longer teach.')}</li>
        </ul>
        <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> <span>{t('I agree to this and to the')} <a href="/terms" target="_blank" rel="noopener">{t('Terms of Service')}</a></span></label>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}

const STEPS = [
  ['write', 'Write', 'On the board, or from the game files you already have.', Write],
  ['send', 'Send it', 'One link to your WhatsApp group.', Send],
  ['follow', 'Follow', 'See who did the homework, and where they went wrong.', Follow],
];

/** For chess coaches: what it is, a lesson to try, what it costs, and start. A set of posters, one idea each. */
export default function TeachPage({ user, canAuthor, language, go, signUp, track, notify, onUser, onStarted }) {
  const { checked, inApp } = usePlay();
  const selling = checked && !inApp; // Google Play's rules: no prices paid elsewhere inside the Android app
  const [back] = useState(pendingTeach); // returning from creating the account
  const [starting, setStarting] = useState(Boolean(back && user && !canAuthor));
  useEffect(() => { track('teach_open'); if (back && canAuthor) forgetTeach(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const begin = () => {
    if (canAuthor) { go('editor'); return; }
    rememberTeach('');
    if (user) setStarting(true); else signUp();
  };
  const label = canAuthor ? t('Open my Studio') : t('Start teaching');
  return (
    <div className="tc-page">
      <header className="tc-hero">
        <div className="tc-say">
          <h1><span>{t('Explain it once.')}</span> <span>{t('Teach everyone.')}</span></h1>
          <p>{t('Put your lessons on a board that your students play.')}</p>
          <button className="btn btn-lg tc-go" onClick={begin}>{label}</button>
        </div>
        <Coach />
      </header>

      <ol className="tc-steps">{STEPS.map(([key, title, text, Art]) => <li key={key} className={`is-${key}`}><h2>{t(title)}</h2><p>{t(text)}</p><Art /></li>)}</ol>

      <section className="tc-play">
        <div className="tc-play-say">
          <h2>{t('They go wrong. Your words answer.')}</h2>
          <p>{t('Try it as a student. Play a wrong move first.')}</p>
        </div>
        <Trial track={track} />
      </section>

      {selling && (
        <section className="tc-cost">
          <h2>{t('What you pay')}</h2>
          <div><b><bdi>$0</bdi></b><h3>{t('If your book is free')}</h3><p>{t('Students read it for free, and you pay us nothing.')}</p></div>
          <div><b><bdi>{BOOK_FEE}</bdi></b><h3>{t('If you sell your book')}</h3><p>{t('You pay us once for each book, when we publish it.')}</p></div>
          <div><b><bdi>0%</bdi></b><h3>{t('From your sales')}</h3><p>{t('You choose the price. Students pay you directly, and we take nothing.')}</p></div>
        </section>
      )}

      <section className="tc-faq">
        <h2>{t('Before you start')}</h2>
        <div>
          <details><summary>{t('What happens when my book is ready?')}</summary><p>{t('Send it when it is ready. We publish it, or tell you exactly what to change.')}</p></details>
          <details><summary>{t('Do I need a chess title?')}</summary><p>{t('No. We look at the book: the moves must be right and the explanations clear.')}</p></details>
          <details><summary>{t('Who owns my book?')}</summary><p>{t('You do. You allow us to show it on Chess Arena, and students who have it keep it.')}</p></details>
          <details><summary>{t('Will you bring me students?')}</summary><p>{t('Your book is listed with our courses, but we are still growing. It works best when you send it to the students you already teach.')}</p></details>
        </div>
      </section>

      <section className="tc-end">
        <h2>{t('What is your first lesson?')}</h2>
        <button className="btn btn-lg tc-go" onClick={begin}>{label}</button>
        <Line />
      </section>
      {starting && user && !canAuthor && <StartDialog user={user} language={language} notify={notify} onUser={onUser} onClose={() => setStarting(false)} onStarted={onStarted} />}
    </div>
  );
}
