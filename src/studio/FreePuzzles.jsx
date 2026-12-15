import React, { useMemo, useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { lessonPuzzles } from '../courses/lessonPuzzles.js';
import MiniBoard from '../ui/MiniBoard.jsx';

/**
 * Which of a book's puzzles anyone may play without buying it. Every puzzle is a square, as readers see
 * it in Road to Queen: click one to open or lock it. Puzzles of a free sample lesson are always open.
 */
export default function FreePuzzles({ book, paid, value, onChange }) {
  const chapters = useMemo(() => {
    let number = 0;
    return (book.chapterList || []).map(chapter => ({
      id: chapter.id, title: chapter.title,
      puzzles: (chapter.lessons || []).flatMap(lesson => lessonPuzzles(lesson).map(puzzle => ({ ...puzzle, number: ++number, lesson }))),
    })).filter(chapter => chapter.puzzles.length);
  }, [book.chapterList]);
  const all = chapters.flatMap(chapter => chapter.puzzles);
  const [shown, setShown] = useState(null);
  if (!all.length) return null;
  const free = new Set(value);
  const sample = puzzle => puzzle.lesson.isPreview === true;
  const isFree = puzzle => sample(puzzle) || free.has(puzzle.key);
  const save = next => onChange(all.filter(puzzle => next.has(puzzle.key) && !sample(puzzle)).map(puzzle => puzzle.key));
  const toggle = puzzle => { const next = new Set(free); if (!next.delete(puzzle.key)) next.add(puzzle.key); save(next); };
  const setMany = (puzzles, open) => { const next = new Set(free); for (const puzzle of puzzles) open ? next.add(puzzle.key) : next.delete(puzzle.key); save(next); };
  const count = all.filter(isFree).length;
  const current = all.find(puzzle => puzzle.key === shown) || all.find(isFree) || all[0];
  const fen = current.step.type === 'position' ? current.step.fen : current.step.exercise.startingFen;
  return (
    <div className="field free-puzzles">
      <span className="field-label">Free puzzles <i>{count} of {all.length} open to everyone</i></span>
      <span className="field-hint">These are the puzzles of Road to Queen. Click a square to open it to visitors, or to lock it again for people who own the book.{paid ? '' : ' This book is free, so readers who enroll get them all anyway.'} The other language edition follows automatically.</span>
      <div className="inline-form">
        <button type="button" className="btn btn-sm" onClick={() => save(new Set(chapters.map(chapter => chapter.puzzles[0].key)))}>First of every chapter</button>
        <button type="button" className="btn btn-sm" onClick={() => save(new Set(all.slice(0, 10).map(puzzle => puzzle.key)))}>First 10</button>
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => setMany(all, true)}>All free</button>
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => save(new Set())}>Lock all</button>
      </div>
      <div className="free-puzzles-body">
        <div className="free-puzzles-chapters">
          {chapters.map(chapter => {
            const open = chapter.puzzles.filter(isFree).length;
            return (
              <section key={chapter.id}>
                <h4><span dir="auto">{chapter.title}</span>
                  <button type="button" className="link small" onClick={() => setMany(chapter.puzzles, open < chapter.puzzles.length)}>{open < chapter.puzzles.length ? 'Open all' : 'Lock all'}</button></h4>
                <div className="road-squares">
                  {chapter.puzzles.map((puzzle, i) => {
                    const on = isFree(puzzle);
                    return (
                      <button key={puzzle.key} type="button" aria-pressed={on} disabled={sample(puzzle)}
                        className={`road-square ${(Math.floor(i / 8) + (i % 8)) % 2 ? 'is-dark' : ''} ${on ? 'is-free' : 'is-paid'} ${current.key === puzzle.key ? 'is-shown' : ''}`}
                        title={sample(puzzle) ? 'Free with its sample lesson' : puzzle.lesson.title}
                        aria-label={`Puzzle ${puzzle.number}, ${puzzle.lesson.title}: ${on ? 'free' : 'locked'}`}
                        onMouseEnter={() => setShown(puzzle.key)} onFocus={() => setShown(puzzle.key)} onClick={() => { setShown(puzzle.key); toggle(puzzle); }}>
                        {on ? <LockOpen size={14} /> : <Lock size={12} />}
                        <small>{puzzle.number}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
        <figure className="free-puzzles-preview">
          <MiniBoard fen={fen} flipped={fen.split(' ')[1] === 'b'} />
          <figcaption>
            <b>Puzzle {current.number}</b> <span className={isFree(current) ? 'is-ok' : 'muted'}>{isFree(current) ? 'Free' : 'Locked'}</span>
            <span dir="auto">{current.step.title || current.step.explanation || current.lesson.title}</span>
            <small className="muted" dir="auto">{current.lesson.title}{sample(current) ? '. Free because this is a sample lesson; change it in the lesson.' : ''}</small>
          </figcaption>
        </figure>
      </div>
    </div>
  );
}
