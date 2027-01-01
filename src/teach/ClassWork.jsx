import React, { useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { dateLocale, t } from '../i18n.js';

/** A homework day, written the short way: "Tuesday, 5 January". */
export const dueText = due => new Date(`${due}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

/** The top of My library: homework from the student's classes, and the classes themselves. */
export default function ClassWork({ onOpen, notify }) {
  const [data, setData] = useState(null);
  const load = () => api('/api/homework').then(setData, () => {});
  useEffect(() => { load(); }, []);
  if (!data?.classes.length) return null;
  const todo = data.homework.filter(row => row.state === 'open' || row.state === 'late');
  const done = data.homework.length - todo.length;
  const leave = async room => {
    if (!window.confirm(t('Leave “{name}”? {teacher} stops seeing your progress. You keep your books.', { name: room.name, teacher: room.teacher }))) return;
    try { await api(`/api/classes/${enc(room.id)}/me`, { method: 'DELETE' }); await load(); notify(t('You left the class.')); } catch (e) { notify(e.message); }
  };
  const roomOf = row => data.classes.find(room => room.id === row.classId);
  return (
    <section className="panel class-work" aria-label={t('Homework')}>
      <header className="panel-head"><h2>{t('Homework')}</h2></header>
      {todo.length ? (
        <ul className="work-list">{todo.map(row => (
          <li key={row.id}>
            <span><b dir="auto">{row.lesson}</b><small><bdi>{row.book}</bdi>{data.classes.length > 1 && <> · <bdi>{roomOf(row)?.name}</bdi></>}</small></span>
            <span className={row.state === 'late' ? 'work-due is-late' : 'work-due'}>{row.state === 'late' ? t('Was due {date}', { date: dueText(row.due) }) : t('Due {date}', { date: dueText(row.due) })}</span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onOpen(row)}>{row.hasBook ? t('Open the lesson') : t('See the book')}</button>
          </li>
        ))}</ul>
      ) : <p className="muted work-clear">{done ? <><CircleCheck size={17} aria-hidden="true" /> {t('All your homework is done.')}</> : t('No homework now. It appears here when your coach sets some.')}</p>}
      <p className="work-classes">{data.classes.map(room => (
        <span key={room.id}><b dir="auto">{room.name}</b> <span className="muted">{t('with {teacher}', { teacher: room.teacher })}</span> <button type="button" className="link-quiet work-leave" onClick={() => leave(room)} aria-label={t('Leave “{name}”', { name: room.name })}>{t('Leave')}</button></span>
      ))}</p>
    </section>
  );
}
