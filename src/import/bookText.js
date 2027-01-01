/*
 * Text book importer: turns a document written with the official template into the app's
 * book / chapter / lesson / step structures. Moves are replayed with chess.js, so every board,
 * exercise and variation is real, legal chess. Nothing is guessed: unclear input is reported
 * with its line number and location, and an import with any error creates nothing.
 */
import { validateExercise } from '../chess/exercise.js';
import { quizIssues } from '../courses/quiz.js';
import { youtubeId } from '../courses/youtube.js';
import { estimateHours } from './bookHours.js';
import { looksLikeSetup, parseSetup } from './setup.js';
import { extractCommentShapes, parseArrowList, parseCircleList, withShapes } from '../lib/shapes.js';
import { isFinished, makeGame, positionProblem, safeGame, START_FEN, turnOf, uuid } from '../lib/chess.js';
import {
  BOOK_LABELS, LABEL_ALIASES, LESSON_LABELS, OTHER_LABELS, STEP_LABELS, STRUCTURE_LABELS, TEMPLATE_VERSION,
} from './template.js';

const MAX_STEPS_PER_LESSON = 200;
const SUB_LABELS = new Set(Object.values(STEP_LABELS).flat());
const KNOWN = new Set([...STRUCTURE_LABELS, ...BOOK_LABELS, ...LESSON_LABELS, ...OTHER_LABELS, ...Object.keys(STEP_LABELS), ...SUB_LABELS]);
const SINGLE_LINE = new Set(['TITLE', 'POSITION', 'START', 'PLAYER', 'AUTHOR', 'CATEGORY', 'LEVEL', 'LANGUAGE', 'PRICE', 'HOURS', 'RETRY', 'CORRECT ANSWER', 'IMAGE', 'VIDEO', 'TEMPLATE', 'BOARD', 'BOOK', 'CHAPTER', 'ARROWS', 'CIRCLES', 'PACK', 'PUZZLE', 'ELO', 'OPPONENT PLAYS', 'SOLUTION ARROWS', 'SOLUTION CIRCLES']);
const LABEL_RE = /^\s*(#{1,4})?\s*([A-Z][A-Z ]*[A-Z])\s*:\s?(.*)$/;
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

// ---------------------------------------------------------------- chess notation

const FIGURINES = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };

export function normalizeSan(raw) {
  let san = String(raw || '').trim();
  san = san.replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, ch => FIGURINES[ch]);
  san = san.replace(/^0-0-0|^o-o-o/i, 'O-O-O').replace(/^0-0|^o-o/i, 'O-O');
  san = san.replace(/e\.?p\.?$/i, '').replace(/[!?⁉‼±∓=∞+]*$/u, m => (m.includes('+') ? '+' : ''));
  san = san.replace(/[!?]+/g, '');
  san = san.replace(/^([a-h](?:x[a-h])?[18])([QRBN])([+#]?)$/, '$1=$2$3');
  return san;
}

/** Play one SAN move, explaining illegal and ambiguous input in plain words. */
export function playSan(game, raw) {
  const san = normalizeSan(raw);
  if (!san || !/[a-h][1-8]|O-O/.test(san)) return { error: `“${raw}” is not a chess move.` };
  try {
    const move = game.move(san);
    if (move) return { move };
  } catch { /* diagnose below */ }
  const side = game.turn() === 'w' ? 'White' : 'Black';
  const dest = (san.match(/([a-h][1-8])(?:=?[QRBN])?[+#]?$/) || [])[1];
  const piece = /^[KQRBN]/.test(san) ? san[0].toLowerCase() : 'p';
  if (dest) {
    const candidates = game.moves({ verbose: true }).filter(m => m.to === dest && m.piece === piece);
    if (candidates.length > 1) return { error: `“${raw}” is ambiguous: ${candidates.map(m => m.san).join(' or ')}? Write the move with its starting file or rank.` };
  }
  if (isFinished(game)) return { error: `“${raw}” cannot be played: the side to move has no legal moves in this position.` };
  return { error: `“${raw}” is not a legal move for ${side} here.` };
}

function lineOf(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
  return lo;
}

/** Tokenize PGN-style movetext, keeping the source line of every token. */
function tokenize(text, firstLine) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const tokens = [];
  const errors = [];
  const opens = (text.match(/\{/g) || []).length;
  const closes = (text.match(/\}/g) || []).length;
  if (opens !== closes) errors.push({ line: firstLine, message: 'A { comment } is not closed. Every { needs a matching }.' });
  const re = /\{[^}]*\}|\(|\)|\$\d+|\d+\s*\.\s*\.\s*\.|\d+\s*…|\d+\s*\.|\.\.\.|…|[^\s(){}]+/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    const line = firstLine + lineOf(starts, m.index);
    let type = 'move';
    if (raw.startsWith('{')) type = 'comment';
    else if (raw === '(') type = 'open';
    else if (raw === ')') type = 'close';
    else if (/^\$\d+$/.test(raw)) type = 'nag';
    else if (/^\d+\s*(\.\s*\.\s*\.|…)$/.test(raw)) type = 'number-black';
    else if (/^\d+\s*\.$/.test(raw)) type = 'number';
    else if (raw === '...' || raw === '…') type = 'black-marker';
    else if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(raw)) type = 'result';
    tokens.push({ type, raw, text: type === 'comment' ? raw.slice(1, -1).trim() : raw, line });
  }
  return { tokens, errors };
}

/**
 * Parse movetext from a position into a tree: [{ san, color, number, fenBefore, fenAfter, comment, variations:[[…]] }].
 * Variations in (parentheses) are alternatives to the move right before them.
 */
export function parseMovetext(text, startFen, firstLine = 1) {
  const { tokens, errors } = tokenize(text, firstLine);
  let pos = 0;
  function line(fen, depth) {
    const game = makeGame(fen);
    const nodes = [];
    let lead = '';
    const leadShapes = { arrows: [], circles: [] };
    let expect = null;
    let broken = false;
    while (pos < tokens.length) {
      const tk = tokens[pos];
      if (tk.type === 'close') {
        pos += 1;
        if (depth > 0) return { nodes, lead, leadShapes };
        errors.push({ line: tk.line, message: 'A “)” closes a variation that was never opened.' });
        continue;
      }
      if (tk.type === 'open') {
        pos += 1;
        if (broken) { skipVariation(); continue; }
        const anchor = nodes.at(-1);
        if (!anchor) { errors.push({ line: tk.line, message: 'A variation “(” must come after the move it replaces.' }); skipVariation(); continue; }
        const variation = line(anchor.fenBefore, depth + 1);
        if (variation.nodes.length || variation.lead) anchor.variations.push(variation);
        continue;
      }
      pos += 1;
      if (broken) continue;
      if (tk.type === 'comment') {
        // Lichess-style [%cal …] / [%csl …] tags draw on the board after this move (or before the first).
        const found = extractCommentShapes(tk.text);
        for (const message of found.errors) errors.push({ line: tk.line, message });
        const target = nodes.length ? nodes.at(-1) : leadShapes;
        target.arrows = [...(target.arrows || []), ...found.arrows];
        target.circles = [...(target.circles || []), ...found.circles];
        if (nodes.length) nodes.at(-1).comment = [nodes.at(-1).comment, found.text].filter(Boolean).join(' ');
        else lead = [lead, found.text].filter(Boolean).join(' ');
        continue;
      }
      if (tk.type === 'number') { expect = { number: parseInt(tk.raw, 10), color: 'w' }; continue; }
      if (tk.type === 'number-black') { expect = { number: parseInt(tk.raw, 10), color: 'b' }; continue; }
      if (tk.type === 'black-marker') { if (expect) expect.color = 'b'; continue; }
      if (tk.type === 'nag' || tk.type === 'result') continue;
      const number = Number(game.fen().split(' ')[5]);
      const turn = game.turn();
      if (expect && (expect.number !== number || expect.color !== turn)) {
        errors.push({ line: tk.line, message: `The move number before “${tk.raw}” says ${expect.number}${expect.color === 'b' ? '...' : '.'} but it is ${turn === 'w' ? 'White' : 'Black'}’s move ${number}${turn === 'b' ? '...' : '.'} here. Check for a missing or extra move.` });
      }
      expect = null;
      const fenBefore = game.fen();
      const result = playSan(game, tk.raw);
      if (result.error) {
        errors.push({ line: tk.line, message: `${result.error}${nodes.length ? ` (after ${moveRef(nodes.at(-1))})` : ''}` });
        broken = true; // the rest of this line cannot be replayed reliably
        continue;
      }
      nodes.push({ san: result.move.san, color: result.move.color, number, fenBefore, fenAfter: game.fen(), comment: '', variations: [], line: tk.line });
    }
    if (depth > 0) errors.push({ line: tokens.at(-1)?.line || firstLine, message: 'A variation “(” is never closed with “)”.' });
    return { nodes, lead, leadShapes };
  }
  function skipVariation() {
    let depth = 1;
    while (pos < tokens.length && depth) { if (tokens[pos].type === 'open') depth += 1; if (tokens[pos].type === 'close') depth -= 1; pos += 1; }
  }
  const main = line(startFen, 0);
  return { ...main, errors };
}

export function moveRef(node) {
  return node.color === 'w' ? `${node.number}. ${node.san}` : `${node.number}...${node.san}`;
}
const bareSan = san => normalizeSan(san).replace(/[+#]/g, '');

// ---------------------------------------------------------------- text helpers

export function valueOf(seg) {
  if (!seg) return '';
  if (SINGLE_LINE.has(seg.key) && seg.inline) return seg.inline.trim();
  const lines = [seg.inline, ...seg.body.map(b => b.text)].map(l => l.replace(/\s+$/, '').replace(/^\s+/, ''));
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}
export function bodyText(lines) {
  const out = lines.map(l => l.text.trim());
  while (out.length && !out[0]) out.shift();
  while (out.length && !out.at(-1)) out.pop();
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}
/** "c3, O-O" or "- c3: message" lines → [{ move, feedback, line }]. */
function moveList(seg) {
  if (!seg) return [];
  const rows = [{ text: seg.inline, line: seg.line }, ...seg.body].filter(r => r.text.trim());
  const bulleted = rows.some(r => /^\s*[-*•]/.test(r.text));
  const items = [];
  for (const row of rows) {
    const text = row.text.trim();
    if (bulleted && !/^[-*•]/.test(text)) {
      if (items.length) items.at(-1).feedback = [items.at(-1).feedback, text].filter(Boolean).join('\n');
      else items.push({ move: '', feedback: text, line: row.line, bad: true });
      continue;
    }
    const content = text.replace(/^[-*•]\s*/, '');
    if (!bulleted && content.includes(',') && !/[:—–]/.test(content)) {
      for (const part of content.split(',')) if (part.trim()) items.push({ move: part.trim().replace(/^\d+\s*\.(\s*\.\.)?\s*/, ''), feedback: '', line: row.line });
      continue;
    }
    const m = content.match(/^(?:\d+\s*\.(?:\s*\.\.)?\s*)?(\S+?)(?:\s*(?::|—|–|\s-\s)\s*([\s\S]*))?$/);
    items.push({ move: m ? m[1] : content, feedback: m?.[2]?.trim() || '', line: row.line });
  }
  return items;
}

// ---------------------------------------------------------------- segmentation

export function segment(text, errors, { known = KNOWN, aliases = LABEL_ALIASES, first = 'Text before “# BOOK:”. Start the file with the TEMPLATE line and the book title.' } = {}) {
  const lines = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const segs = [];
  let current = null;
  lines.forEach((raw, index) => {
    const line = index + 1;
    if (/^\s*%%/.test(raw)) return;
    const m = LABEL_RE.exec(raw);
    if (m) {
      const name = m[2].replace(/\s+/g, ' ').trim();
      const key = aliases[name] || name;
      if (known.has(key)) {
        current = { key, name, inline: m[3].trim(), body: [], line };
        segs.push(current);
        return;
      }
      if (m[1] || name.length >= 2) {
        errors.push({ line, message: `Unknown label “${name}:”. Labels are written in capitals; if this is ordinary text, write it in normal case (e.g. “${name[0]}${name.slice(1).toLowerCase()}:”).` });
      }
    }
    if (!current) { if (raw.trim()) errors.push({ line, message: first }); return; }
    current.body.push({ text: raw, line });
  });
  return segs;
}

// ---------------------------------------------------------------- exercises

function retryCount(seg, fail) {
  if (!seg) return 0;
  const v = valueOf(seg).toLowerCase();
  const n = v.match(/\d+/);
  if (n) {
    const count = Number(n[0]);
    if (count < 1 || count > 10) { fail(seg.line, 'RETRY can reveal the answer after 1 to 10 tries.'); return 0; }
    return count;
  }
  if (/no retr|one attempt|single attempt|immediately|first mistake/.test(v)) return 1;
  if (/unlimited|another attempt|keep trying|allow|retry|try again|never|yes/.test(v)) return 0;
  fail(seg.line, `RETRY “${valueOf(seg)}” is not understood. Use “Allow another attempt”, “Reveal the answer after 2 tries”, or “No retry”.`);
  return 0;
}

/**
 * The CORRECT MOVES, WRONG MOVES and LINE of an EXERCISE (or a PUZZLE) from a position → a validated
 * exercise, or null when a problem was reported through `fail(line, message)`. [%cal] and [%csl] tags
 * in any message draw on the board when that move is played.
 */
export function buildExercise(f, fen, seg, fail) {
  const userColor = turnOf(fen);
  const correctFeedback = valueOf(f['CORRECT FEEDBACK']);
  const children = [];
  let ok = true;
  const add = (item, accepted) => {
    if (item.bad || !item.move) { fail(item.line, 'Write each move as “- c3: message” (one per line).'); ok = false; return; }
    const result = playSan(makeGame(fen), item.move);
    if (result.error) { fail(item.line, result.error); ok = false; return; }
    const existing = children.find(c => c.san === result.move.san);
    if (existing) {
      if ((existing.accepted !== false) !== accepted) fail(item.line, `${result.move.san} is listed as both correct and wrong.`);
      else fail(item.line, `${result.move.san} is listed twice.`);
      ok = false;
      return;
    }
    const drawn = extractCommentShapes(item.feedback);
    for (const message of drawn.errors) { fail(item.line, message); ok = false; }
    const message = /\[%c[as]l\s/i.test(item.feedback) ? drawn.text : item.feedback;
    children.push(withShapes({
      id: uuid(), san: result.move.san, automatic: false, accepted,
      explanation: accepted ? message || correctFeedback : '', feedback: accepted ? '' : message, children: [],
    }, drawn.arrows, drawn.circles));
  };
  for (const item of moveList(f['CORRECT MOVES'])) add(item, true);
  for (const item of moveList(f['WRONG MOVES'])) add(item, false);
  if (f.LINE) {
    const parsed = parseMovetext(valueOf(f.LINE), fen, f.LINE.inline ? f.LINE.line : (f.LINE.body.find(b => b.text.trim())?.line || f.LINE.line));
    if (parsed.errors.length) { for (const e of parsed.errors) fail(e.line, e.message); ok = false; }
    else if (parsed.nodes.some(n => n.variations.length)) { fail(f.LINE.line, 'Variations are not supported inside an exercise LINE. Use a separate EXERCISE for the alternative.'); ok = false; }
    else if (parsed.nodes.length) {
      const [first, ...rest] = parsed.nodes;
      let head = children.find(c => c.san === first.san);
      if (head?.accepted === false) { fail(f.LINE.line, `The LINE starts with ${first.san}, which is listed as a wrong move.`); ok = false; }
      if (!head) { head = { id: uuid(), san: first.san, automatic: false, accepted: true, explanation: first.comment || correctFeedback, feedback: '', children: [] }; children.push(head); }
      else if (first.comment && !head.explanation) head.explanation = first.comment;
      else if (first.comment && head.explanation !== first.comment) head.explanation = [head.explanation, first.comment].filter(Boolean).join(' ');
      if (first.arrows?.length || first.circles?.length) Object.assign(head, withShapes({}, first.arrows, first.circles));
      let parent = head;
      for (const node of rest) {
        const child = withShapes({ id: uuid(), san: node.san, automatic: node.color !== userColor, accepted: true, explanation: node.comment, feedback: '', children: [] }, node.arrows, node.circles);
        parent.children = [child];
        parent = child;
      }
    }
  }
  if (!ok) return null;
  if (!children.some(c => c.accepted !== false)) { fail(seg.line, `${seg.name} needs at least one correct move (CORRECT MOVES or LINE).`); return null; }
  const exercise = {
    version: 1, startingFen: fen, userColor,
    incorrectFeedback: valueOf(f['WRONG FEEDBACK']) || 'That is not the move we are looking for. Try again.',
    revealCorrectMove: false, revealAfter: retryCount(f.RETRY, fail), hint: valueOf(f.HINT),
    root: { id: 'root', children },
  };
  try { validateExercise(exercise); } catch (error) { fail(seg.line, error.message); return null; }
  return exercise;
}

// ---------------------------------------------------------------- main parser

/**
 * Parse a book. Returns { book, chapters, errors, warnings, stats }.
 * `chapters[].lessons[].steps` are ready-to-save step blocks; import only when `errors` is empty.
 */
const QUIZ_POINTS_AT_BOARD = /\b(above|below|this board|this position|the diagram|the last exercise|the first exercise|the previous (exercise|board|position)|on the (first|second|third|last) board|in the line (above|you))\b/i;

export function parseBookText(text) {
  const errors = [];
  const warnings = [];
  const book = { title: '', author: '', description: '', category: 'Openings', categories: ['Openings'], level: 'Beginner', language: 'en', price: 0, expectedHours: null, objectives: [] };
  const chapters = [];
  const segs = segment(text, errors);
  if (!String(text || '').trim()) errors.push({ line: 1, message: 'The file is empty.' });

  let chapter = null;
  let lesson = null;
  let step = null;
  let pendingTitle = null;
  const bookSequences = [];
  let chapterSequences = [];
  let lessonSequences = [];
  let sawBook = false;
  let brokenMoves = 0; // first line of a MOVES block in this lesson that could not be replayed

  const where = () => {
    if (lesson) return `Chapter ${chapters.length} “${chapter.title}” › Lesson ${chapter.lessons.length} “${lesson.title}”`;
    if (chapter) return `Chapter ${chapters.length} “${chapter.title}”`;
    return 'Book information';
  };
  const fail = (line, message) => { if (lesson) lesson.failed = true; errors.push({ line, where: where(), message }); };
  const warn = (line, message) => warnings.push({ line, where: where(), message });
  const push = block => { lesson.steps.push(block); };

  function closeLesson() {
    flushStep();
    if (!lesson) return;
    if (!lesson.steps.length && !lesson.failed) fail(lesson.line, `Lesson “${lesson.title}” has no content. Add TEXT, MOVES, EXERCISE or QUIZ steps.`);
    if (lesson.steps.length > MAX_STEPS_PER_LESSON) fail(lesson.line, `Lesson “${lesson.title}” has ${lesson.steps.length} steps; the limit is ${MAX_STEPS_PER_LESSON}. Split it into two lessons.`);
    chapterSequences = [...chapterSequences, ...lessonSequences];
    lessonSequences = [];
    brokenMoves = 0;
    lesson = null;
  }
  function closeChapter() {
    closeLesson();
    if (chapter && !chapter.lessons.length) fail(chapter.line, `Chapter “${chapter.title}” has no lessons.`);
    bookSequences.push(...chapterSequences);
    chapterSequences = [];
  }

  function register(nodes) {
    lessonSequences.push(nodes.map(n => ({ number: n.number, color: n.color, san: bareSan(n.san), fenAfter: n.fenAfter })));
  }

  /** "After 3...Bc5", "After 1. e4 e5", "Start", "Board above" (the lesson's last BOARD), a set-up ("White: Ke1, e4; Black: Ke8"), or a FEN → FEN. */
  function resolvePosition(ref, line) {
    const s = String(ref || '').trim();
    if (!s) { fail(line, 'A position is required here (for example “After 3...Bc5”, “Start”, “White: Ke1, e4; Black: Ke8”, or a FEN).'); return null; }
    if (/^(start|starting position|initial position)$/i.test(s)) return START_FEN;
    if (/^(the\s+)?(board\s+above|previous\s+board|same\s+(as\s+(the\s+)?)?board(\s+above)?)\.?$/i.test(s)) {
      const board = lesson?.lastBoard;
      if (!board) { fail(line, `“${s}” needs a BOARD earlier in this lesson. Add a BOARD step above, or write the position here.`); return null; }
      if (!board.fen) { fail(line, `“${s}” refers to the BOARD on line ${board.line}, which has an error. Fix that error first.`); return null; }
      return board.fen;
    }
    if (looksLikeSetup(s)) {
      const setup = parseSetup(s);
      if (setup.error) { fail(line, setup.error); return null; }
      const problem = positionProblem(setup.fen);
      if (problem) { fail(line, `This set-up cannot be used: ${problem}`); return null; }
      return setup.fen;
    }
    if (s.includes('/')) {
      const fen = s.replace(/^fen\s*:?\s*/i, '');
      if (!safeGame(fen)) { fail(line, `“${fen}” is not a valid FEN.`); return null; }
      const problem = positionProblem(fen);
      if (problem) { fail(line, `This FEN cannot be played: ${problem}`); return null; }
      return makeGame(fen).fen();
    }
    const after = s.match(/^after\s+(.+)$/i);
    const body = after ? after[1] : s;
    const { tokens } = tokenize(body, line);
    const moves = tokens.filter(t => t.type === 'move');
    if (!moves.length) { fail(line, `“${s}” is not a position. Write “After 3...Bc5”, “Start”, a set-up such as “White: Ke1, e4; Black: Ke8”, or a FEN.`); return null; }
    if (moves.length === 1 && after) {
      const numberTok = tokens.find(t => t.type === 'number' || t.type === 'number-black');
      const color = tokens.some(t => t.type === 'number-black' || t.type === 'black-marker') ? 'b' : numberTok ? 'w' : null;
      const number = numberTok ? parseInt(numberTok.raw, 10) : null;
      const san = bareSan(moves[0].raw);
      const matches = scope => {
        const fens = new Map();
        for (const seq of scope) for (const m of seq) if (m.san === san && (number === null || m.number === number) && (color === null || m.color === color)) fens.set(m.fenAfter, m);
        return fens;
      };
      for (const [label, scope] of [['this lesson', lessonSequences], ['this chapter', chapterSequences], ['this book', bookSequences]]) {
        const found = matches(scope);
        if (found.size === 1) return [...found.keys()][0];
        if (found.size > 1) {
          fail(line, `“${s}” matches ${found.size} different positions in ${label}. Write the full sequence instead (for example “After 1. e4 e5 2. Nf3 …”) or give a FEN.`);
          return null;
        }
      }
      fail(line, brokenMoves
        ? `“${s}” could not be found because the MOVES block with the error on line ${brokenMoves} stops early. Fix that error first.`
        : `“${s}” was not found in an earlier MOVES block. Add the moves to a MOVES step first, or write the full sequence (“After 1. e4 e5 …”) or a FEN.`);
      return null;
    }
    const parsed = parseMovetext(body, START_FEN, line);
    if (parsed.errors.length) { for (const e of parsed.errors) fail(e.line, e.message); return null; }
    return parsed.nodes.at(-1).fenAfter;
  }

  function player(seg, fallback) {
    if (!seg) return fallback;
    const v = valueOf(seg).toLowerCase();
    if (/^w(hite)?$/.test(v)) return 'w';
    if (/^b(lack)?$/.test(v)) return 'b';
    fail(seg.line, `PLAYER must be White or Black, not “${valueOf(seg)}”.`);
    return fallback;
  }

  /** ARROWS: and CIRCLES: of a step, plus any drawn by [%cal]/[%csl] before the first move. */
  function shapesOf(f, extra = {}) {
    const arrows = [...(extra.arrows || [])];
    const circles = [...(extra.circles || [])];
    if (f.ARROWS) {
      const parsed = parseArrowList(valueOf(f.ARROWS));
      for (const message of parsed.errors) fail(f.ARROWS.line, message);
      arrows.push(...parsed.arrows);
    }
    if (f.CIRCLES) {
      const parsed = parseCircleList(valueOf(f.CIRCLES));
      for (const message of parsed.errors) fail(f.CIRCLES.line, message);
      circles.push(...parsed.circles);
    }
    return { arrows, circles };
  }

  function lineSteps(nodes, lead, fields, start, title, userColor, variationOf, startShapes = {}) {
    const steps = [];
    const explanation = [lead, valueOf(fields.EXPLANATION), fields._extra].filter(Boolean).join('\n\n');
    steps.push(withShapes({
      id: uuid(), type: 'line', title: title || '', fen: start,
      moves: nodes.map(n => withShapes({ san: n.san, color: n.color, fen: n.fenBefore, explanation: n.comment }, n.arrows, n.circles)),
      userColor, explanation,
    }, startShapes.arrows, startShapes.circles));
    register(nodes);
    // Each variation becomes its own playable line, right after the line it branches from.
    nodes.forEach(node => {
      for (const variation of node.variations) {
        const label = `Variation: ${moveRef(variation.nodes[0] || node)} instead of ${moveRef(node)}`;
        if (!variation.nodes.length) continue;
        steps.push(...lineSteps(variation.nodes, variation.lead, {}, node.fenBefore, label, userColor, node, variation.leadShapes));
      }
    });
    void variationOf;
    return steps;
  }

  function flushStep() {
    if (!step) return;
    const s = step;
    step = null;
    const f = s.fields;
    const title = valueOf(f.TITLE) || s.title || '';
    const main = [valueOf(s.seg), f._extra].filter(Boolean).join('\n\n');
    const continueText = valueOf(f.CONTINUE);

    if (s.key === 'TEXT' || s.key === 'CONTINUE') {
      if (!main) { fail(s.seg.line, `${s.seg.name} is empty.`); return; }
      push({ id: uuid(), type: 'text', title, explanation: main });
      return;
    }
    if (s.key === 'MOVES') {
      const start = f.START ? resolvePosition(valueOf(f.START), f.START.line) : START_FEN;
      if (!start) return;
      const movetext = valueOf(s.seg);
      if (!movetext) { fail(s.seg.line, 'MOVES is empty. Write the moves under it, e.g. “1. e4 e5 2. Nf3”.'); return; }
      const parsed = parseMovetext(movetext, start, s.seg.inline ? s.seg.line : (s.seg.body.find(b => b.text.trim())?.line || s.seg.line));
      if (parsed.errors.length) {
        for (const e of parsed.errors) fail(e.line, e.message);
        if (parsed.nodes.length) register(parsed.nodes);
        brokenMoves = brokenMoves || parsed.errors[0].line;
        return;
      }
      if (!parsed.nodes.length) { fail(s.seg.line, 'MOVES contains no moves.'); return; }
      for (const block of lineSteps(parsed.nodes, parsed.lead, { EXPLANATION: f.EXPLANATION, _extra: '' }, start, title, player(f.PLAYER, turnOf(start)), undefined, shapesOf(f, parsed.leadShapes))) push(block);
      return;
    }
    if (s.key === 'BOARD') {
      const fen = resolvePosition(s.seg.inline, s.seg.line);
      lesson.lastBoard = { fen, line: s.seg.line };
      if (!fen) return;
      const explanation = [bodyText(s.seg.body), valueOf(f.EXPLANATION), f._extra].filter(Boolean).join('\n\n');
      if (!explanation) warn(s.seg.line, 'This BOARD has no text. Students will only see the position.');
      const { arrows, circles } = shapesOf(f);
      push(withShapes({ id: uuid(), type: 'position', title, fen, userColor: player(f.PLAYER, turnOf(fen)), explanation }, arrows, circles));
      return;
    }
    if (s.key === 'IMAGE' || s.key === 'VIDEO') {
      const url = s.seg.inline.trim();
      if (s.key === 'VIDEO' && !youtubeId(url)) { fail(s.seg.line, 'VIDEO needs a YouTube link on the same line.'); return; }
      if (!/^https:\/\//i.test(url) && !url.startsWith('/media/')) { fail(s.seg.line, `${s.key} needs an https:// link on the same line.`); return; }
      push({ id: uuid(), type: s.key === 'VIDEO' ? 'youtube' : 'image', title, url, explanation: [bodyText(s.seg.body), valueOf(f.EXPLANATION), f._extra].filter(Boolean).join('\n\n') });
      return;
    }
    if (s.key === 'EXERCISE') {
      if (!f.POSITION) { fail(s.seg.line, 'EXERCISE needs a POSITION (for example “POSITION: After 3...Bc5”).'); return; }
      const fen = resolvePosition(valueOf(f.POSITION), f.POSITION.line);
      if (!fen) return;
      const exercise = buildExercise(f, fen, s.seg, fail);
      if (!exercise) return;
      push({ id: uuid(), type: 'exercise', title: title || s.seg.inline, explanation: valueOf(f.QUESTION) || bodyText(s.seg.body) || f._extra || '', solution: valueOf(f.SOLUTION), exercise });
      if (continueText) push({ id: uuid(), type: 'text', title: '', explanation: continueText });
      return;
    }
    if (s.key === 'QUIZ') {
      const fen = f.POSITION ? resolvePosition(valueOf(f.POSITION), f.POSITION.line) : null;
      if (f.POSITION && !fen) return;
      const options = [];
      const optionRows = f.OPTIONS ? [{ text: f.OPTIONS.inline, line: f.OPTIONS.line }, ...f.OPTIONS.body].filter(r => r.text.trim()) : [];
      if (!optionRows.length) { fail(s.seg.line, 'QUIZ needs OPTIONS, one per line (“A. First answer”).'); return; }
      for (const row of optionRows) {
        const text = row.text.trim();
        const lettered = text.match(/^([A-Za-z])[.)]\s+(.+)$/);
        const bullet = text.match(/^[-*•]\s+(.+)$/);
        if (lettered) {
          const id = lettered[1].toLowerCase();
          if (options.some(o => o.id === id)) { fail(row.line, `Answer ${id.toUpperCase()} appears twice.`); return; }
          options.push({ id, text: lettered[2].trim(), feedback: '' });
        } else if (bullet) options.push({ id: String.fromCharCode(97 + options.length), text: bullet[1].trim(), feedback: '' });
        else if (options.length) options.at(-1).text += ` ${text}`;
        else { fail(row.line, 'Write each answer on its own line as “A. answer”.'); return; }
      }
      if (options.length > 10) { fail(f.OPTIONS.line, 'A quiz can have at most 10 answers.'); return; }
      if (!f['CORRECT ANSWER']) { fail(s.seg.line, 'QUIZ needs a CORRECT ANSWER (the letter, e.g. “A”).'); return; }
      const answerText = valueOf(f['CORRECT ANSWER']);
      const correct = [];
      const byText = options.find(o => o.text.toLowerCase() === answerText.toLowerCase());
      if (byText) correct.push(byText.id);
      else {
        for (const part of answerText.split(/\s*(?:,|;|\band\b|\s)\s*/i).filter(Boolean)) {
          const id = part.replace(/[.)]$/, '').toLowerCase();
          if (!options.some(o => o.id === id)) { fail(f['CORRECT ANSWER'].line, `CORRECT ANSWER “${part}” is not one of the options.`); return; }
          if (!correct.includes(id)) correct.push(id);
        }
      }
      for (const item of moveList(f['OPTION FEEDBACK'])) {
        const id = item.move.replace(/[.)]$/, '').toLowerCase();
        const option = options.find(o => o.id === id);
        if (!option) { fail(item.line, `OPTION FEEDBACK refers to “${item.move}”, which is not an option.`); return; }
        option.feedback = item.feedback;
      }
      const quiz = {
        id: uuid(), type: 'quiz', title: title || s.seg.inline,
        explanation: valueOf(f.QUESTION) || bodyText(s.seg.body) || f._extra || '',
        ...(fen ? { fen, userColor: turnOf(fen) } : {}),
        options, correct,
        successMessage: valueOf(f.EXPLANATION), wrongFeedback: valueOf(f['WRONG FEEDBACK']), hint: valueOf(f.HINT),
      };
      const issues = quizIssues(quiz);
      if (issues.length) { fail(s.seg.line, issues.join(' ')); return; }
      if (!fen && QUIZ_POINTS_AT_BOARD.test(quiz.explanation)) warn(s.seg.line, 'This quiz points at a board (“above”, “the board”, “the last exercise”…) but has no POSITION:. Add POSITION: so the student sees the board with the question.');
      push(quiz);
      if (continueText) push({ id: uuid(), type: 'text', title: '', explanation: continueText });
    }
  }

  for (const seg of segs) {
    const { key } = seg;
    const extraText = SINGLE_LINE.has(key) && seg.inline ? bodyText(seg.body) : '';
    if (key === 'TEMPLATE') {
      const version = seg.inline.match(/(\d+)\.(\d+)/);
      if (!version) fail(seg.line, 'The TEMPLATE line should name the template version, e.g. “Chess Arena Book Template 1.0”.');
      else if (version[1] !== TEMPLATE_VERSION.split('.')[0]) fail(seg.line, `This file uses template version ${version[0]}; this importer reads version ${TEMPLATE_VERSION}. Download the current template.`);
      continue;
    }
    if (key === 'BOOK') {
      if (sawBook) { fail(seg.line, 'A file can contain only one “# BOOK:”.'); continue; }
      sawBook = true;
      book.title = seg.inline || valueOf(seg);
      if (seg.inline && extraText) fail(seg.line, 'Put the book description under DESCRIPTION:.');
      continue;
    }
    if (BOOK_LABELS.includes(key)) {
      if (chapter) { fail(seg.line, `${key}: belongs to the book information at the top, before the first chapter.`); continue; }
      if (!sawBook) { fail(seg.line, `Write “# BOOK: title” before ${key}:.`); continue; }
      if (extraText) fail(seg.line, `${key}: takes a single line. Put longer text under DESCRIPTION:.`);
      const value = valueOf(seg);
      if (key === 'AUTHOR') book.author = value;
      if (key === 'DESCRIPTION') book.description = value;
      if (key === 'CATEGORY') {
        book.categories = [...new Set(value.split(',').map(c => c.trim()).filter(Boolean))];
        if (!book.categories.length) book.categories = ['Openings'];
        if (book.categories.length > 8) fail(seg.line, 'CATEGORY can list at most 8 categories.');
        book.category = book.categories[0];
      }
      if (key === 'HOURS') {
        const hours = value === '' ? null : Number(value.replace(/s*h(ours?)?$/i, ''));
        if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 1000)) fail(seg.line, `HOURS must be a number of hours like 6 or 2.5, not “${value}”.`); else book.expectedHours = hours;
      }
      if (key === 'LEVEL') {
        const level = LEVELS.find(l => l.toLowerCase() === value.toLowerCase());
        if (!level) fail(seg.line, `LEVEL must be Beginner, Intermediate or Advanced, not “${value}”.`); else book.level = level;
      }
      if (key === 'LANGUAGE') {
        if (/^(en|english)$/i.test(value)) book.language = 'en';
        else if (/^(ar|arabic|العربية)$/i.test(value)) book.language = 'ar';
        else fail(seg.line, `LANGUAGE must be English or Arabic, not “${value}”.`);
      }
      if (key === 'PRICE') {
        const price = value === '' || /^free$/i.test(value) ? 0 : Number(value.replace(/^\$/, ''));
        if (!Number.isFinite(price) || price < 0) fail(seg.line, `PRICE must be a number like 19.99 or 0, not “${value}”.`); else book.price = price;
      }
      if (key === 'LEARN') book.objectives = valueOf(seg).split('\n').map(l => l.replace(/^[-*•]\s*/, '').trim()).filter(Boolean);
      continue;
    }
    if (key === 'CHAPTER') {
      if (!sawBook) fail(seg.line, 'Write “# BOOK: title” before the first chapter.');
      closeChapter();
      chapter = { title: seg.inline || valueOf(seg), line: seg.line, lessons: [] };
      chapters.push(chapter);
      if (!chapter.title) fail(seg.line, 'Every chapter needs a title: “## CHAPTER: title”.');
      if (seg.inline && extraText) fail(seg.body.find(b => b.text.trim()).line, 'Text directly under a chapter is not part of any lesson. Start a “### LESSON:” first.');
      continue;
    }
    if (key === 'LESSON') {
      if (!chapter) { fail(seg.line, 'A lesson must be inside a chapter. Add “## CHAPTER: title” above it.'); continue; }
      closeLesson();
      lesson = { title: seg.inline, intro: bodyText(seg.body), line: seg.line, steps: [] };
      chapter.lessons.push(lesson);
      if (!lesson.title) fail(seg.line, 'Every lesson needs a title: “### LESSON: title”.');
      continue;
    }
    if (!lesson) {
      fail(seg.line, chapter ? `${seg.name}: must be inside a lesson. Start a “### LESSON:” first.` : `${seg.name}: must be inside a chapter and lesson.`);
      continue;
    }
    if (key === 'INTRO') { lesson.intro = [lesson.intro, valueOf(seg)].filter(Boolean).join('\n\n'); continue; }
    if (key === 'SECTION') {
      flushStep();
      const body = bodyText(seg.body);
      if (body) push({ id: uuid(), type: 'text', title: seg.inline, explanation: body });
      else pendingTitle = seg.inline;
      continue;
    }
    if (Object.hasOwn(STEP_LABELS, key) && !(key === 'CONTINUE' && step && STEP_LABELS[step.key].includes('CONTINUE'))) {
      flushStep();
      step = { key, seg, fields: {}, title: pendingTitle };
      pendingTitle = null;
      continue;
    }
    const stepHasContent = step && (bodyText(step.seg.body) || (!SINGLE_LINE.has(step.key) && step.seg.inline) || Object.keys(step.fields).length);
    if (key === 'TITLE' && step && stepHasContent) {
      flushStep();
      pendingTitle = seg.inline || valueOf(seg);
      if (extraText) { push({ id: uuid(), type: 'text', title: pendingTitle, explanation: extraText }); pendingTitle = null; }
      continue;
    }
    if (step && STEP_LABELS[step.key].includes(key)) {
      if (step.fields[key]) { fail(seg.line, `${key}: appears twice in this ${step.key}.`); continue; }
      step.fields[key] = seg;
      if (extraText) step.fields._extra = [step.fields._extra, extraText].filter(Boolean).join('\n\n');
      continue;
    }
    if (step?.key === 'EXERCISE' && key === 'EXPLANATION') {
      if (step.fields.SOLUTION) fail(seg.line, 'Use either SOLUTION or EXPLANATION in an exercise, not both.');
      else step.fields.SOLUTION = seg;
      continue;
    }
    if (key === 'TITLE') {
      flushStep();
      pendingTitle = seg.inline || valueOf(seg);
      if (extraText) { push({ id: uuid(), type: 'text', title: pendingTitle, explanation: extraText }); pendingTitle = null; }
      continue;
    }
    if (key === 'EXPLANATION') {
      flushStep();
      step = { key: 'TEXT', seg, fields: {}, title: pendingTitle };
      pendingTitle = null;
      continue;
    }
    fail(seg.line, step
      ? `${key}: is not part of ${step.key}. ${step.key} accepts: ${STEP_LABELS[step.key].join(', ') || 'only its own text'}.`
      : `${key}: must follow the step it belongs to (EXERCISE, QUIZ, MOVES or BOARD).`);
  }
  closeChapter();
  if (pendingTitle) warnings.push({ line: segs.at(-1)?.line || 1, where: 'End of file', message: `The title “${pendingTitle}” is not followed by any step.` });

  if (!sawBook) errors.unshift({ line: 1, where: 'Book information', message: 'The file has no “# BOOK: title” line.' });
  else if (!book.title.trim()) errors.unshift({ line: 1, where: 'Book information', message: 'The book needs a title.' });
  if (sawBook && !chapters.length) errors.push({ line: segs.at(-1)?.line || 1, where: 'Book information', message: 'The book has no chapters. Add “## CHAPTER: title” and lessons under it.' });
  if (sawBook && !book.description) warnings.push({ line: 1, where: 'Book information', message: 'There is no DESCRIPTION. You will need one before publishing.' });
  if (sawBook && !book.author) warnings.push({ line: 1, where: 'Book information', message: 'There is no AUTHOR.' });

  const allSteps = chapters.flatMap(c => c.lessons.flatMap(l => l.steps));
  const stats = {
    chapters: chapters.length,
    lessons: chapters.reduce((n, c) => n + c.lessons.length, 0),
    steps: allSteps.length,
    exercises: allSteps.filter(b => b.type === 'exercise').length,
    quizzes: allSteps.filter(b => b.type === 'quiz').length,
    boards: allSteps.filter(b => b.fen || b.type === 'exercise').length,
    moves: allSteps.reduce((n, b) => n + (b.moves?.length || 0), 0),
  };
  const quizzes = allSteps.filter(b => b.type === 'quiz' && b.correct.length === 1);
  if (quizzes.length >= 8) {
    const spread = {};
    for (const q of quizzes) spread[q.correct[0]] = (spread[q.correct[0]] || 0) + 1;
    const [letter, count] = Object.entries(spread).sort((a, b) => b[1] - a[1])[0];
    if (count / quizzes.length > 0.6) warnings.push({ line: 1, where: 'Quizzes', message: `${count} of ${quizzes.length} quizzes have the answer “${letter.toUpperCase()}”. Students will learn to guess it. Spread the correct answer over A, B, C and D.` });
  }
  stats.estimatedHours = estimateHours(chapters);
  if (book.expectedHours && (book.expectedHours > stats.estimatedHours * 2 || book.expectedHours < stats.estimatedHours / 2)) {
    warnings.push({ line: 1, where: 'Book information', message: `HOURS is ${book.expectedHours}, but the content takes about ${stats.estimatedHours} hours (reading, playing every line, exercises and quizzes). Use a realistic number so students trust the estimate.` });
  }
  errors.sort((a, b) => a.line - b.line);
  return {
    book,
    chapters: chapters.map(c => ({ title: c.title, lessons: c.lessons.map(l => ({ title: l.title, intro: l.intro, steps: l.steps })) })),
    errors, warnings, stats,
  };
}
