import React from 'react';
import { t } from '../i18n.js';
import { EmptyState } from './common.jsx';

const KEY = 'ca-reloaded-at';

/**
 * After a deploy, a tab that was already open asks for script files that no longer exist. One reload
 * gets the new version; a second failure within a minute is a real problem, so the message shows instead.
 */
export function reloadForNewVersion() {
  window.addEventListener('vite:preloadError', event => {
    let last = 0;
    try { last = Number(sessionStorage.getItem(KEY)) || 0; } catch { return; }
    if (!navigator.onLine || Date.now() - last < 60_000) return;
    event.preventDefault();
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch { return; }
    window.location.reload();
  });
}

/** Keeps one broken page from blanking the whole site. Moving to another page (`resetKey`) tries again. */
export default class ErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error('This page stopped working:', error); }
  componentDidUpdate(before) { if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page">
        <EmptyState page glyph="♚" title={t('This page stopped working')} action={<button className="btn btn-primary" onClick={() => window.location.reload()}>{t('Reload the page')}</button>}>
          {t('Your progress is saved. Reload the page to continue.')}
        </EmptyState>
      </div>
    );
  }
}
