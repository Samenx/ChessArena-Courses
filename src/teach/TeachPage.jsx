import React, { useEffect, useMemo, useState } from 'react';
import { Check, FileUp, Loader2, MailCheck, RotateCcw } from 'lucide-react';
import { api } from '../app/api.js';
import { BOOK_FEE } from '../commerce/instructor.js';
import { usePlay } from '../commerce/playBilling.js';
import { pgnToCourse } from '../import/pgnCourse.js';
import StepView from '../reader/StepView.jsx';
import Board from '../ui/Board.jsx';
import { Dialog } from '../ui/common.jsx';
import { t, tn } from '../i18n.js';
import classroom from '../assets/teach/class.webp';
import classroomRtl from '../assets/teach/class-rtl.webp';
import classroomTall from '../assets/teach/class-tall.webp';
import tired from '../assets/teach/tired.webp';
import tiredRtl from '../assets/teach/tired-rtl.webp';
import { EXAMPLE } from './example.js';
import { answerTo, ASK, LINE, PIN, START } from './trial.js';
import { forgetTeach, pendingTeach, rememberTeach } from './pending.js';

const MAX_TRY = 500_000; // what the page turns into a lesson while the visitor types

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

const CLASS = [['Lina', 'لينا', true, 5], ['Yazan', 'يزن', true, 3], ['Omar', 'عمر', true, 3], ['Salma', 'سلمى', false, 2]]; // name, homework done, lessons done

/** An example of a coach's week: one message, and what comes back. */
function Week({ language }) {
  const ar = language === 'ar';
  return (
    <section className="tc-week">
      <div className="tc-in">
        <h2>{t('Send it on Sunday. Know by Thursday who is ready.')}</h2>
        <div className="tc-days">
          <div>
            <h3>{t('Sunday')}</h3>
            <p>{t('You send one link to your WhatsApp group. Students join your class and get the book and the homework.')}</p>
            <div className="tc-chat"><p>{t('Homework for Thursday: lesson 3, the fork. Play it yourself before you look at the answer.')}</p><span dir="ltr">chessarenas.games/join</span></div>
          </div>
          <div>
            <h3>{t('Thursday')}</h3>
            <p>{t('Before class you see who did it, and the move where they went wrong. Now you know what to explain.')}</p>
            <table className="tc-class">
              <caption>{t('An example class')}</caption>
              <thead><tr><th scope="col">{t('Student')}</th><th scope="col">{t('Homework')}</th><th scope="col">{t('Lessons done')}</th></tr></thead>
              <tbody>{CLASS.map(([en, arabic, done, lessons]) => <tr key={en}><th scope="row">{ar ? arabic : en}</th><td className={done ? 'is-done' : 'is-late'}>{done ? <><Check size={16} aria-hidden="true" /> {t('Done')}</> : t('Not yet')}</td><td>{lessons}</td></tr>)}</tbody>
            </table>
            <p className="tc-stuck"><b>{t('Where your students get stuck')}</b><span>{t('“Which piece forks the king and the queen?” 3 students, 5 wrong answers.')}</span></p>
          </div>
        </div>
      </div>
    </section>
  );
}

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
  const label = canAuthor ? t('Open my Studio') : t('Start teaching');
  return (
    <div className="tc-page">
      <header className="tc-hero">
        <picture>
          <source media="(max-width: 860px)" srcSet={classroomTall} />
          <img src={language === 'ar' ? classroomRtl : classroom} alt={t('A chess king teaches a class of pawns in front of a demonstration board')} fetchpriority="high" />
        </picture>
        <div className="tc-in">
          <div className="tc-say">
            <h1><span>{t('Explain it once.')}</span> <span>{t('Every student plays it.')}</span></h1>
            <p>{t('Write your lesson on a real board. When a student plays a wrong move, your own words answer them, even when you are not there.')}</p>
            <button className="btn btn-lg tc-go" onClick={begin}>{label}</button>
            <small>{selling ? t('Writing is free. You pay only to publish a book you sell.') : t('Writing is free.')}</small>
          </div>
        </div>
      </header>

      <section className="tc-play">
        <div className="tc-in">
          <div>
            <h2>{t('Sit in the class for a minute')}</h2>
            <p>{t('You are the student now. Play a wrong move first, and see what the coach says.')}</p>
          </div>
          <Trial track={track} />
        </div>
      </section>

      <Week language={language} />

      <section className="tc-bring">
        <div className="tc-in">
          <div className="tc-lead">
            <h2>{t('You already have the lessons')}</h2>
            <p>{t('Paste a game, or open a PGN file from Lichess or ChessBase. Your notes and arrows land on the board, move by move. In the Studio you can also write on the board and add exercises, quizzes, pictures and videos.')}</p>
          </div>
          <TryIt text={text} setText={setText} language={language} track={track} />
        </div>
      </section>

      {selling && (
        <section className="tc-cost">
          <div className="tc-in">
            <h2>{t('Students pay you, not us')}</h2>
            <dl>
              <div><dt>{t('A free book')}</dt><dd><b>{t('Nothing')}</b><span>{t('Good for a first course, or for reaching new students.')}</span></dd></div>
              <div><dt>{t('A book you sell')}</dt><dd><b>{t('{fee} once', { fee: BOOK_FEE })}</b><span>{t('You pay it before the book is published. You choose the price, students pay you directly, and we take no share.')}</span></dd></div>
            </dl>
          </div>
        </section>
      )}

      <section className="tc-faq">
        <div className="tc-in">
          <h2>{t('Before you start')}</h2>
          <div>
            <details><summary>{t('What happens when my book is ready?')}</summary><p>{t('Send it when it is ready. We publish it, or tell you exactly what to change.')}</p></details>
            <details><summary>{t('Do I need a chess title?')}</summary><p>{t('No. We look at the book: the moves must be right and the explanations clear.')}</p></details>
            <details><summary>{t('Can I write in Arabic?')}</summary><p>{t('Yes, in Arabic or English. One book can also have both languages.')}</p></details>
            <details><summary>{t('Who owns my book?')}</summary><p>{t('You do. You allow us to show it on Chess Arena, and students who have it keep it.')}</p></details>
            <details><summary>{t('Will you bring me students?')}</summary><p>{t('Your book is listed with our courses, but we are still growing. It works best when you send it to the students you already teach.')}</p></details>
          </div>
        </div>
      </section>

      <section className="tc-end">
        <div className="tc-in">
          <h2>{t('Which lesson are you tired of repeating?')}</h2>
          <p>{t('Start with that one.')}</p>
          <button className="btn btn-lg tc-go" onClick={begin}>{label}</button>
        </div>
        <img src={language === 'ar' ? tiredRtl : tired} alt="" loading="lazy" />
      </section>
      {starting && user && !canAuthor && <StartDialog user={user} language={language} notify={notify} onUser={onUser} onClose={() => setStarting(false)} onStarted={onStarted} />}
    </div>
  );
}
