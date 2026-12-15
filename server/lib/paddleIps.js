/**
 * The addresses Paddle sends webhooks from, read from Paddle (they can change, so none are written here).
 * An extra guard: the signature is still what proves a webhook is real.
 */
import { BlockList, isIPv4 } from 'node:net';

const HOUR = 3_600_000;
const RETRY = 60_000;

export function createPaddleIps({ url, fetcher = globalThis.fetch, now = () => Date.now() }) {
  let list = null, loadedAt = 0, triedAt = -Infinity, loading = null;

  const load = () => (loading ||= (async () => {
    triedAt = now();
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(3_000) });
      const cidrs = (await response.json())?.data?.ipv4_cidrs;
      if (!response.ok || !Array.isArray(cidrs) || !cidrs.length) throw new Error(`answered ${response.status}`);
      const next = new BlockList();
      for (const cidr of cidrs) { const [address, bits] = cidr.split('/'); next.addSubnet(address, Number(bits ?? 32), 'ipv4'); }
      list = next; loadedAt = now();
    } catch (error) { console.error(`Paddle's webhook addresses could not be read: ${error.message}`); }
    finally { loading = null; }
  })());

  /** true or false, or null when Paddle's list has never been read (answer 503: Paddle sends the event again). */
  return async function allowed(ip) {
    const address = String(ip).replace(/^::ffff:/i, '');
    const known = () => isIPv4(address) && Boolean(list?.check(address, 'ipv4'));
    const mayTry = () => loading || now() - triedAt >= RETRY;
    // refreshed every hour, and at most once a minute for an address not on the list (it may be new)
    if ((!list || now() - loadedAt >= HOUR || !known()) && mayTry()) await load();
    return list ? known() : null;
  };
}
