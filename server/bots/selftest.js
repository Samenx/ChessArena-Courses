/*
 * End-to-end imitation test with a synthetic player whose habits are known in advance:
 *  - as White, the unsound Jerome Gambit 4.Bxf7+ after 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5
 *  - as Black, the dubious 3...Nd4 after 1.e4 e5 2.Nf3 Nc6 3.Bc4
 *  - a preference for checking moves whenever one is reasonable
 * It builds a bot from those games with the real pipeline and checks that the bot reproduces the
 * habits that Stockfish itself would not play.
 *
 *   BOT_SELFTEST_DATABASE_URL=postgres://.../throwaway_db npm run bots:selftest
 *
 * Refuses to run without BOT_SELFTEST_DATABASE_URL, because it writes users and bots.
 */
import pg from 'pg';
import { Chess } from 'chess.js';
import { EnginePool } from './engine.js';
import { gamesForBuild, ingestGames, storeBuild } from './analysis.js';
import { runBuild } from '../../src/botcore/build.js';
import { chooseMove as choose, historyIndex } from '../../src/botcore/select.js';
import { runMigrations } from '../../db/migrate.js';

const url = process.env.BOT_SELFTEST_DATABASE_URL;
if (!url) { console.error('Set BOT_SELFTEST_DATABASE_URL to a throwaway database.'); process.exit(2); }
const GAMES = Number(process.env.BOT_SELFTEST_GAMES || 40);
const db = new pg.Pool({ connectionString: url });
const engines = new EnginePool(Number(process.env.BOT_ANALYSIS_ENGINES || 2), 'selftest');
let seed = 7;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const WHITE_LINE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'Bxf7+'];
const BLACK_LINE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'];

async function engineMove(chess, { preferChecks = false, spread = 3 } = {}) {
  const lines = await engines.analyse(chess.fen(), { multipv: 5, depth: 6 });
  if (preferChecks) {
    const checking = lines.find(l => l.cp >= lines[0].cp - 120 && chess.moves({ verbose: true }).find(m => m.from + m.to + (m.promotion || '') === l.move)?.san.includes('+'));
    if (checking) return checking.move;
  }
  const pool = lines.slice(0, spread).filter(l => l.cp >= lines[0].cp - 80);
  return pool[Math.floor(random() * pool.length)].move;
}

async function syntheticGame(i) {
  const playerWhite = i % 2 === 0;
  const chess = new Chess();
  const line = playerWhite ? WHITE_LINE : BLACK_LINE;
  const scripted = random() < 0.85; // most opponents walk into the habit
  for (let ply = 0; ply < 60 && !chess.isGameOver(); ply++) {
    const playerTurn = (chess.turn() === 'w') === playerWhite;
    if (scripted && ply < line.length && chess.moves().includes(line[ply])) { chess.move(line[ply]); continue; }
    const uci = await engineMove(chess, { preferChecks: playerTurn, spread: playerTurn ? 2 : 3 });
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  let result = '1/2-1/2';
  if (chess.isCheckmate()) result = chess.turn() === 'w' ? '0-1' : '1-0';
  else if (!chess.isDraw()) {
    const [top] = await engines.analyse(chess.fen(), { depth: 8 });
    const white = chess.turn() === 'w' ? top.cp : -top.cp;
    result = white > 150 ? '1-0' : white < -150 ? '0-1' : '1/2-1/2';
  }
  const day = String(1 + (i % 28)).padStart(2, '0');
  chess.header('Event', 'Synthetic', 'White', playerWhite ? 'Jerome' : `Opp${i}`, 'Black', playerWhite ? `Opp${i}` : 'Jerome',
    'Result', result, 'UTCDate', `2026.${i < 28 ? '09' : '10'}.${day}`, 'UTCTime', '12:00:00', 'TimeControl', '300+0', 'WhiteElo', '1600', 'BlackElo', '1600', 'Site', `synthetic-${i}`);
  return chess.pgn();
}

const ok = (cond, label, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`); return cond; };

async function main() {
  await runMigrations(db);
  console.log(`Generating ${GAMES} synthetic games...`);
  const pgns = [];
  for (let i = 0; i < GAMES; i++) pgns.push(await syntheticGame(i));
  const { rows: [user] } = await db.query("INSERT INTO users(display_name,email,password_salt,password_hash) VALUES('Selftest','selftest-' || gen_random_uuid() || '@local','x','x') RETURNING id");
  const { rows: [bot] } = await db.query("INSERT INTO bots(owner_id,name,source_platform,source_username) VALUES($1,'Jerome','pgn','Jerome') RETURNING id", [user.id]);
  const { rows: [version] } = await db.query("INSERT INTO bot_versions(bot_id,version,source,upload_pgn) VALUES($1,1,'upload',$2) RETURNING id", [bot.id, pgns.join('\n\n')]);
  console.log('Building the bot (the same pipeline the browser runs)...');
  const started = Date.now();
  await ingestGames(db, version.id);
  const result = await runBuild({ games: await gamesForBuild(db, version.id), engines, onProgress: (stage, p) => { if (stage !== 'engine') console.log(`  ${stage} ${Math.round(p)}%`); } });
  await storeBuild(db, version.id, result);
  console.log(`Built in ${Math.round((Date.now() - started) / 1000)} s\n`);
  const { rows: [active] } = await db.query('SELECT * FROM bot_versions WHERE id=$1', [version.id]);
  const { rows: historyRows } = await db.query('SELECT game_id AS "gameId",pos_key AS "posKey",struct_key AS "structKey",material_key AS "materialKey",move_uci AS uci,cp_loss AS "cpLoss" FROM bot_decisions WHERE version_id=$1', [version.id]);
  const history = historyIndex(historyRows);
  const chooseMove = options => choose({ ...options, history });

  let passed = true;
  const v = result.validation, p = result.profile;
  passed &= ok(p.traps.some(t => t.move === 'Bxf7+'), 'profile lists 4.Bxf7+ as a repeated dubious choice', p.traps.map(t => `${t.move}×${t.games}`).join(', '));
  passed &= ok(p.traps.some(t => t.move === 'Nd4'), 'profile lists 3...Nd4 as a repeated dubious choice');
  passed &= ok((p.tendencies.check.ratio || 0) > 1, 'profile sees more checks than Stockfish would play', `ratio ${p.tendencies.check.ratio}`);
  passed &= ok(v.agreement >= v.engineAgreement, 'bot predicts held-out moves at least as well as Stockfish', `${v.agreement}% vs ${v.engineAgreement}%`);

  const jerome = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'];
  const chess = new Chess();
  for (const u of jerome) chess.move({ from: u.slice(0, 2), to: u.slice(2, 4) });
  const top = await engines.analyse(chess.fen(), { multipv: 4, depth: active.model.depth });
  passed &= ok(!top.some(l => l.move === 'c4f7'), 'Stockfish does not list Bxf7+ in its top 4 here', top.map(l => l.move).join(' '));
  let hits = 0;
  const TRIES = 20;
  for (let i = 0; i < TRIES; i++) { const m = await chooseMove({ db, engines, version: active, moves: jerome, timeClass: 'blitz' }); if (m.uci === 'c4f7') hits++; }
  passed &= ok(hits >= TRIES * 0.6, 'bot plays the Jerome Gambit 4.Bxf7+ like the player', `${hits}/${TRIES}`);
  let nd4 = 0;
  for (let i = 0; i < TRIES; i++) { const m = await chooseMove({ db, engines, version: active, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'], timeClass: 'blitz' }); if (m.uci === 'c6d4') nd4++; }
  passed &= ok(nd4 >= TRIES * 0.6, 'bot plays 3...Nd4 like the player', `${nd4}/${TRIES}`);

  // Obvious moves: a player of this level would never miss them, so neither may the bot.
  const OBVIOUS_TRIES = 40;
  const count = async (moves, uci) => { let n = 0; for (let i = 0; i < OBVIOUS_TRIES; i++) { const m = await chooseMove({ db, engines, version: active, moves, timeClass: 'blitz' }); if (m.uci === uci) n++; } return n; };
  const queen = await count(['e2e4', 'e7e5', 'g1f3', 'd8h4'], 'f3h4');
  passed &= ok(queen >= OBVIOUS_TRIES * 0.95, 'bot takes a hanging queen (1.e4 e5 2.Nf3 Qh4?? Nxh4)', `${queen}/${OBVIOUS_TRIES}`);
  const mate = await count(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'], 'h5f7');
  passed &= ok(mate >= OBVIOUS_TRIES * 0.95, 'bot plays mate in one (Qxf7#)', `${mate}/${OBVIOUS_TRIES}`);

  console.log('\nValidation:', JSON.stringify({ agreement: v.agreement, engine: v.engineAgreement, top3: v.agreementTop3, unusual: v.unusualMoves, traps: v.traps, loss: v.averageLoss, blunders: v.blunderRate, obvious: v.obvious, temperatures: result.model.temperatures, strength: result.model.strength }));
  engines.close();
  await db.end();
  process.exit(passed ? 0 : 1);
}

main().catch(async error => { console.error(error); engines.close(); await db.end(); process.exit(1); });
