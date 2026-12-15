/** A worker thread: reading a pack of hundreds of puzzles takes seconds, and the site must keep answering meanwhile. */
import { parentPort, workerData } from 'node:worker_threads';
import { parsePuzzleText } from '../../src/import/puzzleText.js';
import { catalogOf } from '../../src/puzzles/themes.js';

parentPort.postMessage(parsePuzzleText(workerData.text, catalogOf(workerData.categories)));
