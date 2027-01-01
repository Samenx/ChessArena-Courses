import React, { useEffect, useMemo, useState } from 'react';
import { FileUp, Loader2, MailCheck, RotateCcw } from 'lucide-react';
import { api } from '../app/api.js';
import { BOOK_FEE } from '../commerce/instructor.js';
import { usePlay } from '../commerce/playBilling.js';
import { pgnToCourse } from '../import/pgnCourse.js';
import StepView from '../reader/StepView.jsx';
import { Dialog } from '../ui/common.jsx';
import { t, tn } from '../i18n.js';
import { EXAMPLE } from './example.js';
import { forgetTeach, pendingTeach, rememberTeach } from './pending.js';

const MAX_TRY = 500_000; // what the page turns into a lesson while the visitor types

/** The visitor's own file beside the lesson it becomes. Nothing is sent or saved. */
function TryIt({ text, setText, language, track }) {
  const example = EXAMPLE[language === 'ar' ? 'ar' : 'en'];
  const own = text !== example;
  const [shown, setShown] = useState(text);
  const [number, setNumber] = useState(0);
  const [note, setNote] = useState('');
  useEffect(() => { const id = setTimeout(() => setShown(text), 350); return () => clearTimeout(id); }, [text]);
  const course = useMemo(() => pgnToCourse(shown), [shown]);
  const lessons = course.chapters[0]?.lessons || [];
  const lesson = lessons[Math.min(number, lessons.length - 1)];
  useEffect(() => { setNumber(0); if (shown !== example && lessons.length) track('teach_try'); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = value => { setNote(value.length > MAX_TRY ? t('This file is long. Here we show its beginning; the Studio imports all of it.') : ''); setText(value.slice(0, MAX_TRY)); };
  const readFile = file => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => change(String(reader.result || ''));
    reader.readAsText(file);
  };
  return (
    <section className="tc-try" aria-label={t('Try it with your own game')}>
      <div className="tc-file">
        <label htmlFor="tc-pgn"><b>{t('Your file')}</b> <span>{t('Change it, or paste your own PGN.')}</span></label>
        <textarea id="tc-pgn" dir="ltr" spellCheck="false" value={text} onChange={e => change(e.target.value)} />
        <div className="tc-file-foot">
          <label className="btn btn-sm"><FileUp size={15} aria-hidden="true" /> {t('Open a PGN file')}<input type="file" className="sr-only" accept=".pgn,text/plain,application/x-chess-pgn" onChange={e => { readFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {own && <button type="button" className="btn btn-quiet btn-sm" onClick={() => change(example)}><RotateCcw size={14} aria-hidden="true" /> {t('Show the example again')}</button>}
        </div>
      </div>
      <div className="tc-lesson">
        <div className="tc-lesson-head">
          <b>{t('What your student sees')}</b>
          {lessons.length > 1 && (
            <select className="select select-sm" aria-label={t('Lesson')} value={Math.min(number, lessons.length - 1)} onChange={e => setNumber(Number(e.target.value))}>
              {lessons.map((item, i) => <option key={i} value={i}>{i + 1}. {item.title}</option>)}
            </select>
          )}
        </div>
        {lesson
          ? <StepView key={lesson.steps[0].id} step={lesson.steps[0]} footer={lesson.steps.length > 1 ? <p className="muted small">{tn(lesson.steps.length - 1, 'This lesson also has {n} variation.', 'This lesson also has {n} variations.')}</p> : null} />
          : <p className="tc-problem" role="status">{course.errors[0] ? t(course.errors[0].message) : t('Write or paste some moves to see them here.')}</p>}
        {note && <p className="muted small">{note}</p>}
      </div>
    </section>
  );
}

/** The last step before teaching: a confirmed email address and the terms. */
function StartDialog({ user, language, onClose, onStarted, onUser, notify }) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [needsEmail, setNeedsEmail] = useState(user.emailVerified === false);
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

/** For chess coaches: try your own file, see how it works and what it costs, and start. */
export default function TeachPage({ user, canAuthor, language, go, signUp, track, notify, onUser, onStarted }) {
  const { checked, inApp } = usePlay();
  const selling = checked && !inApp; // Google Play's rules: no prices paid elsewhere inside the Android app
  const example = EXAMPLE[language === 'ar' ? 'ar' : 'en'];
  const [back] = useState(pendingTeach); // returning from creating the account
  const [text, setText] = useState(back?.pgn || example);
  const [starting, setStarting] = useState(Boolean(back && user && !canAuthor));
  useEffect(() => { track('teach_open'); if (back && canAuthor) forgetTeach(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const begin = () => {
    const own = text !== example && text.trim() ? text : '';
    if (canAuthor && !own) { go('editor'); return; }
    rememberTeach(own);
    if (canAuthor) go('editor'); else if (user) setStarting(true); else signUp();
  };
  const button = <button className="btn btn-primary btn-lg" onClick={begin}>{canAuthor ? t('Open my Studio') : t('Start teaching')}</button>;
  return (
    <div className="page tc-page">
      <header className="tc-head">
        <h1>{t('Turn the lessons you already have into a book your students play')}</h1>
        <div>
          <p>{t('Paste a game or open a PGN file. Your notes and arrows appear on the board, move by move, and your student plays the moves.')}</p>
          <span className="tc-start">{button}<small>{selling ? t('Writing is free. You pay only to publish a book you sell.') : t('Writing is free.')}</small></span>
        </div>
      </header>
      <TryIt text={text} setText={setText} language={language} track={track} />

      <section className="tc-how">
        <h2>{t('From your file to your student')}</h2>
        <ol>
          <li><b>{t('Make the book')}</b><p>{t('Bring your Lichess studies and PGN files, or write on the board. Add exercises with your own answer to each mistake, quizzes, pictures and videos.')}</p></li>
          <li><b>{t('We read it')}</b><p>{t('Send it when it is ready. We publish it, or tell you exactly what to change.')}</p></li>
          <li><b>{t('Send the link')}</b><p>{selling ? t('Your student pays you the way you agree on. You send one link on WhatsApp, and the book opens in their library.') : t('Send your student the link of your book. They can also find it in the courses.')}</p></li>
        </ol>
      </section>

      {selling && (
        <section className="tc-cost">
          <h2>{t('What it costs')}</h2>
          <dl>
            <div><dt>{t('A free book')}</dt><dd><b>{t('Nothing')}</b><span>{t('Good for a first course, or for reaching new students.')}</span></dd></div>
            <div><dt>{t('A book you sell')}</dt><dd><b>{t('{fee} once', { fee: BOOK_FEE })}</b><span>{t('You pay it before the book is published. You choose the price, students pay you directly, and we take no share.')}</span></dd></div>
          </dl>
        </section>
      )}

      <section className="tc-faq">
        <h2>{t('Before you start')}</h2>
        <details><summary>{t('Do I need a chess title?')}</summary><p>{t('No. We look at the book: the moves must be right and the explanations clear.')}</p></details>
        <details><summary>{t('Can I write in Arabic?')}</summary><p>{t('Yes, in Arabic or English. One book can also have both languages.')}</p></details>
        <details><summary>{t('Who owns my book?')}</summary><p>{t('You do. You allow us to show it on Chess Arena, and students who have it keep it.')}</p></details>
        <details><summary>{t('Will you bring me students?')}</summary><p>{t('Your book is listed with our courses, but we are still growing. It works best when you send it to the students you already teach.')}</p></details>
        {button}
      </section>
      {starting && user && !canAuthor && <StartDialog user={user} language={language} notify={notify} onUser={onUser} onClose={() => setStarting(false)} onStarted={onStarted} />}
    </div>
  );
}
