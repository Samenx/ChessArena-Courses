/*
 * Puzzle importer: reads a text file written with the puzzle template into puzzles ready to save.
 * It shares the book importer's notation and exercise code, so both formats follow the same rules.
 * Nothing is guessed: every problem is reported with its line, and a file with any problem adds nothing.
 */
import { bodyText, buildExercise, parseMovetext, playSan, segment, valueOf } from './bookText.js';
import { looksLikeSetup, parseSetup } from './setup.js';
import { PACK_LABELS, PUZZLE_ALIASES, PUZZLE_LABELS, PUZZLE_TEMPLATE_VERSION } from './puzzleTemplate.js';
import { parseArrowList, parseCircleList, withShapes } from '../lib/shapes.js';
import { makeGame, positionProblem, safeGame, START_FEN, uuid } from '../lib/chess.js';
import { DEFAULT_CATALOG, MAX_THEMES } from '../puzzles/themes.js';
import { hasBoth } from '../puzzles/text.js';

export const MAX_PUZZLES = 2000;
const KNOWN = new Set(['TEMPLATE', 'PACK', 'PUZZLE', ...PACK_LABELS, ...PUZZLE_LABELS]);

/** "300-400", "350" or "2000+" → { min, max }, or null. */
export function parseElo(value) {
  const s = String(value || '').replace(/elo|rating/gi, '').trim();
  const range = s.match(/^(\d{2,4})\s*(?:-|–|—|to|up to)\s*(\d{2,4})$/i);
  const open = s.match(/^(?:from\s*)?(\d{2,4})\s*(?:\+|and (?:up|more|above))$/i);
  const one = s.match(/^(\d{2,4})$/);
  const [min, max] = range ? [Number(range[1]), Number(range[2])] : open ? [Number(open[1]), Number(open[1]) + 400] : one ? [Number(one[1]) - 50, Number(one[1]) + 50] : [];
  if (!min || min < 50 || max > 3400 || min > max) return null;
  return { min: Math.max(100, min), max: Math.max(100, Math.min(3200, max)) };
}

/** The board a POSITION describes: { fen } or { error }. */
function positionFrom(value, line) {
  const s = String(value || '').trim();
  if (!s) return { error: 'POSITION is empty. Write the pieces (“White: Kg1, Nd5; Black: Ke8, Ra8”), “After 1. e4 e5”, or a FEN.' };
  if (/^(start|starting position|initial position)$/i.test(s)) return { fen: START_FEN };
  let fen;
  if (looksLikeSetup(s)) {
    const setup = parseSetup(s);
    if (setup.error) return setup;
    fen = setup.fen;
  } else if (s.includes('/')) {
    fen = s.replace(/^fen\s*:?\s*/i, '');
    if (!safeGame(fen)) return { error: `“${fen}” is not a valid FEN.` };
  } else {
    const parsed = parseMovetext(s.replace(/^after\s+/i, ''), START_FEN, line);
    if (parsed.errors.length) return { error: parsed.errors[0].message };
    if (!parsed.nodes.length) return { error: `“${s}” is not a position. Write the pieces, “After 1. e4 e5 2. Nf3”, or a FEN.` };
    return { fen: parsed.nodes.at(-1).fenAfter };
  }
  const problem = positionProblem(fen);
  return problem ? { error: `This position cannot be used: ${problem}` } : { fen: makeGame(fen).fen() };
}

/** Any move numbering is fine in a puzzle's LINE: numbers outside {comments} become spaces. */
function withoutNumbers(seg) {
  let inside = false;
  const clean = text => text.replace(/[{}]|\d+\s*(?:\.\s*\.\s*\.|…|\.)|\.\.\./g, token => {
    if (token === '{') inside = true;
    else if (token === '}') inside = false;
    else if (!inside) return ' '.repeat(token.length);
    return token;
  });
  return { ...seg, inline: clean(seg.inline), body: seg.body.map(row => ({ ...row, text: clean(row.text) })) };
}

/** The main line of an exercise as [{ san, mine, fenAfter }]. */
function mainLine(exercise) {
  const game = makeGame(exercise.startingFen);
  const out = [];
  let nodes = exercise.root.children;
  while (nodes?.length) {
    const node = nodes.find(n => n.accepted !== false);
    if (!node) break;
    game.move(node.san);
    out.push({ san: node.san, mine: !node.automatic, fenAfter: game.fen() });
    nodes = node.children;
  }
  return out;
}
/** When the answer is checkmate, every other checkmate is right too: nobody is told that mate was wrong. */
function acceptOtherMates(exercise) {
  const visit = (nodes, fen) => {
    const main = nodes.find(node => node.accepted !== false);
    if (!main) return;
    const game = makeGame(fen);
    game.move(main.san);
    if (!main.automatic && game.isCheckmate()) {
      for (const san of makeGame(fen).moves()) if (san.endsWith('#') && !nodes.some(node => node.san === san)) nodes.push({ id: uuid(), san, automatic: false, accepted: true, explanation: '', feedback: '', children: [] });
    }
    visit(main.children || [], game.fen());
  };
  visit(exercise.root.children, exercise.startingFen);
}
const isMate = fen => Boolean(safeGame(fen)?.isCheckmate());
function checkersOf(fen) {
  const game = makeGame(fen);
  const side = game.turn();
  const king = game.board().flat().find(piece => piece?.type === 'k' && piece.color === side);
  return king && game.attackers ? game.attackers(king.square, side === 'w' ? 'b' : 'w').length : 0;
}

/** Two puzzles are the same when the board, the side to move and the first answer are. */
export const signatureOf = exercise => {
  const [board, turn] = exercise.startingFen.split(' ');
  return `${board} ${turn} ${exercise.root.children.find(node => node.accepted !== false).san.replace(/[+#]/g, '')}`;
};

/**
 * Reads a puzzle file: { pack, puzzles, errors, warnings, stats }. Each puzzle is
 * { title, themes, elo: { min, max }, language: 'en'|'ar'|'both', step, signature, line }.
 * `catalog` is the site's categories.
 */
export function parsePuzzleText(text, catalog = DEFAULT_CATALOG) {
  const errors = [], warnings = [];
  const pack = { title: '', author: '', description: '', language: 'en', source: '', themes: [], elo: null };
  if (!String(text || '').trim()) return { pack, puzzles: [], errors: [{ line: 1, message: 'The file is empty.' }], warnings, stats: null };
  const segs = segment(text, errors, { known: KNOWN, aliases: PUZZLE_ALIASES, first: 'Text before “# PACK:”. Start the file with the TEMPLATE line and the name of the pack.' });

  const blocks = [];
  let packSeg = null;
  const top = {};
  for (const seg of segs) {
    if (seg.key === 'TEMPLATE') {
      const version = seg.inline.match(/(\d+)\.(\d+)/);
      if (/book/i.test(seg.inline)) errors.push({ line: seg.line, message: 'This is a book file. Import it under Studio → Book import, or download the puzzle template.' });
      else if (version && version[1] !== PUZZLE_TEMPLATE_VERSION.split('.')[0]) errors.push({ line: seg.line, message: `This file uses template version ${version[0]}; this importer reads version ${PUZZLE_TEMPLATE_VERSION}. Download the current template.` });
      continue;
    }
    if (seg.key === 'PACK') {
      if (packSeg) errors.push({ line: seg.line, message: 'A file can contain only one “# PACK:”.' });
      else { packSeg = seg; pack.title = seg.inline; }
      continue;
    }
    if (seg.key === 'PUZZLE') { blocks.push({ seg, fields: {} }); continue; }
    const block = blocks.at(-1);
    const where = block ? `Puzzle ${blocks.length}${block.seg.inline ? ` “${block.seg.inline.split('||')[0].trim()}”` : ''}` : 'Pack information';
    const fields = block ? block.fields : top;
    if (!(block ? PUZZLE_LABELS : PACK_LABELS).includes(seg.key)) { errors.push({ line: seg.line, where, message: block ? `${seg.key}: belongs at the top of the file, under # PACK:.` : `${seg.key}: belongs to a puzzle. Start one with “## PUZZLE: title” above it.` }); continue; }
    if (fields[seg.key]) { errors.push({ line: seg.line, where, message: `${seg.key}: appears twice in this ${block ? 'puzzle' : 'pack'}. Perhaps a “## PUZZLE:” line is missing between them.` }); continue; }
    fields[seg.key] = seg;
  }

  const themesFrom = (seg, fail) => {
    const names = valueOf(seg).split(/[,;]/).map(name => name.trim()).filter(Boolean);
    const found = [];
    for (const name of names) {
      const theme = catalog.find(name);
      if (!theme) fail(seg.line, `“${name}” is not a category. Choose from: ${catalog.themes.map(item => item.name).join(', ')}.`);
      else if (!found.includes(theme.key)) found.push(theme.key);
    }
    if (found.length > MAX_THEMES) fail(seg.line, 'A puzzle can have at most four categories.');
    return found;
  };
  const eloFrom = (seg, fail) => {
    const elo = parseElo(valueOf(seg));
    if (!elo) fail(seg.line, `ELO “${valueOf(seg)}” is not understood. Write a range like 300-400, one number like 350, or 2000+. Between 100 and 3200.`);
    return elo;
  };

  const failPack = (line, message) => errors.push({ line, where: 'Pack information', message });
  if (!packSeg) failPack(1, 'The file has no “# PACK: name” line.');
  else if (!pack.title) failPack(packSeg.line, 'Give the pack a name: “# PACK: Forks for beginners”.');
  else if (pack.title.length > 160) failPack(packSeg.line, 'The pack name can have at most 160 characters.');
  pack.author = valueOf(top.AUTHOR).slice(0, 160);
  pack.description = valueOf(top.DESCRIPTION).slice(0, 2000);
  pack.source = valueOf(top.SOURCE).slice(0, 300);
  if (top.LANGUAGE) {
    const value = valueOf(top.LANGUAGE);
    if (/^(en|english)$/i.test(value)) pack.language = 'en';
    else if (/^(ar|arabic|العربية)$/i.test(value)) pack.language = 'ar';
    else failPack(top.LANGUAGE.line, `LANGUAGE must be English or Arabic, not “${value}”. For both, write each text as “English || العربية”.`);
  }
  if (top.CATEGORY) pack.themes = themesFrom(top.CATEGORY, failPack);
  if (top.ELO) pack.elo = eloFrom(top.ELO, failPack);

  const puzzles = [];
  const seen = new Map();
  blocks.forEach(({ seg, fields: f }, index) => {
    const name = seg.inline.split('||')[0].trim();
    const where = `Puzzle ${index + 1}${name ? ` “${name}”` : ''}`;
    const before = errors.length;
    const fail = (line, message) => errors.push({ line, where, message });
    const warn = (line, message) => warnings.push({ line, where, message });
    if (seg.inline.length > 300) fail(seg.line, 'The title can have at most 300 characters.');
    if (bodyText(seg.body)) fail(seg.body.find(row => row.text.trim()).line, 'This text has no label. Write “QUESTION:” or “EXPLANATION:” before it.');
    const themes = f.CATEGORY ? themesFrom(f.CATEGORY, fail) : pack.themes;
    if (!themes.length && !f.CATEGORY) fail(seg.line, 'This puzzle has no CATEGORY, and the pack does not set one.');
    const elo = f.ELO ? eloFrom(f.ELO, fail) : pack.elo;
    if (!elo && !f.ELO) fail(seg.line, 'This puzzle has no ELO, and the pack does not set one. Write for example “ELO: 300-400”.');
    for (const key of ['QUESTION', 'EXPLANATION', 'NOTE', 'HINT']) if (valueOf(f[key]).length > (key === 'HINT' ? 2000 : 8000)) fail(f[key].line, `${key} is too long.`);

    for (const key of ['CATEGORY', 'ELO', 'POSITION', 'OPPONENT PLAYS', 'ARROWS', 'CIRCLES', 'SOLUTION ARROWS', 'SOLUTION CIRCLES'])
      if (f[key]?.inline && bodyText(f[key].body)) fail(f[key].body.find(row => row.text.trim()).line, `${key}: takes one line. Write “QUESTION:” or “EXPLANATION:” before this text.`);

    const shapes = (arrowsKey, circlesKey) => {
      const a = parseArrowList(valueOf(f[arrowsKey])), c = parseCircleList(valueOf(f[circlesKey]));
      for (const message of a.errors) fail(f[arrowsKey].line, message);
      for (const message of c.errors) fail(f[circlesKey].line, message);
      return [a.arrows, c.circles];
    };
    const start = shapes('ARROWS', 'CIRCLES'), solved = shapes('SOLUTION ARROWS', 'SOLUTION CIRCLES');

    if (!f.POSITION) { fail(seg.line, 'This puzzle has no POSITION.'); return; }
    const position = positionFrom(valueOf(f.POSITION), f.POSITION.line);
    if (position.error) { fail(f.POSITION.line, position.error); return; }
    let { fen } = position;
    let leadIn = null;
    if (f['OPPONENT PLAYS']) {
      const game = makeGame(fen);
      const played = playSan(game, valueOf(f['OPPONENT PLAYS']).replace(/^\d+\s*\.(\s*\.\.)?\s*/, ''));
      if (played.error) { fail(f['OPPONENT PLAYS'].line, `${played.error} POSITION is the board before this move, with the opponent to move.`); return; }
      leadIn = { fen, san: played.move.san };
      fen = game.fen();
    }
    if (f.LINE && /\(/.test(valueOf(f.LINE).replace(/\{[^}]*\}/g, ''))) { fail(f.LINE.line, 'Variations in (brackets) are not used in puzzles. Write other good moves under CORRECT MOVES, and mistakes under WRONG MOVES.'); return; }
    const exercise = buildExercise({ ...f, ...(f.LINE ? { LINE: withoutNumbers(f.LINE) } : {}) }, fen, seg, fail);
    if (!exercise) return;
    acceptOtherMates(exercise);

    const line = mainLine(exercise);
    const mine = line.filter(move => move.mine).length;
    const answerLine = (f.LINE || f['CORRECT MOVES'] || seg).line;
    if (line.at(-1) && !line.at(-1).mine) warn(answerLine, 'The LINE ends with the opponent’s move. Players see it, but have nothing left to find.');
    const ends = isMate(line.at(-1).fenAfter);
    if (themes.includes('mate1')) for (const node of exercise.root.children.filter(n => n.accepted !== false)) {
      const game = makeGame(fen); game.move(node.san);
      if (!game.isCheckmate()) fail(answerLine, `${node.san} is not checkmate, but this puzzle is in “Checkmate in one”.`);
    }
    if (themes.includes('mate2') && !(ends && mine === 2)) fail(answerLine, ends ? `This is checkmate in ${mine}, not in two.` : 'This puzzle is in “Checkmate in two”, but its LINE does not end in checkmate on the second move. Write the whole line.');
    if (themes.includes('mate3') && !(ends && mine >= 3)) fail(answerLine, ends ? `This is checkmate in ${mine}. “Longer checkmates” are three moves or more.` : 'This puzzle is in “Longer checkmates”, but its LINE does not end in checkmate. Write the whole line.');
    if (themes.includes('doublecheck') && !line.some(move => move.mine && checkersOf(move.fenAfter) > 1)) fail(answerLine, 'This puzzle is in “Double check”, but no move checks with two pieces.');
    const signature = signatureOf(exercise);
    if (seen.has(signature)) fail(seg.line, `This is the same puzzle as the one on line ${seen.get(signature)}.`);
    else seen.set(signature, seg.line);
    if (errors.length > before) return;

    const texts = [seg.inline, valueOf(f.QUESTION), valueOf(f.EXPLANATION)].filter(Boolean);
    puzzles.push({
      title: seg.inline, themes, elo, line: seg.line, signature,
      language: texts.length && texts.some(hasBoth) ? 'both' : pack.language,
      step: {
        ...withShapes({ id: uuid(), type: 'exercise', title: seg.inline, explanation: valueOf(f.QUESTION), solution: valueOf(f.EXPLANATION), note: valueOf(f.NOTE), source: valueOf(f.SOURCE) || pack.source, exercise }, ...start),
        ...(solved[0].length ? { solutionArrows: solved[0] } : {}), ...(solved[1].length ? { solutionCircles: solved[1] } : {}),
        ...(leadIn ? { leadIn } : {}),
      },
    });
  });
  if (packSeg && !blocks.length) errors.push({ line: packSeg.line, where: 'Pack information', message: 'The file has no puzzles. Start each one with “## PUZZLE: title”.' });
  if (blocks.length > MAX_PUZZLES) errors.push({ line: blocks[MAX_PUZZLES].seg.line, message: `A file can hold at most ${MAX_PUZZLES} puzzles; this one has ${blocks.length}. Split it in two.` });
  const bare = puzzles.filter(puzzle => !puzzle.step.solution).length;
  if (bare) warnings.push({ line: 1, where: 'Whole file', message: `${bare} puzzle${bare === 1 ? ' has' : 's have'} no EXPLANATION. Players will see that they solved it, but not why it works.` });
  const byTheme = {};
  for (const puzzle of puzzles) for (const key of puzzle.themes) byTheme[key] = (byTheme[key] || 0) + 1;
  errors.sort((a, b) => a.line - b.line);
  return {
    pack, puzzles, errors, warnings,
    stats: { puzzles: puzzles.length, byTheme, min: Math.min(...puzzles.map(p => p.elo.min)), max: Math.max(...puzzles.map(p => p.elo.max)) },
  };
}
