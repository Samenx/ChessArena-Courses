import React from 'react';
import { t } from '../i18n.js';

/** "By continuing you agree to …" with links to the legal pages. They open in a new tab so a form is not lost. */
export default function Agreement({ refunds = false }) {
  const link = (href, label) => <a href={href} target="_blank" rel="noopener">{t(label)}</a>;
  return (
    <p className="muted small agreement">
      {t('By continuing you agree to our')} {link('/terms', 'Terms of Service')}
      {refunds ? <>{t(', ')}{link('/privacy', 'Privacy Policy')} {t('and')} {link('/refunds', 'Refund Policy')}</> : <> {t('and')} {link('/privacy', 'Privacy Policy')}</>}.
    </p>
  );
}
