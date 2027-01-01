import React, { useEffect, useState } from 'react';
import { BadgeCheck, UserRound } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { booksByInstructor } from '../courses/editions.js';
import { BookCard } from '../store/pages.jsx';
import { Stars } from '../store/Reviews.jsx';
import { EmptyState } from '../ui/common.jsx';
import Prose from '../ui/Prose.jsx';
import { t, tn } from '../i18n.js';

/** "Verified coach", given by an admin who knows who they are. */
export const VerifiedMark = ({ size = 18 }) => <span className="teacher-verified"><BadgeCheck size={size} aria-hidden="true" /> {t('Verified coach')}</span>;

/** /instructors/<handle>: who teaches, and everything they have published. */
export default function InstructorPage({ handle, books, language, openBook, go, setTitle }) {
  const [person, setPerson] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    setPerson(null); setError('');
    api(`/api/instructors/${enc(handle)}`).then(data => { if (on) { setPerson(data); setTitle(data.name); } }, e => on && setError(e.status === 404 ? 'missing' : e.message));
    return () => { on = false; };
  }, [handle]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <div className="page"><EmptyState page title={error === 'missing' ? t('There is no instructor at this address') : t('This page could not be opened')} action={<button className="btn" onClick={() => go('store')}>{t('See all courses')}</button>}>{error === 'missing' ? t('The address may have changed. Look for their book among the courses.') : error}</EmptyState></div>;
  if (!person) return <div className="page"><div className="loading"><span className="spinner" /></div></div>;
  const own = booksByInstructor(person.handle, books, language);
  const ratings = own.reduce((sum, book) => sum + book.reviews, 0);
  const average = ratings ? own.reduce((sum, book) => sum + (book.rating || 0) * book.reviews, 0) / ratings : 0;
  return (
    <div className="page teacher-page">
      <header className={person.photo ? 'teacher-head' : 'teacher-head no-photo'}>
        {person.photo ? <img className="teacher-portrait" src={person.photo} alt="" /> : <span className="teacher-portrait" aria-hidden="true"><UserRound size={56} /></span>}
        <div className="teacher-facts">
          <h1><bdi>{person.name}</bdi></h1>
          {person.title && <p className="teacher-role"><bdi>{person.title}</bdi></p>}
          {person.verified && <VerifiedMark />}
          {ratings > 0 && <p className="rating-line"><Stars value={average} /> <b>{average.toFixed(1)}</b> <span className="muted">({tn(ratings, '{n} rating', '{n} ratings')})</span></p>}
          {person.bio && <div className="teacher-bio"><Prose text={person.bio} /></div>}
        </div>
      </header>
      <section className="contents">
        <header className="section-head"><h2>{t('Books')}</h2></header>
        <div className="book-grid">{own.map(book => <BookCard key={book.id} book={book} onOpen={openBook} />)}</div>
      </section>
    </div>
  );
}
