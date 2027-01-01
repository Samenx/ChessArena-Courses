/**
 * Turn a PGN file (several games, or a Lichess study export) into course chapters: each game or
 * study chapter becomes a lesson whose main line and variations are playable line steps, with the
 * PGN comments as move notes. Pure: runs in the browser (preview) and on the server (import).
 */
import { parseMovetext, moveRef } from './bookText.js';
import { START_FEN, uuid } from '../lib/chess.js';
import { withShapes } from '../lib/shapes.js';

const MAX_GAMES = 200;

/** Splits a PGN file into games (a game starts at a header block). */
export function splitGames(text) {
  const clean = String(text || '').replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const parts = clean.split(/\n\s*\n(?=\[)/).map(part => part.trim()).filter(Boolean);
  return parts.filter(part => /\S/.test(part.replace(/^\s*\[[^\]]*\]\s*$/gm, '')) || /^\s*\[/.test(part));
}

export function readHeaders(game) {
  const headers = {};
  for (const match of game.matchAll(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) headers[match[1]] = match[2].replace(/\\"/g, '"');
  return headers;
}

const movetextOf = game => game.replace(/^\s*\[[^\]]*\]\s*$/gm, '').trim();

/** A readable lesson title from the headers of one game or study chapter. */
export function lessonTitle(headers, index) {
  if (headers.ChapterName) return headers.ChapterName;
  const event = headers.Event || '';
  const studyChapter = event.match(/^[^:]+:\s*(.+)$/); // Lichess: "Study name: Chapter name"
  if (studyChapter && headers.Site?.includes('lichess.org/study')) return studyChapter[1];
  const players = headers.White && headers.Black && headers.White !== '?' && headers.Black !== '?' ? `${headers.White} – ${headers.Black}` : '';
  if (players) return [players, headers.Date && !headers.Date.startsWith('?') ? headers.Date.slice(0, 4) : ''].filter(Boolean).join(', ');
  if (event && event !== '?') return event;
  return `Lesson ${index + 1}`;
}

function lineSteps(nodes, lead, start, title, userColor, shapes = {}) {
  const steps = [withShapes({
    id: uuid(), type: 'line', title, fen: start,
    // the arrows and circles drawn in a study come along
    moves: nodes.map(n => withShapes({ san: n.san, color: n.color, fen: n.fenBefore, explanation: n.comment }, n.arrows, n.circles)),
    userColor, explanation: lead || '',
  }, shapes.arrows, shapes.circles)];
  for (const node of nodes) {
    for (const variation of node.variations) {
      if (!variation.nodes.length) continue;
      steps.push(...lineSteps(variation.nodes, variation.lead, node.fenBefore, `Variation: ${moveRef(variation.nodes[0])} instead of ${moveRef(node)}`, userColor, variation.leadShapes));
    }
  }
  return steps;
}

/**
 * Returns { title, chapters: [{ title, lessons: [{ title, intro, steps }] }], errors: [{ game, message }], stats }.
 * Games with errors are left out and listed; the rest still import.
 */
export function pgnToCourse(text, { title = '' } = {}) {
  const games = splitGames(text);
  const errors = [];
  const lessons = [];
  if (!games.length) errors.push({ game: 0, message: 'No games were found. A PGN file has header lines like [Event "…"] followed by moves.' });
  if (games.length > MAX_GAMES) errors.push({ game: 0, message: `Only the first ${MAX_GAMES} games are imported.` });
  let steps = 0;
  games.slice(0, MAX_GAMES).forEach((game, index) => {
    const headers = readHeaders(game);
    const start = headers.FEN || START_FEN;
    const name = lessonTitle(headers, index).slice(0, 180);
    let parsed;
    try { parsed = parseMovetext(movetextOf(game), start); } catch (error) { errors.push({ game: index + 1, title: name, message: error.message }); return; }
    if (parsed.errors.length) { errors.push({ game: index + 1, title: name, message: parsed.errors[0].message }); return; }
    if (!parsed.nodes.length && !parsed.lead) { errors.push({ game: index + 1, title: name, message: 'This game has no moves.' }); return; }
    const userColor = headers.Orientation === 'black' ? 'b' : (start.split(' ')[1] === 'b' && !parsed.nodes.length ? 'b' : 'w');
    const lessonSteps = parsed.nodes.length
      ? lineSteps(parsed.nodes, parsed.lead, start, name, userColor, parsed.leadShapes)
      : [{ id: uuid(), type: 'text', title: name, explanation: parsed.lead }];
    steps += lessonSteps.length;
    lessons.push({ title: name, intro: '', steps: lessonSteps });
  });
  const firstEvent = games.length ? readHeaders(games[0]).Event || '' : '';
  const studyName = firstEvent.includes(':') ? firstEvent.split(':')[0].trim() : '';
  const courseTitle = (title || studyName || 'Imported course').slice(0, 180);
  return {
    title: courseTitle,
    chapters: lessons.length ? [{ title: courseTitle, lessons }] : [],
    errors,
    stats: { games: games.length, lessons: lessons.length, steps },
  };
}

/** Public Lichess study id from a study address, or '' when it is not one. */
export function lichessStudyId(input) {
  const match = String(input || '').trim().match(/^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/([A-Za-z0-9]{8})(?:\/[A-Za-z0-9]{8})?\/?(?:[?#].*)?$/);
  return match ? match[1] : '';
}
