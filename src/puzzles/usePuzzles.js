import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../app/api.js';

let remembered = null; // the last overview, shown at once when the page is opened again

/**
 * The Puzzles page's data: { state, total, categories, me, rematches, next, settle }. `me` is null for visitors,
 * who can look around but not play: a rating lives in an account.
 */
export default function usePuzzles(user) {
  const [data, setData] = useState(() => (remembered?.user === (user?.id || null) ? remembered.data : null));
  const [state, setState] = useState(data ? 'ready' : 'loading');
  const unsent = useRef([]); // results the server has not answered yet
  const seen = useRef([]);
  const update = useCallback(change => setData(old => { const now = { ...old, ...change }; remembered = { user: user?.id || null, data: now }; return now; }), [user?.id]);

  const load = useCallback(async () => {
    try { update(await api('/api/puzzles')); setState('ready'); } catch { setState(old => (old === 'ready' ? old : 'error')); }
  }, [update]);
  useEffect(() => { load(); }, [load]);

  const send = useCallback(async () => {
    while (unsent.current.length) {
      const item = unsent.current[0];
      const answer = await api(`/api/puzzles/${item.id}/result`, { method: 'POST', body: { result: item.result, called: item.called } });
      unsent.current.shift();
      update({ me: answer.me, rematches: answer.rematches });
      item.done(answer);
    }
  }, [update]);

  /** Scores one puzzle. Resolves to { delta, returned }, or null when the server could not be reached (it is sent again later). */
  const settle = useCallback((puzzle, result, called) => new Promise(resolve => {
    unsent.current.push({ id: puzzle.id, result, called, done: resolve });
    send().catch(() => resolve(null));
  }), [send]);

  /** The next puzzle: { puzzle, rematch?, replay? }. `theme` null means any category, `mode: 'rematch'` only lost ones. */
  const next = useCallback(async ({ theme = null, mode = null, language }) => {
    await send();
    const answer = await api('/api/puzzles/next', { method: 'POST', body: { theme, language, seen: seen.current, last: seen.current.at(-1), ...(mode ? { mode } : {}) } });
    if (answer.puzzle) seen.current.push(answer.puzzle.id);
    return answer;
  }, [send]);

  return { state, total: 0, categories: [], me: null, rematches: null, ...data, reload: load, next, settle };
}
