/*
 * The bot build, off the page: a dedicated worker runs the whole analysis (src/botcore/build.js) with
 * its own Stockfish engines, so the page never freezes, however many games there are, and if the
 * device runs short of memory only this worker stops, not the tab. builder.js talks to it.
 *
 *   page → { type: 'start', versionId, games, tier, book: [...keys], engines }   page → { type: 'stop' }
 *   worker → { type: 'progress', stage, progress } | { type: 'resumed', count } | { type: 'done', result } | { type: 'error', message }
 */
import { runBuild } from '../botcore/build.js';
import { BrowserEnginePool } from '../engine/pool.js';
import { openBuildStore } from './buildStore.js';

let controller = null;

self.onmessage = async ({ data }) => {
  if (data?.type === 'stop') { controller?.abort(); return; }
  if (data?.type !== 'start') return;
  controller = new AbortController();
  const engines = new BrowserEnginePool(Math.max(1, data.engines || 1));
  let store = null;
  try {
    store = await openBuildStore(data.versionId);
    if (store.resumed) self.postMessage({ type: 'resumed', count: store.resumed });
    const result = await runBuild({
      games: data.games,
      tier: data.tier,
      book: new Set(data.book || []),
      store,
      engines,
      signal: controller.signal,
      onProgress: (stage, progress) => self.postMessage({ type: 'progress', stage, progress }),
    });
    await store.flush();
    self.postMessage({ type: 'done', result });
  } catch (error) {
    await store?.flush();
    self.postMessage({ type: 'error', message: error?.message || String(error) });
  } finally {
    engines.close();
  }
};
