import React, { useEffect, useState } from 'react';
import { Flag, Star } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t, tn } from '../i18n.js';
import Avatar from '../ui/Avatar.jsx';

/** Five stars, filled to `value` (read-only). */
export function Stars({ value = 0, size = 14 }) {
  return (
    <span className="stars" role="img" aria-label={t('{n} out of 5 stars', { n: value })}>
      {[1, 2, 3, 4, 5].map(n => <Star key={n} size={size} className={n <= Math.round(value) ? 'is-on' : ''} aria-hidden="true" />)}
    </span>
  );
}

function StarInput({ value, onChange }) {
  const [hover, setHover] = useState(0);
  return (
    <span className="stars stars-input" role="radiogroup" aria-label={t('Your rating')} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={tn(n, '{n} star', '{n} stars')}
          className={n <= (hover || value) ? 'is-on' : ''} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}>
          <Star size={22} aria-hidden="true" />
        </button>
      ))}
    </span>
  );
}

/** Ratings summary, the learner's own review form, and other learners' reviews. */
export default function Reviews({ book, notify, onChange }) {
  const [data, setData] = useState(null);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => api(`/api/books/${enc(book.id)}/reviews`).then(next => {
    setData(next);
    const mine = next.reviews.find(review => review.mine);
    setRating(mine?.rating || 0);
    setText(mine?.body || '');
  }).catch(() => setData({ average: 0, count: 0, reviews: [], canReview: false, histogram: {} }));
  useEffect(() => { load(); }, [book.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return null;
  const mine = data.reviews.find(review => review.mine);
  const others = data.reviews.filter(review => !review.mine);
  if (!data.count && !data.canReview) return null;

  const save = async event => {
    event.preventDefault();
    if (!rating) { notify(t('Choose a rating from 1 to 5 stars.')); return; }
    setBusy(true);
    try { await api(`/api/books/${enc(book.id)}/reviews`, { method: 'PUT', body: { rating, body: text } }); setEditing(false); notify(t('Thank you for your review.')); await load(); onChange?.(); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(t('Delete your review?'))) return;
    try { await api(`/api/books/${enc(book.id)}/reviews`, { method: 'DELETE' }); setRating(0); setText(''); await load(); onChange?.(); } catch (e) { notify(e.message); }
  };

  return (
    <section className="contents reviews" id="reviews">
      <header className="section-head"><h2>{t('Learner reviews')}</h2></header>
      {data.count > 0 && (
        <div className="review-summary">
          <div className="review-score"><b>{data.average.toFixed(1)}</b><Stars value={data.average} size={16} /><span className="muted small">{tn(data.count, '{n} rating', '{n} ratings')}</span></div>
          <ul className="review-bars" aria-label={t('Ratings by stars')}>
            {[5, 4, 3, 2, 1].map(n => {
              const count = Number(data.histogram?.[n] || 0);
              return <li key={n}><span className="small">{n}</span><span className="bar"><span style={{ width: `${data.count ? (count / data.count) * 100 : 0}%` }} /></span><span className="small muted">{count}</span></li>;
            })}
          </ul>
        </div>
      )}

      {data.canReview && (!mine || editing) && (
        <form className="review-form" onSubmit={save}>
          <span className="field-label">{mine ? t('Edit your review') : t('How was this course?')}</span>
          <StarInput value={rating} onChange={setRating} />
          <textarea className="input textarea" rows={3} maxLength={2000} dir="auto" value={text} onChange={event => setText(event.target.value)} placeholder={t('What helped you most? Who would you recommend it to? (optional)')} />
          <div className="inline-form">
            <button className="btn btn-primary" disabled={busy || !rating}>{t('Publish review')}</button>
            {editing && <button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>{t('Cancel')}</button>}
          </div>
        </form>
      )}

      <ul className="review-list">
        {mine && !editing && (
          <li className="review is-mine">
            <ReviewBody review={mine} />
            <Answer review={mine} />
            {mine.hidden && <p className="muted small">{t('Other learners reported this review, so it is hidden until we check it. Editing it does not show it again.')}</p>}
            <div className="inline-form"><button className="btn btn-sm" onClick={() => setEditing(true)}>{t('Edit')}</button><button className="btn btn-sm btn-quiet" onClick={remove}>{t('Delete')}</button></div>
          </li>
        )}
        {others.map(review => (
          <li key={review.id} className="review">
            <ReviewBody review={review} />
            <Answer book={book} review={review} canReply={data.canReply} notify={notify} onDone={load} />
            {(data.canReport || data.canModerate) && <ReviewActions book={book} review={review} canModerate={data.canModerate} notify={notify} onDone={load} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The instructor's answer under a review; they write it here. */
function Answer({ book, review, canReply = false, notify, onDone }) {
  const [text, setText] = useState(null); // null: not writing
  const [busy, setBusy] = useState(false);
  const save = async reply => {
    setBusy(true);
    try { await api(`/api/books/${enc(book.id)}/reviews/${enc(review.id)}/reply`, { method: 'PUT', body: { reply } }); setText(null); notify(reply ? t('Your answer is on the page.') : t('Your answer is deleted.')); await onDone(); } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  if (text !== null) {
    return (
      <form className="review-answer" onSubmit={e => { e.preventDefault(); save(text.trim()); }}>
        <label className="field"><span className="field-label">{t('Your answer')}</span><textarea className="input textarea" rows={3} maxLength={1000} dir="auto" autoFocus value={text} onChange={e => setText(e.target.value)} /></label>
        <span className="inline-form"><button className="btn btn-sm btn-primary" disabled={busy || !text.trim()}>{t('Publish the answer')}</button><button type="button" className="btn btn-sm btn-quiet" onClick={() => setText(null)}>{t('Cancel')}</button></span>
      </form>
    );
  }
  if (!review.reply) return canReply ? <button type="button" className="link small" onClick={() => setText('')}>{t('Answer')}</button> : null;
  return (
    <div className="review-answer">
      <b>{t('The instructor’s answer')}</b><p className="review-text" dir="auto">{review.reply}</p>
      {canReply && <span className="inline-form"><button type="button" className="link small" onClick={() => setText(review.reply)}>{t('Edit')}</button><button type="button" className="link small" disabled={busy} onClick={() => window.confirm(t('Delete your answer?')) && save('')}>{t('Delete')}</button></span>}
    </div>
  );
}

const REASONS = [['spam', 'Spam or advertising'], ['offensive', 'Rude or offensive'], ['off_topic', 'Not about this course'], ['other', 'Something else']];

/** Report a review (any signed-in learner), or hide it (admins). */
function ReviewActions({ book, review, canModerate, notify, onDone }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('spam');
  const [reported, setReported] = useState(review.reported);
  const send = async () => {
    try { await api(`/api/books/${enc(book.id)}/reviews/${enc(review.id)}/report`, { method: 'POST', body: { reason } }); setReported(true); setOpen(false); notify(t('Thank you. We will look at this review.')); }
    catch (e) { notify(e.message); }
  };
  const hide = async () => {
    try { await api(`/api/admin/reviews/${enc(review.id)}/hide`, { method: 'POST' }); notify(t('Review hidden.')); onDone(); } catch (e) { notify(e.message); }
  };
  return (
    <div className="review-actions">
      {reported ? <span className="muted small"><Flag size={12} aria-hidden="true" /> {t('Reported')}</span>
        : open ? (
          <div className="inline-form">
            <select className="input input-sm" value={reason} onChange={e => setReason(e.target.value)} aria-label={t('Why are you reporting this review?')}>
              {REASONS.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
            <button className="btn btn-sm" onClick={send}>{t('Send report')}</button>
            <button className="btn btn-sm btn-quiet" onClick={() => setOpen(false)}>{t('Cancel')}</button>
          </div>
        ) : <button className="link small" onClick={() => setOpen(true)}><Flag size={12} aria-hidden="true" /> {t('Report')}</button>}
      {canModerate && <button className="link small" onClick={hide}>{t('Hide review')}</button>}
    </div>
  );
}

function ReviewBody({ review }) {
  return (
    <>
      <div className="review-head">
        <Avatar avatar={review.avatar} seed={review.name} size={32} />
        <div><b>{review.mine ? t('Your review') : review.name}</b><span className="review-meta"><Stars value={review.rating} size={12} /> <span className="muted small">{new Date(review.updatedAt).toLocaleDateString()}</span></span></div>
      </div>
      {review.body && <p className="review-text" dir="auto">{review.body}</p>}
    </>
  );
}
