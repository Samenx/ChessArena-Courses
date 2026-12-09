import React, { useEffect, useState } from 'react';
import { BadgeCheck, Ban, Check, ExternalLink, Search, Undo2, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { Dialog, EmptyState } from '../ui/common.jsx';
import { Poster } from '../events/EventCard.jsx';
import { dateRange, kindLine, money, placeLine } from '../events/format.js';
import { ORGANIZER_TYPE_LABEL } from '../events/organizer.js';

const REVIEWS = [['pending', 'Waiting'], ['approved', 'Public'], ['rejected', 'Rejected'], ['draft', 'Drafts']];

/** Asks for a note (a reason or how an organizer was checked) before an action. */
function NoteDialog({ title, label, action, required, danger, onClose, onSubmit }) {
  const [note, setNote] = useState('');
  return (
    <Dialog title={title} onClose={onClose}
      footer={<><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={required && !note.trim()} onClick={() => onSubmit(note.trim())}>{action}</button></>}>
      <label className="field"><span className="field-label">{label}</span><textarea className="input" rows={4} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} autoFocus /></label>
    </Dialog>
  );
}

function EventQueue({ notify, onCount }) {
  const [review, setReview] = useState('pending');
  const [data, setData] = useState(null);
  const [asking, setAsking] = useState(null);
  const load = () => api(`/api/admin/chess-events?review=${review}`).then(d => { setData(d); onCount(d.pending); }).catch(e => notify(e.message));
  useEffect(() => { setData(null); load(); }, [review]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (event, action, note = '') => {
    try {
      await api(`/api/admin/chess-events/${enc(event.id)}/${action}`, { method: 'POST', body: { note } });
      notify({ approve: `"${event.title}" is public. The organizer was emailed.`, reject: `"${event.title}" was sent back with your note.`, unpublish: `"${event.title}" is hidden again.` }[action]);
      setAsking(null);
      load();
    } catch (e) { notify(e.message); }
  };
  return (
    <>
      <div className="segmented" role="tablist">
        {REVIEWS.map(([key, label]) => <button key={key} role="tab" aria-selected={review === key} className={review === key ? 'is-on' : ''} onClick={() => setReview(key)}>{label}{key === 'pending' && data?.pending ? ` (${data.pending})` : ''}</button>)}
      </div>
      {!data ? <span className="spinner" /> : data.events.length === 0 ? (
        <EmptyState glyph="♚" title={review === 'pending' ? 'Nothing waiting for review' : 'No events here'}>{review === 'pending' ? 'New events from organizers who are not verified show up here.' : ''}</EmptyState>
      ) : (
        <ul className="ev-admin-list">
          {data.events.map(event => (
            <li key={event.id} className="ev-admin-row">
              <span className="ev-mine-thumb"><Poster event={event} /></span>
              <span className="ev-mine-main">
                <b dir="auto">{event.title}</b>
                <span className="muted small">{kindLine(event)} · {event.startsAt ? dateRange(event) : 'No date'} · {placeLine(event)} · {money(event.price, event.currency)}</span>
                <span className="small">
                  by <b>{event.organizer.name}</b> {event.organizer.verified ? <span className="ev-tag-verified"><BadgeCheck size={13} /> Verified</span> : <span className="muted">(not verified)</span>}
                  {' · '}{event.organizer.completed} completed event{event.organizer.completed === 1 ? '' : 's'}
                  {event.autoApproved && <span className="muted"> · went live automatically</span>}
                </span>
                {event.summary && <span className="small" dir="auto">{event.summary}</span>}
                {event.reviewNote && <span className="small ev-review-note">Note: {event.reviewNote}</span>}
              </span>
              <span className="ev-mine-actions">
                <a className="btn btn-sm btn-quiet" href={`/events/${enc(event.slug)}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open page</a>
                {review !== 'approved' && review !== 'draft' && <button className="btn btn-sm btn-primary" onClick={() => act(event, 'approve')}><Check size={14} /> Approve</button>}
                {review === 'pending' && <button className="btn btn-sm" onClick={() => setAsking({ event, action: 'reject' })}><X size={14} /> Reject</button>}
                {review === 'approved' && <button className="btn btn-sm" onClick={() => setAsking({ event, action: 'unpublish' })}><Undo2 size={14} /> Unpublish</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {asking && (
        <NoteDialog
          title={asking.action === 'reject' ? `Send "${asking.event.title}" back` : `Unpublish "${asking.event.title}"`}
          label={asking.action === 'reject' ? 'What should the organizer change? They see this note and get it by email.' : 'Why? The organizer sees this note.'}
          action={asking.action === 'reject' ? 'Send back' : 'Unpublish'} required={asking.action === 'reject'} danger={asking.action === 'unpublish'}
          onClose={() => setAsking(null)} onSubmit={note => act(asking.event, asking.action, note)} />
      )}
    </>
  );
}

function Organizers({ notify }) {
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState(null);
  const [asking, setAsking] = useState(null);
  const load = () => api(`/api/admin/organizers?verified=${filter}&q=${enc(query.trim())}`).then(d => setRows(d.organizers)).catch(e => notify(e.message));
  useEffect(() => { const id = setTimeout(load, query ? 250 : 0); return () => clearTimeout(id); }, [filter, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (org, action, note = '') => {
    try {
      await api(`/api/admin/organizers/${enc(org.id)}/${action}`, { method: 'POST', body: { note } });
      notify({ verify: `${org.name} is verified: their events go live without review.`, unverify: `${org.name} is no longer verified.`, suspend: `${org.name} is suspended and their events are hidden.`, unsuspend: `${org.name} is active again.` }[action]);
      setAsking(null);
      load();
    } catch (e) { notify(e.message); }
  };
  return (
    <>
      <div className="inline-form">
        <div className="segmented" role="tablist">
          {[['', 'All'], ['yes', 'Verified'], ['no', 'Not verified'], ['suspended', 'Suspended']].map(([key, label]) => <button key={key} role="tab" aria-selected={filter === key} className={filter === key ? 'is-on' : ''} onClick={() => setFilter(key)}>{label}</button>)}
        </div>
        <label className="ev-search"><Search size={15} /><input className="input" type="search" placeholder="Name, address or account email" value={query} onChange={e => setQuery(e.target.value)} /></label>
      </div>
      {!rows ? <span className="spinner" /> : rows.length === 0 ? <EmptyState glyph="♟" title="No organizers here" /> : (
        <div className="ev-table-wrap">
          <table className="ev-table">
            <thead><tr><th>Organizer</th><th>Account</th><th>Events</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map(org => (
                <tr key={org.id}>
                  <td><a href={`/organizers/${enc(org.handle)}`} target="_blank" rel="noreferrer"><b dir="auto">{org.name}</b></a><small className="muted">{ORGANIZER_TYPE_LABEL[org.type]} · /{org.handle}</small></td>
                  <td><span dir="auto">{org.accountName}</span><small className="muted" dir="ltr">{org.accountEmail}</small></td>
                  <td>{org.events}<small className="muted">{org.completed} completed</small></td>
                  <td>
                    {org.suspended ? <span className="ev-review is-rejected">Suspended</span> : org.verified ? <span className="ev-tag-verified"><BadgeCheck size={14} /> Verified</span> : <span className="muted">Not verified</span>}
                    {org.verifiedNote && <small className="muted" dir="auto">{org.verifiedNote}</small>}
                  </td>
                  <td className="ev-row-actions">
                    {!org.suspended && !org.verified && <button className="btn btn-sm btn-primary" onClick={() => setAsking({ org, action: 'verify' })}><BadgeCheck size={14} /> Verify</button>}
                    {!org.suspended && org.verified && <button className="btn btn-sm" onClick={() => setAsking({ org, action: 'unverify' })}>Remove badge</button>}
                    {org.suspended ? <button className="btn btn-sm" onClick={() => act(org, 'unsuspend')}>Reactivate</button>
                      : <button className="btn btn-sm btn-quiet" onClick={() => setAsking({ org, action: 'suspend' })}><Ban size={14} /> Suspend</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking && (
        <NoteDialog
          title={{ verify: `Verify ${asking.org.name}`, unverify: `Remove ${asking.org.name}'s badge`, suspend: `Suspend ${asking.org.name}` }[asking.action]}
          label={{ verify: 'How did you confirm who they are? (Only admins see this.)', unverify: 'Why? (Only admins see this.)', suspend: 'Why? Their profile and every event they organize will be hidden. (Only admins see this.)' }[asking.action]}
          action={{ verify: 'Verify', unverify: 'Remove badge', suspend: 'Suspend' }[asking.action]} danger={asking.action !== 'verify'}
          onClose={() => setAsking(null)} onSubmit={note => act(asking.org, asking.action, note)} />
      )}
    </>
  );
}

/** Studio › Events: the review queue for new events, and the organizers (verify, suspend). */
export default function EventsPanel({ notify }) {
  const [view, setView] = useState('queue');
  const [pending, setPending] = useState(0);
  return (
    <div className="studio-panel ev-admin">
      <section className="panel">
        <header className="panel-head">
          <div>
            <h3>Chess events</h3>
            <p className="muted small">Anyone signed in can organize an event. New events wait here until you approve them, except those from verified organizers, which go live at once. Approved events can still be unpublished.</p>
          </div>
          <div className="segmented">
            <button className={view === 'queue' ? 'is-on' : ''} onClick={() => setView('queue')}>Events{pending ? ` (${pending})` : ''}</button>
            <button className={view === 'organizers' ? 'is-on' : ''} onClick={() => setView('organizers')}>Organizers</button>
          </div>
        </header>
        {view === 'queue' ? <EventQueue notify={notify} onCount={setPending} /> : <Organizers notify={notify} />}
      </section>
    </div>
  );
}
