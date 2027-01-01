import React from 'react';
import { Facebook, Instagram, Mail, MapPin, MessageCircle, Phone, Youtube } from 'lucide-react';
import { FOOTER_LINKS, SOCIAL_NETWORKS, telHref } from '../branding/site.js';
import { t } from '../i18n.js';

const TikTok = props => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" {...props}><path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5 2.6 2.6 0 0 1-2.6-2.6 2.6 2.6 0 0 1 3.37-2.48V9.66a5.73 5.73 0 0 0-.77-.05 5.69 5.69 0 0 0-5.69 5.69A5.69 5.69 0 0 0 9.86 21a5.69 5.69 0 0 0 5.69-5.69V9.01a7.33 7.33 0 0 0 4.29 1.38V7.3a4.3 4.3 0 0 1-3.24-1.48Z" /></svg>
);
const XLogo = props => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true" {...props}><path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.36 5.77L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z" /></svg>
);
const LEGAL_LABELS = { terms: 'Terms of Service', privacy: 'Privacy Policy', refunds: 'Refund Policy' };
const ICONS = { facebook: Facebook, instagram: Instagram, youtube: Youtube, tiktok: TikTok, x: XLogo, whatsapp: MessageCircle };

/** The site footer: about, link columns, contact details and social links. Edited in Site settings. */
export default function SiteFooter({ footer, brand, user, go, onReport, support, hasImage = false, preview = false, showPartners = false }) {
  const socials = Object.keys(SOCIAL_NETWORKS).filter(key => footer.socials?.[key]);
  const email = footer.email || support?.email || '';
  const year = new Date().getFullYear();
  const follow = link => {
    if (preview) return;
    if (link === 'report') onReport?.();
    else go?.(link);
  };
  const visible = link => !(user && (link === 'signin' || link === 'signup'));
  const hasContact = footer.phone || email || footer.address;

  return (
    <footer className={`site-foot ${hasImage ? 'has-image' : ''}`} aria-label={t('Footer')}>
      <div className="site-foot-inner">
        <div className="foot-brand">
          <span className="foot-logo">
            {brand.logoUrl ? <img src={brand.logoUrl} alt="" /> : <span className="brand-mark" aria-hidden="true" />}
            <b>{brand.name}</b>
          </span>
          {footer.about && <p dir="auto">{t(footer.about)}</p>}
          {socials.length > 0 && (
            <div className="foot-socials" aria-label={t('Follow us')}>
              {socials.map(key => {
                const Icon = ICONS[key];
                return (
                  <a key={key} href={footer.socials[key]} target="_blank" rel="noopener noreferrer" className="foot-social" aria-label={SOCIAL_NETWORKS[key].label} title={SOCIAL_NETWORKS[key].label} tabIndex={preview ? -1 : undefined}>
                    <Icon size={18} />
                  </a>
                );
              })}
            </div>
          )}
        </div>

        {footer.columns.filter(column => column.links.some(visible)).map((column, i) => (
          <nav key={i} className="foot-col" aria-label={column.title ? t(column.title) : undefined}>
            {column.title && <h4>{t(column.title)}</h4>}
            <ul>
              {column.links.filter(visible).map(link => (
                <li key={link}><button className="link-quiet" onClick={() => follow(link)}>{t(FOOTER_LINKS[link])}</button></li>
              ))}
            </ul>
          </nav>
        ))}

        {hasContact && (
          <div className="foot-col foot-contact">
            <h4>{t('Contact us')}</h4>
            <ul>
              {footer.phone && <li><a href={telHref(footer.phone)} dir="ltr"><Phone size={15} /> {footer.phone}</a></li>}
              {email && <li><a href={`mailto:${email}`} dir="ltr"><Mail size={15} /> {email}</a></li>}
              {footer.address && <li><span dir="auto"><MapPin size={15} /> {footer.address}</span></li>}
            </ul>
          </div>
        )}
      </div>
      <div className="foot-bottom">
        <span>{footer.copyright || `© ${year} ${brand.name}. ${t('All rights reserved.')}`}</span>
        {/* Always shown: the legal pages must stay reachable whatever the footer settings say. */}
        <nav className="foot-legal" aria-label={t('Legal')}>
          <button className="link-quiet" onClick={() => follow('teach')} tabIndex={preview ? -1 : undefined}>{t('Teach on Chess Arena')}</button>
          {showPartners && <button className="link-quiet" onClick={() => follow('partners')}>{t('Our partners')}</button>}
          {['terms', 'privacy', 'refunds'].map(link => (
            <button key={link} className="link-quiet" onClick={() => follow(link)} tabIndex={preview ? -1 : undefined}>{t(LEGAL_LABELS[link])}</button>
          ))}
        </nav>
      </div>
    </footer>
  );
}
