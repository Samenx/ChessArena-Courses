import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, MessageCircle, Plus } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { classLink, joinMessage, reminderMessage } from '../commerce/classes.js';
import { formatMoney } from '../commerce/money.js';
import { shareLink } from '../commerce/whatsapp.js';
import { dueText } from '../teach/ClassWork.jsx';
import { Dialog, EmptyState, Progress } from '../ui/common.jsx';
import { dateLocale, t, tn } from '../i18n.js';

const lang = () => document.documentElement.lang;
const STATE = { done: 'Done', doneLate: 'Done late', late: 'Late', open: 'Not done yet' };
const isDone = state => state === 'done' || state === 'doneLate';
const localDay = (ahead = 0) => { const d = new Date(); d.setDate(d.getDate() + ahead); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const nameOf = member => member.name || t('No name');

function NewClass({ onCreated, onClose, first = false }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { onCreated(await api('/api/classes', { method: 'POST', body: { name } })); } catch (e) { setError(e.message); setBusy(false); }
  };
  const form = (
    <form className="stack" id="new-class" onSubmit={save}>
      <label className="field"><span className="field-label">{t('Name of the class')}</span>
        <input className="input" dir="auto" required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder={t('For example: Sunday group')} />
        {error ? <span className="field-error" role="alert">{error}</span> : <span className="field-hint">{t('Students see this name when they open your link.')}</span>}</label>
    </form>
  );
  const button = <button className="btn btn-primary" form="new-class" disabled={busy || !name.trim()}>{t('Make the class')}</button>;
  return first ? <section className="panel stack class-first">{form}<span>{button}</span></section> : <Dialog title={t('New class')} onClose={onClose} footer={button}>{form}</Dialog>;
}

/** Opens a paid book for everyone in the class who does not have it, after the coach says who paid. */
function GiveDialog({ room, book, missing, onDone, onClose, notify }) {
  const [paid, setPaid] = useState(null);
  const [busy, setBusy] = useState(false);
  const give = async () => {
    setBusy(true);
    try { const next = await api(`/api/classes/${enc(room.id)}/books/${enc(book.id)}/give`, { method: 'POST', body: { paid } }); onDone(next); notify(tn(next.given, 'One student has the book now.', '{n} students have the book now.')); onClose(); } catch (e) { notify(e.message); setBusy(false); }
  };
  return (
    <Dialog title={t('Give “{title}” to the class', { title: book.title })} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || paid === null} onClick={give}>{t('Give the book')}</button>}>
      <p>{tn(missing.length, 'This opens the book for one student, and you cannot take it back:', 'This opens the book for {n} students, and you cannot take it back:')} <bdi>{missing.map(nameOf).join(t(', '))}</bdi></p>
      <div className="stack-sm" role="radiogroup" aria-label={t('Did they pay you?')}>
        <label className="check"><input type="radio" name="paid" checked={paid === true} onChange={() => setPaid(true)} /><span>{t('They paid me {price} each', { price: formatMoney(book.price) })}</span></label>
        <label className="check"><input type="radio" name="paid" checked={paid === false} onChange={() => setPaid(false)} /><span>{t('It is free for them')}</span></label>
      </div>
      <p className="muted small">{t('Each student is added to your sales list.')}</p>
    </Dialog>
  );
}

function ClassBooks({ room, books, act, onGive }) {
  const free = books.filter(book => book.status === 'published' && !room.books.some(item => item.id === book.id));
  const [pick, setPick] = useState('');
  const add = event => { event.preventDefault(); act('/books', 'POST', { bookId: pick }).then(next => next && setPick('')); };
  const remove = book => window.confirm(t('Take “{title}” out of the class? Its homework goes too. Students keep the book.', { title: book.title })) && act(`/books/${enc(book.id)}`, 'DELETE');
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Books of the class')}</h3><p className="muted small">{t('Free books open for everyone who joins. You give the paid ones.')}</p></div></header>
      {room.books.length > 0 && <ul className="work-list">{room.books.map(book => {
        const missing = room.members.filter(member => !member.has.includes(book.id));
        return (
          <li key={book.id}>
            <span><b dir="auto">{book.title}</b><small>{book.price > 0 ? <bdi>{formatMoney(book.price)}</bdi> : t('Free')}{missing.length > 0 && room.members.length > 0 && <> · {tn(missing.length, 'one student does not have it', '{n} students do not have it')}</>}</small></span>
            {book.price > 0 && missing.length > 0 && <button type="button" className="btn btn-sm" onClick={() => onGive({ book, missing })}>{t('Give to the class')}</button>}
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => remove(book)}>{t('Remove')}</button>
          </li>
        );
      })}</ul>}
      {free.length > 0
        ? <form className="inline-form one-line class-add" onSubmit={add}><select className="select" aria-label={t('Add a book')} required value={pick} onChange={e => setPick(e.target.value)}><option value="">{t('Choose a published book')}</option>{free.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}</select><button className="btn" disabled={!pick}>{t('Add')}</button></form>
        : !room.books.length && <p className="muted">{t('A class uses published books. When your first book is published, add it here.')}</p>}
    </section>
  );
}

function Homework({ room, act }) {
  const [lessonId, setLessonId] = useState('');
  const [due, setDue] = useState(() => localDay(7));
  const add = event => { event.preventDefault(); act('/homework', 'POST', { lessonId, due }, t('Homework set.')).then(next => next && setLessonId('')); };
  const remind = (member, item) => shareLink(reminderMessage({ student: nameOf(member), lesson: item.lesson, date: dueText(item.due), url: `${window.location.origin}/library` }, lang()));
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Homework')}</h3><p className="muted small">{t('Students see it at the top of their library.')}</p></div></header>
      {room.lessons.length > 0 ? (
        <form className="class-homework-form" onSubmit={add}>
          <label className="field"><span className="field-label">{t('Lesson')}</span>
            <select className="select" required value={lessonId} onChange={e => setLessonId(e.target.value)}><option value="">{t('Choose a lesson')}</option>
              {room.books.map(book => <optgroup key={book.id} label={book.title}>{room.lessons.filter(item => item.bookId === book.id).map((item, i) => <option key={item.id} value={item.id}>{i + 1}. {item.title}</option>)}</optgroup>)}</select></label>
          <label className="field"><span className="field-label">{t('Due')}</span><input className="input" type="date" required min={localDay()} max={localDay(365)} value={due} onChange={e => setDue(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={!lessonId || !due}>{t('Set the homework')}</button>
        </form>
      ) : <p className="muted">{t('Add a book to the class first.')}</p>}
      {[...room.homework].reverse().map(item => {
        const done = room.members.filter(member => isDone(member.homework[item.id])).length;
        return (
          <details key={item.id} className="class-homework">
            <summary><span><b dir="auto">{item.lesson}</b><small>{t('Due {date}', { date: dueText(item.due) })}</small></span><span className="class-count">{t('{done} of {total} did it', { done, total: room.members.length })}</span></summary>
            <ul className="work-list">{room.members.map(member => {
              const state = member.homework[item.id];
              return (
                <li key={member.id}><span><b dir="auto">{nameOf(member)}</b></span><span className={state === 'late' ? 'work-due is-late' : 'work-due'}>{t(STATE[state])}</span>
                  {!isDone(state) && <a className="btn btn-sm" href={remind(member, item)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} aria-hidden="true" /> {t('Remind on WhatsApp')}</a>}</li>
              );
            })}</ul>
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => window.confirm(t('Delete this homework? Students no longer see it.')) && act(`/homework/${enc(item.id)}`, 'DELETE')}>{t('Delete this homework')}</button>
          </details>
        );
      })}
    </section>
  );
}

function Students({ room, act }) {
  const remove = member => window.confirm(t('Take {student} out of the class? They keep their books.', { student: nameOf(member) })) && act(`/members/${enc(member.id)}`, 'DELETE');
  return (
    <section className="panel">
      <header className="panel-head"><h3>{t('Students')}</h3></header>
      {room.members.length ? (
        <table className="table table-cards">
          <thead><tr><th>{t('Student')}</th><th>{t('Lessons done')}</th><th>{t('Last active')}</th><th>{t('Homework')}</th><th /></tr></thead>
          <tbody>{room.members.map(member => {
            const states = Object.values(member.homework);
            const late = states.filter(state => state === 'late').length;
            return (
              <tr key={member.id}>
                <td><b dir="auto">{nameOf(member)}</b></td>
                <td data-label={t('Lessons done')}><span className="class-progress"><Progress small value={room.lessons.length ? member.done / room.lessons.length * 100 : 0} /><span>{t('{done} of {total}', { done: member.done, total: room.lessons.length })}</span></span></td>
                <td data-label={t('Last active')}>{member.lastActive ? new Date(member.lastActive).toLocaleDateString(dateLocale()) : t('Not started')}</td>
                <td data-label={t('Homework')}>{states.length ? <>{t('{done} of {total}', { done: states.filter(isDone).length, total: states.length })}{late > 0 && <span className="work-due is-late"> {t('{n} late', { n: late })}</span>}</> : '–'}</td>
                <td><div className="row-actions"><button type="button" className="btn btn-sm btn-quiet" onClick={() => remove(member)}>{t('Remove')}</button></div></td>
              </tr>
            );
          })}</tbody>
        </table>
      ) : <p className="muted">{t('Nobody has joined yet. Send the link to your students.')}</p>}
    </section>
  );
}

function Stuck({ room, onFix }) {
  if (!room.stuck.length) return null;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Where your students get stuck')}</h3><p className="muted small">{t('The steps this class got wrong most in the last 90 days. Explain them again, or make the lesson clearer.')}</p></div></header>
      <ul className="work-list">{room.stuck.map(row => (
        <li key={`${row.lessonId} ${row.stepId}`}>
          <span><b dir="auto">{row.question || row.lesson}</b><small>{row.question && row.question !== row.lesson && <><bdi>{row.lesson}</bdi> · </>}{tn(row.students, 'one student', '{n} students')}{t(', ')}{tn(row.times, 'one wrong answer', '{n} wrong answers')}</small></span>
          <button type="button" className="btn btn-sm" onClick={() => onFix(row.bookId, row.lessonId)}>{t('Edit the lesson')}</button>
        </li>
      ))}</ul>
    </section>
  );
}

function ClassPage({ room, books, onRoom, onBack, onDeleted, onFix, onSales, notify }) {
  const [giving, setGiving] = useState(null);
  const url = `/api/classes/${enc(room.id)}`;
  const act = async (rest, method, body, done) => {
    try { const next = await api(url + rest, { method, ...(body ? { body } : {}) }); onRoom(next); if (done) notify(done); return next; } catch (e) { notify(e.message); return null; }
  };
  const link = classLink(window.location.origin, room.code);
  const copy = () => navigator.clipboard.writeText(link).then(() => notify(t('Link copied.')), () => notify(t('The link could not be copied. Select it and copy it.')));
  const rename = () => { const name = window.prompt(t('Name of the class'), room.name); if (name?.trim() && name.trim() !== room.name) act('', 'PATCH', { name }); };
  const newLink = () => window.confirm(t('Make a new link? The old one stops working. Students who joined stay.')) && act('/code', 'POST', {}, t('The new link is ready.'));
  const remove = async () => {
    if (!window.confirm(t('Delete “{name}”? Its homework is deleted and students leave the class. They keep their books.', { name: room.name }))) return;
    try { await api(url, { method: 'DELETE' }); notify(t('The class is deleted.')); onDeleted(); } catch (e) { notify(e.message); }
  };
  return (
    <div className="stack class-page">
      <nav className="crumbs"><button className="link-quiet" onClick={onBack}><ArrowLeft size={14} className="flip-rtl" /> {t('Classes')}</button></nav>
      <section className="panel stack">
        <h2 dir="auto">{room.name}</h2>
        <div className="made-code">
          <code dir="ltr">{link}</code>
          <span className="inline-form">
            <a className="btn btn-sm btn-primary" href={shareLink(joinMessage({ name: room.name, url: link }, lang()))} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} aria-hidden="true" /> {t('Send on WhatsApp')}</a>
            <button type="button" className="btn btn-sm" onClick={copy}><Copy size={14} aria-hidden="true" /> {t('Copy link')}</button>
          </span>
        </div>
        <p className="muted small">{t('Students open this link, sign in and join. You see their names and their progress in the books of this class.')}</p>
        <span className="inline-form">
          <button type="button" className="btn btn-sm btn-quiet" onClick={rename}>{t('Rename')}</button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={newLink}>{t('Make a new link')}</button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={remove}>{t('Delete the class')}</button>
        </span>
      </section>
      <ClassBooks room={room} books={books} act={act} onGive={setGiving} />
      <Homework room={room} act={act} />
      <Students room={room} act={act} />
      <Stuck room={room} onFix={onFix} />
      {giving && <GiveDialog {...giving} room={room} notify={notify} onClose={() => setGiving(null)} onDone={next => { onRoom(next); onSales(); }} />}
    </div>
  );
}

/** Studio, Classes: the instructor's groups of students. */
export default function Classes({ books, onFix, onSales, notify }) {
  const [list, setList] = useState(null);
  const [room, setRoom] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/classes').then(setList, e => notify(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = async id => { setBusy(true); try { setRoom(await api(`/api/classes/${enc(id)}`)); window.scrollTo({ top: 0 }); } catch (e) { notify(e.message); load(); } finally { setBusy(false); } };
  const back = () => { setRoom(null); load(); };
  const created = made => { setAdding(false); setRoom(made); };
  if (room) return <ClassPage key={room.id} room={room} books={books} onRoom={setRoom} onBack={back} onDeleted={back} onFix={onFix} onSales={onSales} notify={notify} />;
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  if (!list.length) {
    return (
      <div className="stack">
        <EmptyState title={t('Teach your students here')}>{t('Make a class and send its link on WhatsApp. Set homework, and see who did it and where they get stuck.')}</EmptyState>
        <NewClass first onCreated={created} />
      </div>
    );
  }
  return (
    <section className="panel">
      <header className="panel-head"><h3>{t('Your classes')}</h3><button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" /> {t('New class')}</button></header>
      <ul className="work-list">{list.map(item => (
        <li key={item.id}>
          <span><b dir="auto">{item.name}</b><small>{tn(item.students, 'one student', '{n} students')}{t(', ')}{tn(item.books, 'one book', '{n} books')}</small></span>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => open(item.id)}>{t('Open it')}</button>
        </li>
      ))}</ul>
      {adding && <NewClass onClose={() => setAdding(false)} onCreated={created} />}
    </section>
  );
}
