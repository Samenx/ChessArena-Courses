import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { GOOD_MOMENT, PLAY_PACKAGE, shouldAskRating } from './moments.js';
import { t } from '../i18n.js';

const KEY = 'chessarena-rate';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const write = state => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };

/**
 * In the Android app only: after a good moment, a small card asking for a rating on Google Play.
 * No question first and nothing in return (Google's rules); "Not now" waits 60 days.
 */
export default function RatePrompt({ track }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!read().first) write({ ...read(), first: Date.now() });
    let timer = null;
    const onMoment = () => {
      const state = { ...read(), moments: (read().moments || 0) + 1 };
      write(state);
      // a moment after the celebration, not on top of it
      if (shouldAskRating(state)) timer = setTimeout(() => { write({ ...read(), asked: Date.now() }); setShow(true); track?.('rate_prompt'); }, 2500);
    };
    window.addEventListener(GOOD_MOMENT, onMoment);
    return () => { window.removeEventListener(GOOD_MOMENT, onMoment); clearTimeout(timer); };
  }, [track]);
  if (!show) return null;
  const rate = () => {
    write({ ...read(), done: true });
    track?.('rate_click');
    setShow(false);
    window.open(`https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`, '_blank', 'noopener');
  };
  return (
    <div className="rate-prompt" role="dialog" aria-labelledby="rate-prompt-title">
      <Star size={22} aria-hidden="true" />
      <div className="rate-prompt-text">
        <b id="rate-prompt-title">{t('Rate Chess Arena on Google Play')}</b>
        <span>{t('A short review helps other players find the app.')}</span>
      </div>
      <div className="rate-prompt-actions">
        <button className="btn btn-primary btn-sm" onClick={rate}>{t('Rate the app')}</button>
        <button className="btn btn-quiet btn-sm" onClick={() => setShow(false)}>{t('Not now')}</button>
      </div>
    </div>
  );
}
