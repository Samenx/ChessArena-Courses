import React, { useEffect, useState } from 'react';
import { AlertCircle, Clock, Eye, History, Loader2, Pencil } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { editionsOf } from '../courses/editions.js';
import { BookCover, Dialog, StatusBadge } from '../ui/common.jsx';
import ShareBook, { BookNumbers } from './ShareBook.jsx';
import { dateLocale, t, tn } from '../i18n.js';

const priceText = price => (Number(price) > 0 ? formatMoney(price) : t('Free'));

/** A new title or price that waits for an admin. Admins decide here; the instructor may take it back. */
export function PendingChange({ book, isAdmin, onDone, notify }) {
  const [busy, setBusy] = useState(false);
  const change = book.pendingChange;
  if (!change) return null;
  const decide = async approve => {
    setBusy(true);
    try {
      await api(`/api/books/${enc(book.id)}/pending`, { method: 'POST', body: { approve } });
      await onDone();
      notify(approve ? t('Accepted. Students see it now.') : isAdmin ? t('Refused. The book stays as it was.') : t('Taken back.'));
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="callout callout-hint pending-change">
      <Clock size={16} aria-hidden="true" />
      <div className="stack-sm">
        <b>{isAdmin ? t('The instructor asks for a change') : t('Waiting for our answer')}</b>
        {change.title !== undefined && <span>{t('New title')}: <span dir="auto">“{change.title}”</span></span>}
        {change.price !== undefined && <span>{t('New price')}: <bdi>{priceText(change.price)}</bdi> <span className="muted">({t('now {price}', { price: priceText(book.price) })})</span></span>}
        <span className="inline-form">
          {isAdmin && <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => decide(true)}>{t('Accept')}</button>}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => decide(false)}>{isAdmin ? t('Refuse') : t('Take back')}</button>
        </span>
      </div>
    </div>
  );
}

/** For its instructor: a book that students read now. It is changed in a private copy. */
export default function PublishedBook({ book, copy, books, onEdit, onView, onOpenBook, refreshBooks, notify, children }) {
  const [versions, setVersions] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; api(`/api/books/${enc(book.id)}/versions`).then(rows => on && setVersions(rows), () => {}); return () => { on = false; }; }, [book.id]);
  const edit = async versionId => {
    if (versionId && copy && !window.confirm(t('You have a private copy with changes. Replace it with this older version?'))) return;
    setBusy(true);
    try { await onEdit(versionId); } finally { setBusy(false); }
  };
  const others = editionsOf(book, books).filter(item => item.id !== book.id);
  const lessons = book.lessons?.length || 0;
  return (
    <div className="stack published-book">
      <section className="published-head">
        <BookCover book={book} size="sm" />
        <div>
          <StatusBadge status={book.status} />
          <h1><bdi>{book.title}</bdi></h1>
          <p className="muted">{tn(lessons, '{n} lesson', '{n} lessons')}{t(', ')}<bdi>{priceText(book.price)}</bdi></p>
        </div>
      </section>
      <PendingChange book={book} onDone={refreshBooks} notify={notify} />
      <section className="panel stack">
        <div>
          <h3>{copy ? t('You have changes that students do not see yet') : t('Want to change something?')}</h3>
          <p className="muted">{copy ? t('They are in your private copy. Go on writing, then press “Update the book”.') : t('You edit a private copy. Students keep reading this version until you press “Update the book”, and their progress stays.')}</p>
        </div>
        <span className="inline-form">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => edit()}>{busy ? <Loader2 size={15} className="spin" /> : <Pencil size={15} aria-hidden="true" />} {copy ? t('Continue editing') : t('Edit this book')}</button>
          <button type="button" className="btn" onClick={onView}><Eye size={15} aria-hidden="true" /> {t('See it as students do')}</button>
          {others.map(item => <button key={item.id} type="button" className="btn btn-quiet" onClick={() => onOpenBook(item.id)}>{item.language === 'ar' ? t('Open the Arabic version') : t('Open the English version')}</button>)}
        </span>
      </section>
      <BookNumbers book={book} />
      <ShareBook key={book.title} book={book} notify={notify} />
      {children}
      {versions.length > 0 && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Earlier versions')}</h3><p className="muted small">{t('What the book was before each update. Opening one makes a private copy of it, so you can look before students see it.')}</p></div></header>
          <ul className="version-list">{versions.map(version => (
            <li key={version.id}>
              <History size={16} aria-hidden="true" />
              <span>{t('Until {date}', { date: new Date(version.createdAt).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }) })} <small className="muted">{tn(version.lessons, '{n} lesson', '{n} lessons')}</small></span>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => edit(version.id)}>{t('Go back to this version')}</button>
            </li>
          ))}</ul>
        </section>
      )}
      <p className="muted small">{t('To take this book down, write to us from the Help page.')}</p>
    </div>
  );
}

const names = rows => rows.map(row => row.title).join(t(', '));

/** What students will see differently, before the published book is updated. */
export function UpdateDialog({ copyId, onClose, onUpdated, notify }) {
  const [changes, setChanges] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/books/${enc(copyId)}/changes`).then(setChanges, e => setError(e.message)); }, [copyId]);
  const nothing = changes && !changes.any && !changes.pending;
  const update = async () => {
    setBusy(true); setError('');
    try {
      const done = await api(`/api/books/${enc(copyId)}/update`, { method: 'POST', body: { force: Boolean(changes.moved) } });
      await onUpdated(done);
      notify(done.pending ? t('The book is updated. The new title or price waits for our answer.') : t('The book is updated. Students see it now.'));
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const row = (label, value) => value && <div key={label}><dt>{label}</dt><dd dir="auto">{value}</dd></div>;
  return (
    <Dialog title={t('Update the book?')} onClose={onClose} footer={<>
      <button type="button" className="btn btn-quiet" onClick={onClose}>{t('Keep writing')}</button>
      <button type="button" className="btn btn-primary" disabled={!changes || nothing || busy} onClick={update}>{busy ? t('Updating…') : t('Update the book')}</button>
    </>}>
      {!changes && !error && <div className="loading"><span className="spinner" /></div>}
      {nothing && <p>{t('You have not changed anything yet.')}</p>}
      {changes && !nothing && (
        <div className="stack">
          <p className="muted">{t('Students see these changes at once. Their progress in the other lessons stays.')}</p>
          <dl className="change-list">
            {row(t('New lessons'), names(changes.added))}
            {row(t('Changed lessons'), names(changes.changed))}
            {row(t('Removed lessons'), names(changes.removed))}
            {row(t('Chapters'), changes.chapters && t('Added, removed or renamed'))}
            {row(t('Order'), changes.order && t('Chapters or lessons are in a new order'))}
            {row(t('Book details'), changes.details.map(name => t(name)).join(t(', ')))}
          </dl>
          {changes.pending && <p className="callout callout-hint"><Clock size={16} aria-hidden="true" /> <span>{t('The new title or price waits for our answer. Everything else is live at once.')}</span></p>}
          {changes.started > 0 && <p className="callout callout-bad"><AlertCircle size={16} aria-hidden="true" /> <span>{tn(changes.started, 'One student has started a lesson you removed. Their progress in it is deleted and does not come back.', '{n} students have started the lessons you removed. Their progress in them is deleted and does not come back.')}</span></p>}
          {changes.moved && <p className="callout callout-bad"><AlertCircle size={16} aria-hidden="true" /> <span>{t('We changed the published book after you started this copy. Updating replaces our changes with yours.')}</span></p>}
        </div>
      )}
      {error && <p className="field-error" role="alert">{t(error)}</p>}
    </Dialog>
  );
}
