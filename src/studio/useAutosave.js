import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n.js';

/**
 * Debounced, serialized autosave.
 * `save(value)` is called at most once at a time; edits made while a save is running
 * are saved right after it. Returns { status, error, flush, markDirty }.
 * status: 'saved' | 'dirty' | 'saving' | 'error'
 */
export function useAutosave(value, save, { delay = 900 } = {}) {
  const [status, setStatus] = useState('saved');
  const [error, setError] = useState('');
  const latest = useRef(value);
  const dirty = useRef(false);
  const running = useRef(null);
  const timer = useRef(null);
  const failures = useRef(0);
  const saveRef = useRef(save);
  saveRef.current = save;
  latest.current = value;

  const run = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current) { await running.current; }
    if (!dirty.current) return true;
    dirty.current = false;
    setStatus('saving');
    const job = (async () => {
      try {
        await saveRef.current(latest.current);
        failures.current = 0;
        setError('');
        setStatus(dirty.current ? 'dirty' : 'saved');
        return true;
      } catch (e) {
        dirty.current = true;
        setError(e.message || t('Could not save.'));
        setStatus('error');
        // Try again on its own: 3 s, 6 s, 12 s … up to a minute, and at once when the connection returns.
        // Only for failures that may pass later (no connection, server trouble), not for rejected content.
        if (e instanceof TypeError || e.status >= 500 || e.status === 429) {
          failures.current += 1;
          timer.current = setTimeout(() => run(), Math.min(60_000, 3000 * 2 ** (failures.current - 1)));
        }
        return false;
      }
    })();
    running.current = job;
    const ok = await job;
    running.current = null;
    if (ok && dirty.current) timer.current = setTimeout(run, delay);
    return ok;
  }, [delay]);

  const markDirty = useCallback(() => {
    dirty.current = true;
    setStatus(s => (s === 'saving' ? s : 'dirty'));
    clearTimeout(timer.current);
    timer.current = setTimeout(run, delay);
  }, [run, delay]);

  // Callers remount per document (React `key`), so unmount is the moment to flush pending edits.
  useEffect(() => () => { clearTimeout(timer.current); if (dirty.current) run(); }, []);

  useEffect(() => {
    const retry = () => { if (dirty.current) { failures.current = 0; run(); } };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [run]);

  useEffect(() => {
    const warn = event => { if (dirty.current || running.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return { status, error, flush: run, markDirty };
}
