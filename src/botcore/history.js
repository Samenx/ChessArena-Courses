/*
 * The player's historical decisions, indexed by exact position and by similar position
 * (same pawn structure, same material, same side to move). Counts are kept per game so that,
 * while training, a decision never sees its own game (no memorization leak).
 */

const TRAP_MIN_GAMES = 2;      // repeated in at least two games
const TRAP_MIN_LOSS = 60;      // and objectively dubious on average (centipawns)
/** The opening: the first 15 moves of each side, where a bot plays the player's own repertoire. */
export const OPENING_PLY = 30;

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
    this.habits = new Map();
    for (const d of decisions) this.add(d);
  }

  add(d) {
    bump(this.exact, d.posKey, d.uci, d.gameId, d.cpLoss);
    bump(this.similar, similarKey(d), d.uci, d.gameId, null);
    // opening habits: a move the player makes early with this colour, whatever the opponent did
    if (Number.isFinite(Number(d.ply)) && d.ply !== null && Number(d.ply) < OPENING_PLY) {
      const key = `${String(d.posKey).split(' ')[1]}|${d.uci}`;
      if (!this.habits.has(key)) this.habits.set(key, { games: new Set(), plySum: 0, n: 0 });
      const h = this.habits.get(key);
      h.games.add(d.gameId); h.plySum += Number(d.ply); h.n += 1;
    }
  }

  /**
   * How much the player's opening habits point to this move now: the games they played it in with
   * this colour ('w' or 'b'), more when it is about the moment they usually play it (`ply`), so their
   * second move comes second and their castling comes when they castle.
   */
  habit(side, uci, ply = null) {
    const h = this.habits.get(`${side}|${uci}`);
    if (!h) return 0;
    if (ply === null) return h.games.size;
    const away = Math.abs(ply - h.plySum / h.n) / 1.5;
    return h.games.size / (1 + away * away);
  }

  /** The player's likeliest opening moves now with this colour, among those legal (`legal`: a Set of uci). */
  topHabits(side, legal, ply = null, k = 6) {
    const out = [];
    for (const key of this.habits.keys()) {
      const [s, uci] = key.split('|');
      if (s === side && legal.has(uci)) out.push([uci, this.habit(side, uci, ply)]);
    }
    return out.sort((a, b) => b[1] - a[1]).slice(0, k).map(([uci]) => uci);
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
