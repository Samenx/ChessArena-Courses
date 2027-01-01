import React, { useEffect, useState } from 'react';
import { Copy, Download, MessageCircle } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { bookAddress, bookPicture, shareText } from '../commerce/shareBook.js';
import { shareLink } from '../commerce/whatsapp.js';
import { t } from '../i18n.js';

const WORDS = { en: 'Scan the code to open the book', ar: 'امسح الرمز لفتح الكتاب' };

/** How the book does, in five numbers. */
export function BookNumbers({ book }) {
  const [numbers, setNumbers] = useState(null);
  useEffect(() => { let on = true; api(`/api/books/${enc(book.id)}/numbers`).then(data => on && setNumbers(data), () => {}); return () => { on = false; }; }, [book.id]);
  if (!numbers) return null;
  const rows = [['People who opened its page', numbers.visitors], ['Tried a free lesson', numbers.tried], ...(Number(book.price) > 0 ? [['Asked to buy it', numbers.asked]] : []), ['Students who have it', numbers.students], ['Finished it', numbers.finished]];
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('The book so far')}</h3><p className="muted small">{t('Your own visits are not counted.')}</p></div></header>
      <dl className="book-numbers">{rows.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value.toLocaleString('en')}</dd></div>)}</dl>
    </section>
  );
}

/** Words and a picture, ready to post or send. */
export default function ShareBook({ book, notify }) {
  const language = book.language === 'ar' ? 'ar' : 'en';
  const url = bookAddress(window.location.origin, book);
  const [text, setText] = useState(() => shareText({ title: book.title, free: !(Number(book.price) > 0), hasSample: (book.lessons || []).some(lesson => lesson.isPreview), url }, language));
  const [picture, setPicture] = useState('');
  useEffect(() => {
    let on = true, made = '';
    bookPicture({ book, author: book.teacher?.name || book.author, url, language, words: WORDS[language] }).then(blob => { made = URL.createObjectURL(blob); if (on) setPicture(made); else URL.revokeObjectURL(made); }, () => {});
    return () => { on = false; if (made) URL.revokeObjectURL(made); };
  }, [book.id, book.title, book.coverImage]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = () => navigator.clipboard.writeText(text).then(() => notify(t('Text copied.')), () => notify(t('The text could not be copied. Select it and copy it.')));
  return (
    <section className="panel share-book">
      <header className="panel-head"><div><h3>{t('Share the book')}</h3><p className="muted small">{t('Send the text to your students, and post the picture. The code in it opens the book.')}</p></div></header>
      <div className="share-book-body">
        {picture && <img src={picture} alt={t('The picture to share: the book and a code that opens it')} />}
        <div className="stack">
          <label className="field"><span className="field-label">{t('Text')}</span><textarea className="input" dir="auto" rows={6} value={text} onChange={e => setText(e.target.value)} /></label>
          <span className="inline-form">
            <a className="btn btn-primary" href={shareLink(text)} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} aria-hidden="true" /> {t('Send on WhatsApp')}</a>
            <button type="button" className="btn" onClick={copy}><Copy size={15} aria-hidden="true" /> {t('Copy the text')}</button>
            {picture && <a className="btn" href={picture} download="chess-arena-book.png"><Download size={15} aria-hidden="true" /> {t('Save the picture')}</a>}
          </span>
        </div>
      </div>
    </section>
  );
}
