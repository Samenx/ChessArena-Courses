import React from 'react';
import { legalDocument } from './legal.js';
import { t } from '../i18n.js';

/** Terms of Service, Privacy Policy or Refund Policy, in the visitor's language. */
export default function LegalPage({ view, language, brand, support, footer, go }) {
  const contact = support?.email || footer?.email || '';
  const doc = legalDocument(view, { language, brand: brand?.name || 'Chess Arena', contact });
  if (!doc) return null;
  return (
    <div className="page page-narrow legal-page">
      <header className="page-head">
        <div>
          <h1>{doc.title}</h1>
          <p className="muted small">{t('Last updated')}: <time dateTime={doc.updated} dir="ltr">{doc.updated}</time></p>
          <p className="lede">{doc.intro}</p>
        </div>
      </header>
      {doc.sections.map(section => (
        <section key={section.heading} className="legal-section">
          <h2>{section.heading}</h2>
          {section.paragraphs.map((text, i) => <p key={i}>{text}</p>)}
        </section>
      ))}
      <nav className="legal-links" aria-label={t('Legal')}>
        {['terms', 'privacy', 'refunds'].filter(other => other !== view).map(other => (
          <button key={other} className="link-quiet" onClick={() => go(other)}>{legalDocument(other, { language }).title}</button>
        ))}
      </nav>
    </div>
  );
}
