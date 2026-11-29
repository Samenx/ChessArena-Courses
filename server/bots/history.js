/*
 * The player's historical decisions, indexed by exact position and by similar position
 * (same pawn structure, same material, same side to move). Counts are kept per game so that,
 * while training, a decision never sees its own game (no memorization leak).
 */

const TRAP_MIN_GAMES = 2;      // repeated in at least two games
const TRAP_MIN_LOSS = 60;      // and objectively dubious on average (centipawns)

function bump(index, key, uci, gameId, loss) {
  let moves = index.get(key);
  if (!moves) index.set(key, moves = new Map());
  let entry = moves.get(uci);
  if (!entry) moves.set(uci, entry = { games: new Map(), losses: new Map() });
  entry.games.set(gameId, (entry.games.get(gameId) || 0) + 1);
  if (loss != null) { const l = entry.losses.get(gameId) || [0, 0]; l[0] += loss; l[1]++; entry.losses.set(gameId, l); }
}

const countExcluding = (entry, gameId) => {
  let n = 0;
  for (const [g, c] of entry.games) if (g !== gameId) n += c;
  return n;
};

export const similarKey = d => `${d.structKey}#${d.materialKey}`;

export class HistoryIndex {
  constructor(decisions = []) {
    this.exact = new Map();
    this.similar = new Map();
    for (const d of decisions) this.add(d);
  }

  add(d) {
    bump(this.exact, d.posKey, d.uci, d.gameId, d.cpLoss);
    bump(this.similar, similarKey(d), d.uci, d.gameId, null);
  }

  /** Moves seen in this position (and similar ones), optionally ignoring one game. */
  lookup(posKey, simKey, excludeGame = null) {
    const read = map => {
      const out = new Map();
      let total = 0;
      for (const [uci, entry] of map || []) {
        const n = countExcluding(entry, excludeGame);
        if (n) { out.set(uci, { n, entry }); total += n; }
      }
      return { moves: out, total };
    };
    return { exact: read(this.exact.get(posKey)), similar: read(this.similar.get(simKey)) };
  }

  /** History features for one candidate move. */
  featuresFor(found, uci, excludeGame = null) {
    const e = found.exact.moves.get(uci), s = found.similar.moves.get(uci);
    const exact = e?.n || 0;
    let trap = false;
    if (e && exact >= TRAP_MIN_GAMES) {
      const games = [...e.entry.games.keys()].filter(g => g !== excludeGame).length;
      let sum = 0, n = 0;
      for (const [g, [ls, ln]] of e.entry.losses) if (g !== excludeGame) { sum += ls; n += ln; }
      trap = games >= TRAP_MIN_GAMES && n > 0 && sum / n >= TRAP_MIN_LOSS;
    }
    return {
      exact,
      exactShare: found.exact.total ? exact / found.exact.total : 0,
      similar: s?.n || 0,
      similarShare: found.similar.total ? (s?.n || 0) / found.similar.total : 0,
      trap,
    };
  }

  /** The player's most frequent moves here, for candidate generation. */
  topMoves(found, { exact = 3, similar = 2 } = {}) {
    const pick = (side, k) => [...side.moves.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, k).map(([uci]) => uci);
    return { exact: pick(found.exact, exact), similar: pick(found.similar, similar) };
  }
}
