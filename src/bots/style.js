/*
 * Play-style scores (0–100) for the overview radar, computed from a bot profile.
 * 50 means "typical"; each score says what it is built from so the page can explain it.
 */
const clamp = v => Math.max(4, Math.min(96, Math.round(v)));
/** A ratio against a typical rate (1 = typical) on a 0–100 scale: 2× → 90, ½× → 10. */
const fromRatio = r => (r == null || !Number.isFinite(r) || r <= 0 ? 50 : clamp(50 + 40 * Math.log2(r)));
const share = (q, keys) => (q?.n ? keys.reduce((s, k) => s + (q[k] || 0), 0) : null);

export function styleScores(p) {
  const tend = p.tendencies || {};
  const avg = list => { const xs = list.filter(x => x != null && Number.isFinite(x)); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
  const attack = fromRatio(avg([tend.check?.ratio, tend.toward?.ratio, tend.capture?.ratio]));
  const risk = fromRatio(avg([tend.sacrifice?.ratio, tend.sacrifice?.ratio, tend.trade?.ratio ? 1 / tend.trade.ratio : null]));
  const tactics = (() => {
    const rows = (p.tactics || []).filter(t => t.motif !== 'pawn_break' && t.motif !== 'pawn_storm');
    const hit = rows.reduce((s, t) => s + t.successful, 0), miss = rows.reduce((s, t) => s + t.missed + t.allowed, 0);
    return hit + miss ? clamp((hit / (hit + miss)) * 100) : 50;
  })();
  const q = p.mistakes?.quality || {};
  const opening = share(q.opening, ['best', 'good']);
  const endgame = share(q.endgame, ['best', 'good']);
  const defence = p.strategy?.defence?.games >= 3 ? p.strategy.defence.saved : share(q.middlegame, ['best', 'good']);
  return [
    { key: 'attack', label: 'Attack', value: attack, hint: 'Checks, captures and moves towards the enemy king' },
    { key: 'risk', label: 'Risk', value: risk, hint: 'Sacrifices and keeping pieces on instead of trading' },
    { key: 'tactics', label: 'Tactics', value: tactics, hint: 'Tactics found versus tactics missed or allowed' },
    { key: 'opening', label: 'Openings', value: opening == null ? 50 : clamp(opening), hint: 'Good moves in the opening' },
    { key: 'endgame', label: 'Endgames', value: endgame == null ? 50 : clamp(endgame), hint: 'Good moves in the endgame' },
    { key: 'defence', label: 'Defence', value: defence == null ? 50 : clamp(defence), hint: 'Games saved from a worse position' },
  ];
}

/** "Aggressive tactician", "Solid positional player", ... a short label for the top of the page. */
export function styleLabel(scores) {
  const by = Object.fromEntries(scores.map(s => [s.key, s.value]));
  if (by.attack >= 62 && by.risk >= 58) return 'Aggressive attacker';
  if (by.attack >= 58) return 'Active, attacking player';
  if (by.risk <= 40 && by.defence >= 55) return 'Solid, careful player';
  if (by.tactics >= 65) return 'Sharp tactician';
  if (by.endgame >= 70) return 'Endgame grinder';
  if (by.opening >= 75) return 'Well-prepared in the opening';
  return 'Balanced player';
}

/** Results as counts and shares. */
export function resultSplit(games) {
  const r = { win: 0, draw: 0, loss: 0 };
  for (const g of games) r[g.result]++;
  const n = games.length || 1;
  return { ...r, total: games.length, winPct: Math.round((r.win / n) * 100), drawPct: Math.round((r.draw / n) * 100), lossPct: Math.round((r.loss / n) * 100) };
}

/** The player's first moves as White and their answers to White's first moves. */
export function firstMoves(repertoire) {
  const white = (repertoire?.white || []).map(n => ({ move: `1.${n.san}`, share: n.share, games: n.games, score: n.score }));
  const black = (repertoire?.black || []).slice(0, 3).map(n => ({
    against: `1.${n.san}`, games: n.games,
    replies: (n.children || []).map(c => ({ move: `1…${c.san}`, share: c.share, games: c.games, score: c.score })),
  }));
  return { white, black };
}
