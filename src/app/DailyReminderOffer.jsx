import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from './api.js';
import { notificationPermission, turnOnNotifications } from './push.js';
import { t } from '../i18n.js';

const DISMISSED = 'chessarena-daily-offer';
const installed = () => {
  try { return window.matchMedia('(display-mode: standalone)').matches; } catch { return false; }
};

/**
 * On the home page of the app (the Android app, or the site installed on a phone): offers the daily
 * reminder once. Hidden after "Not now", when it is already on, or when notifications are blocked.
 */
export default function DailyReminderOffer({ inApp, notify }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const permission = notificationPermission();
    if (!(inApp || installed()) || ['unsupported', 'denied'].includes(permission)) return;
    try { if (localStorage.getItem(DISMISSED)) return; } catch { /* private mode: still offer */ }
    let live = true;
    api('/api/push/settings').then(s => { if (live) setShow(!(s.daily && permission === 'granted')); }).catch(() => {});
    return () => { live = false; };
  }, [inApp]);
  if (!show) return null;
  const close = () => { try { localStorage.setItem(DISMISSED, '1'); } catch { /* private mode */ } setShow(false); };
  const turnOn = async () => {
    setBusy(true);
    try {
      const { permission } = await turnOnNotifications({ daily: true });
      if (permission === 'granted') notify(t('Daily reminder is on. See you this evening.'));
      else if (permission === 'denied') notify(t('Notifications are blocked. You can allow them in your phone settings.'));
      if (permission !== 'default') close();
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="daily-offer" role="region" aria-label={t('Daily reminder')}>
      <Bell size={20} aria-hidden="true" />
      <div className="daily-offer-text">
        <b>{t('Get a daily chess reminder?')}</b>
        <span>{t('One notification each evening with your puzzle or your next lesson, skipped on days you already studied. On Sundays, a summary of your week.')}</span>
      </div>
      <div className="daily-offer-actions">
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={turnOn}>{t('Turn on')}</button>
        <button className="btn btn-quiet btn-sm" onClick={close}>{t('Not now')}</button>
      </div>
    </div>
  );
}
