/*
 * The readable player profile. Every finding carries its sample size so the page can show how
 * much evidence stands behind it. Nothing here drives move choice; the model does that.
 */
import { replayGame, pgnHeaders } from './pgn.js';

const TREE_PLIES = 10;
const MOTIFS = ['knight_fork', 'fork', 'pin', 'discovered_attack', 'discovered_check', 'sacrifice', 'piece_sac', 'greek_gift', 'f7_strike', 'back_rank', 'exchange_sac', 'pawn_break', 'pawn_storm', 'zwischenzug'];
const TRAITS = ['check', 'capture', 'sacrifice', 'trade', 'toward', 'retreat', 'pawn', 'castle'];
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const avg = (sum, n) => (n ? Math.round(sum / n) : null);
const score = g => (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0);

function openingName(pgn) {
  const h = pgnHeaders(pgn);
  if (h.Opening && h.Opening !== '?') return { family: h.Opening.split(':')[0].trim(), name: h.Opening };
  if (h.ECOUrl) {
    const slug = decodeURIComponent(h.ECOUrl.split('/').pop() || '').replace(/-\d.*$/, '');
    const words = slug.split('-').filter(Boolean);
    const stop = words.findIndex(w => /^(Defense|Defence|Game|Opening|Gambit|Attack|System)$/i.test(w));
    return { family: words.slice(0, stop >= 0 ? stop + 1 : Math.min(3, words.length)).join(' '), name: words.join(' ') };
  }
  return { family: h.ECO ? `ECO ${h.ECO}` : 'Unknown', name: h.ECO || 'Unknown' };
}

function addToTree(root, sans, game) {
  let node = root;
  node.n++;
  for (const san of sans.slice(0, TREE_PLIES)) {
    node.children[san] ||= { n: 0, score: 0, children: {} };
    node = node.children[san];
    node.n++;
    node.score += score(game);
  }
}

/** Plain nested lists, keeping branches seen at least twice (or the main move at each level). */
function prune(node, depth = 0) {
  const kids = Object.entries(node.children).sort((a, b) => b[1].n - a[1].n);
  return kids.filter(([, k], i) => k.n >= 2 || (i === 0 && depth < 2)).slice(0, 6).map(([san, k]) => ({
    san, games: k.n, share: pct(k.n, node.n), score: pct(k.score, k.n), children: depth + 1 < TREE_PLIES ? prune(k, depth + 1) : [],
  }));
}

function traitRates(rows, pick) {
  const out = {};
  for (const t of TRAITS) {
    let player = 0, engine = 0, n = 0;
    for (const d of rows) {
      const best = d.candidates?.find(c => c.rank === 1);
      if (!d.played || !best) continue;
      n++;
      if (pick(d.played.facts, t)) player++;
      if (pick(best.facts, t)) engine++;
    }
    out[t] = { n, player: pct(player, n), engine: pct(engine, n), ratio: engine ? Math.round((player / engine) * 100) / 100 : null };
  }
  return out;
}

function styleRow(key, rows) {
  const analysed = rows.filter(d => d.played);
  const n = analysed.length;
  const rate = test => pct(analysed.filter(test).length, n);
  return {
    key, n,
    capture: rate(d => d.played.facts.capture), check: rate(d => d.played.facts.check), sacrifice: rate(d => d.played.facts.sacrifice),
    trade: rate(d => d.played.facts.trade), toward: rate(d => d.played.facts.toward), retreat: rate(d => d.played.facts.retreat),
    engineBest: rate(d => d.played.rank === 1),
    averageLoss: avg(analysed.reduce((s, d) => s + (d.cpLoss || 0), 0), n),
    blunders: rate(d => d.tags?.includes('q:blunder')),
  };
}

export function buildProfile({ games, decisions, gameById }) {
  const sans = new Map();
  for (const g of games) { try { sans.set(g.id, replayGame(g.pgn).map(m => m.san)); } catch { sans.set(g.id, []); } }
  const colorOf = d => gameById.get(d.gameId)?.playerColor;

  // ------------------------------------------------------------ summary
  const results = { win: 0, draw: 0, loss: 0 }, timeClasses = {}, ratings = {};
  for (const g of games) {
    results[g.result]++;
    timeClasses[g.timeClass] = (timeClasses[g.timeClass] || 0) + 1;
    if (g.playerRating) { const r = (ratings[g.timeClass] ||= { sum: 0, n: 0, latest: null, latestAt: '' }); r.sum += g.playerRating; r.n++; if (String(g.playedAt || '') >= r.latestAt) { r.latest = g.playerRating; r.latestAt = String(g.playedAt || ''); } }
  }
  const dates = games.map(g => g.playedAt).filter(Boolean).sort();
  const summary = {
    games: games.length, decisions: decisions.length, results, timeClasses,
    ratings: Object.fromEntries(Object.entries(ratings).map(([k, r]) => [k, { average: Math.round(r.sum / r.n), latest: r.latest, games: r.n }])),
    colors: { w: games.filter(g => g.playerColor === 'w').length, b: games.filter(g => g.playerColor === 'b').length },
    from: dates[0] || null, to: dates[dates.length - 1] || null,
    train: games.filter(g => g.split === 'train').length, test: games.filter(g => g.split === 'test').length,
  };

  // ------------------------------------------------------------ openings
  const trees = { w: { n: 0, children: {} }, b: { n: 0, children: {} } };
  const families = new Map();
  for (const g of games) {
    addToTree(trees[g.playerColor], sans.get(g.id) || [], g);
    const { family } = openingName(g.pgn);
    const key = `${g.playerColor}|${family}`;
    const f = families.get(key) || { color: g.playerColor, name: family, games: 0, score: 0 };
    f.games++; f.score += score(g); families.set(key, f);
  }
  const openings = [...families.values()].sort((a, b) => b.games - a.games).map(f => ({ ...f, score: pct(f.score, f.games) }));
  const openingMoves = decisions.filter(d => d.phase === 'opening' && d.played);
  const repertoire = {
    white: prune(trees.w), black: prune(trees.b), openings,
    outsideEngineTop: { n: openingMoves.length, share: pct(openingMoves.filter(d => d.played.rank == null || d.played.rank > 3).length, openingMoves.length) },
    dubious: { n: openingMoves.length, share: pct(openingMoves.filter(d => (d.cpLoss || 0) >= 60).length, openingMoves.length) },
  };

  // ------------------------------------------------------------ traps: repeated, objectively dubious choices
  const byChoice = new Map();
  for (const d of decisions) {
    if (!d.played || d.ply > 40) continue;
    const key = `${d.posKey}|${d.uci}`;
    const t = byChoice.get(key) || { games: new Set(), loss: 0, n: 0, d, replies: {}, score: 0 };
    if (!t.games.has(d.gameId)) { t.score += score(gameById.get(d.gameId)); }
    t.games.add(d.gameId); t.loss += d.cpLoss || 0; t.n++;
    const reply = sans.get(d.gameId)?.[d.ply + 1];
    if (reply) t.replies[reply] = (t.replies[reply] || 0) + 1;
    byChoice.set(key, t);
  }
  const traps = [...byChoice.values()].filter(t => t.games.size >= 2 && t.loss / t.n >= 60).sort((a, b) => b.games.size - a.games.size).slice(0, 12).map(t => ({
    line: (sans.get(t.d.gameId) || []).slice(0, t.d.ply).join(' '), move: t.d.san, fen: t.d.fen, phase: t.d.phase, games: t.games.size,
    averageLoss: Math.round(t.loss / t.n), score: pct(t.score, t.games.size),
    replies: Object.entries(t.replies).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([san, n]) => ({ san, n })),
  }));

  // ------------------------------------------------------------ tactics
  const has = (d, tag) => d.tags?.includes(tag);
  const tactics = MOTIFS.map(motif => {
    const tried = decisions.filter(d => has(d, `m:${motif}`));
    return {
      motif,
      attempted: tried.length,
      successful: tried.filter(d => has(d, 'q:best') || has(d, 'q:good')).length,
      miscalculated: tried.filter(d => has(d, 'q:mistake') || has(d, 'q:blunder')).length,
      missed: decisions.filter(d => has(d, `missed:${motif}`)).length,
      allowed: decisions.filter(d => has(d, `allowed:${motif}`)).length,
    };
  }).filter(t => t.attempted || t.missed || t.allowed);
  const sacs = decisions.filter(d => has(d, 'm:sacrifice'));
  const sacrifices = {
    total: sacs.length,
    sound: sacs.filter(d => has(d, 'q:best') || has(d, 'q:good')).length,
    unsound: sacs.filter(d => has(d, 'q:mistake') || has(d, 'q:blunder')).length,
    whenAttacking: sacs.filter(d => d.context.attacking).length,
    byPhase: Object.fromEntries(['opening', 'middlegame', 'endgame'].map(p => [p, sacs.filter(d => d.phase === p).length])),
  };

  // ------------------------------------------------------------ mistakes
  const KINDS = ['opening', 'tactical', 'positional', 'defensive', 'calculation', 'risky_sac', 'endgame', 'time'];
  const mistakeCategories = KINDS.map(kind => {
    const rows = decisions.filter(d => has(d, `mk:${kind}`));
    return {
      kind, count: rows.length,
      examples: rows.sort((a, b) => (b.cpLoss || 0) - (a.cpLoss || 0)).slice(0, 3).map(d => ({ fen: d.fen, played: d.san, best: d.candidates?.find(c => c.rank === 1)?.san || null, loss: d.cpLoss, ply: d.ply })),
    };
  }).filter(c => c.count);
  const quality = {};
  for (const phase of ['opening', 'middlegame', 'endgame']) {
    const rows = decisions.filter(d => d.phase === phase && d.played);
    quality[phase] = { n: rows.length };
    for (const q of ['best', 'good', 'inaccuracy', 'mistake', 'blunder']) quality[phase][q] = pct(rows.filter(d => has(d, `q:${q}`)).length, rows.length);
    quality[phase].averageLoss = avg(rows.reduce((s, d) => s + (d.cpLoss || 0), 0), rows.length);
  }

  // ------------------------------------------------------------ style in context
  const ctx = d => d.context;
  const style = [
    ['all', () => true],
    ['white', d => colorOf(d) === 'w'], ['black', d => colorOf(d) === 'b'],
    ['opening', d => d.phase === 'opening'], ['middlegame', d => d.phase === 'middlegame'], ['endgame', d => d.phase === 'endgame'],
    ['ahead', d => ctx(d).materialState === 'ahead'], ['equal', d => ctx(d).materialState === 'equal'], ['behind', d => ctx(d).materialState === 'behind'],
    ['open', d => ctx(d).openness === 'open'], ['closed', d => ctx(d).openness === 'closed'],
    ['attacking', d => ctx(d).attacking], ['kingExposed', d => ctx(d).myKingExposed],
    ['lowClock', d => d.clockMs != null && d.clockMs < (d.timeClass === 'bullet' ? 10000 : 20000)],
    ...Object.keys(timeClasses).map(tc => [`tc:${tc}`, d => d.timeClass === tc]),
  ].map(([key, test]) => styleRow(key, decisions.filter(test))).filter(r => r.n);
  const pick = (facts, t) => Boolean(facts?.[t]);
  const tendencies = traitRates(decisions, pick);

  // ------------------------------------------------------------ strategy and endgames
  const castles = { kingside: 0, queenside: 0, none: 0, plySum: 0, plyN: 0 };
  for (const g of games) {
    const list = sans.get(g.id) || [];
    const i = list.findIndex((s, ply) => (ply % 2 === 0) === (g.playerColor === 'w') && /^O-O/.test(s));
    if (i < 0) castles.none++;
    else { list[i].startsWith('O-O-O') ? castles.queenside++ : castles.kingside++; castles.plySum += i; castles.plyN++; }
  }
  const middle = decisions.filter(d => d.ply >= 20 && d.ply <= 40);
  const openness = { open: 0, semi: 0, closed: 0 };
  for (const d of middle) openness[d.context.openness]++;
  const evalGames = new Map();
  for (const d of decisions) if (d.played) { const e = evalGames.get(d.gameId) || { max: -1e9, min: 1e9 }; e.max = Math.max(e.max, d.played.cp); e.min = Math.min(e.min, d.played.cp); evalGames.set(d.gameId, e); }
  const ahead = [...evalGames.entries()].filter(([, e]) => e.max >= 300).map(([id]) => gameById.get(id));
  const behind = [...evalGames.entries()].filter(([, e]) => e.min <= -300).map(([id]) => gameById.get(id));
  const endRows = decisions.filter(d => d.phase === 'endgame' && d.played);
  const tradeRate = state => { const rows = decisions.filter(d => d.played && d.context.materialState === state); return { n: rows.length, share: pct(rows.filter(d => d.played.facts.trade).length, rows.length) }; };
  const strategy = {
    castling: { kingside: castles.kingside, queenside: castles.queenside, none: castles.none, averageMove: castles.plyN ? Math.round(castles.plySum / castles.plyN / 2) + 1 : null },
    structures: { n: middle.length, open: pct(openness.open, middle.length), semi: pct(openness.semi, middle.length), closed: pct(openness.closed, middle.length) },
    trades: { ahead: tradeRate('ahead'), equal: tradeRate('equal'), behind: tradeRate('behind') },
    conversion: { games: ahead.length, won: pct(ahead.filter(g => g.result === 'win').length, ahead.length) },
    defence: { games: behind.length, saved: pct(behind.filter(g => g.result !== 'loss').length, behind.length) },
  };
  const endgame = {
    decisions: endRows.length,
    averageLoss: avg(endRows.reduce((s, d) => s + (d.cpLoss || 0), 0), endRows.length),
    kingMoves: pct(endRows.filter(d => d.played.facts.king).length, endRows.length),
    pawnMoves: pct(endRows.filter(d => d.played.facts.pawn).length, endRows.length),
    engineBest: pct(endRows.filter(d => d.played.rank === 1).length, endRows.length),
  };

  return { summary, repertoire, traps, tactics, sacrifices, mistakes: { categories: mistakeCategories, quality }, style, tendencies, strategy, endgame };
}
