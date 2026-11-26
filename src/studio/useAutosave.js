import { useCallback, useEffect, useRef, useState } from 'react';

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
        setError('');
        setStatus(dirty.current ? 'dirty' : 'saved');
        return true;
      } catch (e) {
        dirty.current = true;
        setError(e.message || 'Could not save.');
        setStatus('error');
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
    const warn = event => { if (dirty.current || running.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return { status, error, flush: run, markDirty };
}
