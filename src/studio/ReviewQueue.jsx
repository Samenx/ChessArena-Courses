import React, { useEffect, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { api } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { PendingChange } from './PublishedBook.jsx';
import { dateLocale, t, tn } from '../i18n.js';

const day = value => new Date(value).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' });

function Checks({ row }) {
  const found = [
    row.checks.unfinished > 0 && tn(row.checks.unfinished, 'One lesson is empty or not finished', '{n} lessons are empty or not finished'),
    row.checks.noDescription && t('The description is missing or very short'),
    row.price > 0 && !row.feePaid && t('The fee is not marked as paid'),
    ...row.checks.copies.slice(0, 3).map(copy => tn(copy.lessons, 'One lesson is the same as in “{title}”', '{n} lessons are the same as in “{title}”', { title: `\u2068${copy.title}\u2069` })),
  ].filter(Boolean);
  if (!found.length) return <p className="queue-clear"><Check size={16} aria-hidden="true" /> {t('The automatic checks found nothing.')}</p>;
  return <ul className="queue-checks">{found.map(text => <li key={text}><AlertCircle size={16} aria-hidden="true" /> <span>{text}</span></li>)}</ul>;
}

/** For admins: every new book and every new title or price that waits, the oldest first. */
export default function ReviewQueue({ books, onOpen, refreshBooks, notify }) {
  const [rows, setRows] = useState(null);
  const load = () => api('/api/admin/book-reviews').then(setRows, e => notify(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows) return <div className="loading"><span className="spinner" /></div>;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Books to review')}</h3><p className="muted small">{t('New books, and new titles or prices of published ones. The oldest is first.')}</p></div></header>
      {!rows.length && <p className="muted">{t('Nothing is waiting.')}</p>}
      <ul className="queue">{rows.map(row => {
        const book = books.find(item => item.id === row.id);
        return (
          <li key={`${row.kind} ${row.id}`}>
            <div className="queue-head">
              <span><b><bdi>{row.title}</bdi></b><small><bdi>{row.instructor || t('No name')}</bdi> · {row.kind === 'book' ? t('sent {date}', { date: day(row.at) }) : t('asked {date}', { date: day(row.at) })} · {row.price > 0 ? <bdi>{formatMoney(row.price)}</bdi> : t('Free')}{row.kind === 'book' && <> · {tn(row.checks.lessons, '{n} lesson', '{n} lessons')}</>}</small></span>
              <button type="button" className={row.kind === 'book' ? 'btn btn-sm btn-primary' : 'btn btn-sm'} onClick={() => onOpen(row.id)}>{t('Open the book')}</button>
            </div>
            {row.kind === 'book' ? <Checks row={row} /> : book && <PendingChange book={book} isAdmin notify={notify} onDone={async () => { await refreshBooks(); await load(); }} />}
          </li>
        );
      })}</ul>
    </section>
  );
}
