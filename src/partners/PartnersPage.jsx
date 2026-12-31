import React, { useEffect, useState } from 'react';
import { ExternalLink, EyeOff } from 'lucide-react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import { PALETTE, Piece } from '../puzzles/Art.jsx';
import { EmptyState } from '../ui/common.jsx';
import { posterFor } from './core.js';

/** The partner's poster: a chess piece on its own colour, with their image on a white card in front of it. */
function Poster({ partner, index }) {
  const { piece, color } = posterFor(index);
  const [field, deep] = PALETTE[color];
  return (
    <div className={`pt-poster ${partner.image ? 'has-image' : ''}`} style={{ '--pt-field': field, '--pt-deep': deep }} aria-hidden="true">
      <Piece name={piece} className="pt-piece" />
      {partner.image && <span className="pt-image"><img src={partner.image} alt="" loading="lazy" draggable={false} /></span>}
    </div>
  );
}

function Partner({ partner, index, language }) {
  const about = (language === 'ar' && partner.infoAr) || partner.info || partner.infoAr;
  return (
    <li className="pt-item">
      <Poster partner={partner} index={index} />
      <div className="pt-text">
        <h2 dir="auto">{partner.name}</h2>
        {about && <p dir="auto">{about}</p>}
        {partner.link && (
          <a className="btn" href={partner.link} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} aria-hidden="true" /> {t('Visit website')}<span className="sr-only"> {partner.name} {t('(opens in a new tab)')}</span>
          </a>
        )}
      </div>
    </li>
  );
}

/** Our partners: everyone at once, each with a poster of their own. An odd one out goes first, across the page. */
export default function PartnersPage({ language }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api('/api/partners').then(setData).catch(e => setError(e.message)); };
  useEffect(load, []);
  if (error) return <div className="page"><EmptyState page glyph="♞" title={t('The partners could not be loaded')} action={<button className="btn" onClick={load}>{t('Try again')}</button>}>{error}</EmptyState></div>;
  if (!data) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  return (
    <div className="page pt-page">
      {!data.visible && <p className="callout callout-hint pt-hidden"><EyeOff size={16} aria-hidden="true" /> {t('Only admins can see this page. To show it to everyone, open Studio, then Site settings, then Partners.')}</p>}
      <header className="pt-head">
        <h1>{t('Our partners')}</h1>
        <p>{t('The people and organizations that work with Chess Arena.')}</p>
      </header>
      {data.items.length
        ? <ul className={`pt-list ${data.items.length % 2 ? 'is-odd' : ''}`}>{data.items.map((partner, index) => <Partner key={partner.id} partner={partner} index={index} language={language} />)}</ul>
        : <EmptyState glyph="♞" title={t('No partners yet')}>{t('Partners will appear here as soon as they are added.')}</EmptyState>}
    </div>
  );
}
