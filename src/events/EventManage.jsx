import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUp, Copy, Download, PencilLine, Search, UserX } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { EmptyState } from '../ui/common.jsx';
import useConfirm from '../ui/useConfirm.jsx';
import { FORM_FIELD_LABEL } from './validate.js';
import { dateRange, money } from './format.js';
import { PhaseBadge } from './EventCard.jsx';
import Sticker from './Illustrations.jsx';

/** The organizer's desk: who is coming, who paid, who arrived, and the waitlist. */
export default function EventManage({ slug, go, notify, openEvent, openEdit, setTitle }) {
  const [event, setEvent] = useState(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [confirm, confirmDialog] = useConfirm();
  const load = async () => {
    try {
      const e = await api(`/api/chess-events/${enc(slug)}`);
      if (!e.canManage) { setError(t('Only the organizer can see registrations.')); return; }
      setEvent(e); setTitle?.(e.title);
      setRows((await api(`/api/chess-events/${enc(e.id)}/registrations`)).registrations);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = useMemo(() => (rows || []).filter(r => r.state !== 'cancelled'), [rows]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return active.filter(r => (show === 'all' || (show === 'waitlist' ? r.state === 'waitlisted' : show === 'unpaid' ? r.state === 'confirmed' && !r.paid : r.state === 'confirmed'))
      && (!q || [r.name, r.email, r.phone, ...Object.values(r.answers || {})].some(v => String(v).toLowerCase().includes(q))));
  }, [active, query, show]);

  if (error) return <div className="page"><p className="field-error" role="alert">{error}</p><button className="btn" onClick={() => go('myEvents')}>{t('My events')}</button></div>;
  if (!event || !rows) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;

  const confirmed = active.filter(r => r.state === 'confirmed');
  const waiting = active.filter(r => r.state === 'waitlisted');
  const paid = confirmed.filter(r => r.paid).length;
  const arrived = confirmed.filter(r => r.checkedIn).length;
  const paidEvent = Number(event.price) > 0;
  const change = async (row, body, message) => {
    try {
      const updated = await api(`/api/chess-events/${enc(event.id)}/registrations/${row.id}`, { method: 'PATCH', body });
      setRows(list => list.map(r => (r.id === row.id ? updated : r)));
      if (message) notify(message);
      if (body.state) load();
    } catch (e) { notify(e.message); }
  };
  const remove = async row => {
    const ok = await confirm({ title: t('Remove {name}?', { name: row.name }), message: t('They lose their place. If someone is on the waitlist, the first person moves up and gets an email.'), action: t('Remove'), danger: true });
    if (ok) change(row, { state: 'cancelled' }, t('Removed.'));
  };
  const copyEmails = async () => {
    try { await navigator.clipboard.writeText(confirmed.map(r => r.email).join(', ')); notify(t('Emails copied.')); } catch { notify(t('Could not copy.')); }
  };
  const extra = event.formFields || [];

  return (
    <div className="page ev-manage">
      {confirmDialog}
      <header className="ev-form-head">
        <button className="link-quiet" onClick={() => openEvent(event.slug)}><ArrowLeft size={14} className="flip-rtl" /> {t('Back to the event')}</button>
        <h1 dir="auto">{event.title}</h1>
        <PhaseBadge phase={event.phase} />
        <button className="btn btn-sm" onClick={() => openEdit(event.slug)}><PencilLine size={14} /> {t('Edit event')}</button>
      </header>
      <p className="muted">{dateRange(event)}{paidEvent ? ` · ${money(event.price, event.currency)}` : ''}</p>

      <dl className="ev-stats">
        <div><dt>{t('Registered')}</dt><dd>{confirmed.length}{event.maxParticipants ? <small> / {event.maxParticipants}</small> : null}</dd></div>
        <div><dt>{t('Waitlist')}</dt><dd>{waiting.length}</dd></div>
        {paidEvent && <div><dt>{t('Paid')}</dt><dd>{paid}<small> / {confirmed.length}</small></dd></div>}
        <div><dt>{t('Checked in')}</dt><dd>{arrived}<small> / {confirmed.length}</small></dd></div>
      </dl>

      <div className="ev-manage-bar">
        <div className="segmented ev-manage-tabs" role="tablist">
          {[['all', t('Everyone')], ['confirmed', t('Registered')], ['waitlist', t('Waitlist')], ...(paidEvent ? [['unpaid', t('Not paid')]] : [])].map(([key, label]) => (
            <button key={key} role="tab" aria-selected={show === key} className={show === key ? 'is-on' : ''} onClick={() => setShow(key)}>{label}</button>
          ))}
        </div>
        <label className="ev-search"><Search size={15} aria-hidden="true" /><input className="input" type="search" placeholder={t('Search names, emails, phones')} aria-label={t('Search registrations')} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <span className="ev-manage-tools">
          <button className="btn btn-sm btn-quiet" onClick={copyEmails} disabled={!confirmed.length}><Copy size={14} /> {t('Copy emails')}</button>
          <a className="btn btn-sm" href={`/api/chess-events/${enc(event.id)}/registrations?format=csv`} download><Download size={14} /> {t('Export CSV')}</a>
        </span>
      </div>

      {active.length === 0 ? (
        <EmptyState glyph={<Sticker name="register" size={96} play="loop" />} title={t('No registrations yet')}>{t('Share the event page: people who register show up here.')}</EmptyState>
      ) : (
        <div className="ev-table-wrap">
          <table className="ev-table">
            <thead>
              <tr>
                <th>#</th><th>{t('Player')}</th><th>{t('Contact')}</th>
                {extra.map(f => <th key={f}>{t(FORM_FIELD_LABEL[f])}</th>)}
                {paidEvent && <th>{t('Paid')}</th>}<th>{t('Arrived')}</th><th><span className="sr-only">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(row => (
                <tr key={row.id} className={row.state === 'waitlisted' ? 'is-waiting' : ''}>
                  <td className="muted">{row.state === 'waitlisted' ? <span className="ev-review is-pending">{t('Waiting #{n}', { n: waiting.indexOf(row) + 1 })}</span> : confirmed.indexOf(row) + 1}</td>
                  <td><b dir="auto">{row.name}</b><small className="muted">{new Date(row.createdAt).toLocaleDateString(document.documentElement.lang || 'en', { day: 'numeric', month: 'short' })}</small></td>
                  <td dir="ltr"><a href={`mailto:${row.email}`}>{row.email}</a><small><a href={`tel:${row.phone.replace(/[^\d+]/g, '')}`}>{row.phone}</a></small></td>
                  {extra.map(f => <td key={f} dir="auto" data-label={t(FORM_FIELD_LABEL[f])} className={row.answers?.[f] ? '' : 'is-blank'}>{row.answers?.[f] ?? ''}</td>)}
                  {paidEvent && <td className="ev-cell-check" data-label={t('Paid')}><input type="checkbox" aria-label={t('Paid')} disabled={row.state !== 'confirmed'} checked={row.paid} onChange={e => change(row, { paid: e.target.checked })} /></td>}
                  <td className="ev-cell-check" data-label={t('Arrived')}><input type="checkbox" aria-label={t('Arrived')} disabled={row.state !== 'confirmed'} checked={row.checkedIn} onChange={e => change(row, { checkedIn: e.target.checked })} /></td>
                  <td className="ev-row-actions">
                    {row.state === 'waitlisted' && <button className="btn btn-sm" onClick={() => change(row, { state: 'confirmed' }, t('{name} moved up and was emailed.', { name: row.name }))}><ArrowUp size={13} /> {t('Give a place')}</button>}
                    <button className="icon-btn" aria-label={t('Remove {name}', { name: row.name })} title={t('Remove')} onClick={() => remove(row)}><UserX size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="muted ev-table-empty">{t('Nobody matches.')}</p>}
        </div>
      )}
      <p className="field-hint">{tn(confirmed.length, '{n} person is registered.', '{n} people are registered.')} {t('Their details are only for running this event.')}</p>
    </div>
  );
}
