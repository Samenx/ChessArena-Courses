import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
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
            <div className="inline-form"><button className="btn btn-sm" onClick={() => setEditing(true)}>{t('Edit')}</button><button className="btn btn-sm btn-quiet" onClick={remove}>{t('Delete')}</button></div>
          </li>
        )}
        {others.map(review => <li key={review.id} className="review"><ReviewBody review={review} /></li>)}
      </ul>
    </section>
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
