import { useCallback, useEffect, useRef, useState } from 'react';
import { MODES, mergeRecord } from './core.js';
import { adoptGuestRoad, sendRoad, writeRoad } from './store.js';

const same = (a, b) => a?.s === b?.s && a?.a === b?.a;

/**
 * A learner's road through one book: { road, change(fn), send(run) }. Shown at once from this device,
 * then joined with what the account has. `change` returns the new road.
 */
export default function useRoad(bookId, userId) {
  const [road, setRoad] = useState(() => adoptGuestRoad(userId, bookId));
  const ref = useRef(road);
  const alive = useRef(true);
  const change = useCallback(fn => {
    ref.current = fn(ref.current);
    writeRoad(userId, bookId, ref.current);
    if (alive.current) setRoad(ref.current);
    return ref.current;
  }, [bookId, userId]);

  const send = useCallback(async (run = null) => {
    if (!userId) return null;
    const sent = ref.current;
    try {
      const account = await sendRoad(bookId, sent, run);
      change(now => {
        const pending = { ...now.pending };
        for (const key of Object.keys(pending)) if (same(now.results[key], sent.results[key])) delete pending[key];
        const results = { ...now.results };
        for (const [key, record] of Object.entries(account.results)) results[key] = pending[key] ? mergeRecord(record, now.results[key]) : record;
        const runs = { ...now.runs };
        for (const mode of MODES) if (account.runs[mode] && account.runs[mode].best >= (runs[mode]?.best ?? -1)) runs[mode] = account.runs[mode];
        const sendRuns = { ...now.sendRuns };
        if (run && sendRuns[run.mode] && sendRuns[run.mode].best <= run.score) delete sendRuns[run.mode];
        return { results, runs, pending, sendRuns };
      });
      return true;
    } catch {
      // kept on the device and sent the next time the book opens
      if (run) change(now => ((now.sendRuns?.[run.mode]?.best ?? -1) >= run.score ? now : { ...now, sendRuns: { ...now.sendRuns, [run.mode]: { best: run.score, timeline: run.timeline } } }));
      return false;
    }
  }, [bookId, userId, change]);

  useEffect(() => {
    alive.current = true;
    if (userId) {
      (async () => {
        if (!await send()) return;
        for (const [mode, run] of Object.entries(ref.current.sendRuns || {})) await send({ mode, score: run.best, timeline: run.timeline });
      })();
    }
    return () => { alive.current = false; };
  }, [userId, send]);

  return { road, change, send, latest: ref };
}

