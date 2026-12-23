import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Download, Eye, FileText, FileUp, Globe, Image as ImageIcon, ListChecks, Target, TriangleAlert } from 'lucide-react';
import { api } from '../app/api.js';
import { parseBookText } from '../import/bookText.js';
import { EXAMPLE_TEXT, SYNTAX, TEMPLATE_TEXT, TEMPLATE_VERSION } from '../import/template.js';
import { pagesFromSteps, stepKind, STEP_KINDS } from '../courses/steps.js';
import { editionsOf, studioBooks } from '../courses/editions.js';
import { moveLabel, uuid } from '../lib/chess.js';
import LessonReader from '../reader/LessonReader.jsx';
import MiniBoard from '../ui/MiniBoard.jsx';
import { BookCover } from '../ui/common.jsx';
import { formatMoney } from '../commerce/money.js';

const KIND_ICON = { explain: FileText, exercise: Target, quiz: ListChecks, media: ImageIcon };

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const downloadTemplate = () => download(`chess-arena-book-template-${TEMPLATE_VERSION}.txt`, TEMPLATE_TEXT);
export const downloadExample = () => download(`chess-arena-example-book-${TEMPLATE_VERSION}.txt`, EXAMPLE_TEXT);

/** Settings → Book import: downloads, version, and the syntax reference (all from the one spec). */
export function ImportGuide({ onStart }) {
  return (
    <div className="import-guide">
      <section className="panel import-hero">
        <div>
          <span className="badge">Template version {TEMPLATE_VERSION}</span>
          <h3>Write a whole book in a text file</h3>
          <p className="muted">Download the template, write your book in any text editor, then import it. Moves are written in normal chess notation — every position, exercise and quiz is built for you.</p>
        </div>
        <div className="import-actions">
          <button className="btn" onClick={downloadTemplate}><Download size={15} /> Download the template</button>
          <button className="btn" onClick={downloadExample}><Download size={15} /> Download the complete example</button>
          <button className="btn btn-primary" onClick={onStart}><FileUp size={15} /> Import a book</button>
        </div>
      </section>
      <ol className="import-steps">
        <li><b>Download</b><span>the template or the example book.</span></li>
        <li><b>Write</b><span>your chapters, lessons, moves, exercises and quizzes.</span></li>
        <li><b>Import</b><span>the file. You see every problem with its line number — nothing is created until it is clean.</span></li>
        <li><b>Review</b><span>the reconstructed book, try lessons as a student, then create it as a draft.</span></li>
      </ol>
      <section className="syntax">
        <h3 className="section-title">Syntax reference</h3>
        {SYNTAX.map(group => (
          <div key={group.title} className="syntax-group">
            <h4>{group.title}</h4>
            <dl>
              {group.items.map(item => <div key={item.label}><dt><code>{item.label}</code></dt><dd>{item.use}</dd></div>)}
            </dl>
          </div>
        ))}
      </section>
      <details className="example-box">
        <summary>Show the complete example book</summary>
        <pre>{EXAMPLE_TEXT}</pre>
      </details>
    </div>
  );
}

function stepSummary(step) {
  const kind = stepKind(step);
  if (kind === 'exercise') {
    const nodes = step.exercise.root.children;
    const right = nodes.filter(n => n.accepted !== false).map(n => n.san);
    const wrong = nodes.filter(n => n.accepted === false).map(n => n.san);
    let depth = 0;
    let node = nodes.find(n => n.accepted !== false);
    while (node?.children?.length) { depth += 1; node = node.children[0]; }
    return `Correct: ${right.join(', ')}${wrong.length ? ` · Wrong with feedback: ${wrong.join(', ')}` : ''}${depth ? ` · continues ${depth} more move${depth === 1 ? '' : 's'}` : ''}${step.exercise.revealAfter ? ` · answer shown after ${step.exercise.revealAfter} tr${step.exercise.revealAfter === 1 ? 'y' : 'ies'}` : ''}`;
  }
  if (kind === 'quiz') {
    const letters = step.correct.map(id => String.fromCharCode(65 + step.options.findIndex(o => o.id === id)));
    return `${step.options.length} answers · correct: ${letters.join(', ')}`;
  }
  if (step.type === 'line') {
    const shown = step.moves.slice(0, 8).map((m, i) => moveLabel(step.fen, i, m.san).text).join(' ');
    return `${shown}${step.moves.length > 8 ? ' …' : ''} (${step.moves.length} moves${step.moves.some(m => m.explanation) ? ', with notes' : ''})`;
  }
  if (kind === 'media') return step.url;
  return (String(step.explanation || '').split('\n').find(Boolean) || '').replace(/^\s*(#{1,4}|[-*•]|\d+\))\s+/, '').replace(/\*\*?([^*]+)\*\*?/g, '$1');
}

function thumb(step) {
  if (stepKind(step) === 'exercise') return step.exercise.startingFen;
  return step.fen || null;
}

/** Upload → check → preview → create. */
export function Importer({ onBack, onCreated, notify, books = [] }) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [pasting, setPasting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverProblems, setServerProblems] = useState(null);
  const [preview, setPreview] = useState(null); // { lessonIndex }
  const inputRef = useRef(null);
  const result = useMemo(() => (text.trim() ? parseBookText(text) : null), [text]);
  const sourceLines = useMemo(() => text.replace(/\r\n?/g, '\n').split('\n'), [text]);

  // A book object in the app's own shape, used for the cover and the student preview.
  const previewBook = useMemo(() => {
    if (!result || result.errors.length) return null;
    const chapterList = result.chapters.map(chapter => ({
      id: uuid(), title: chapter.title,
      lessons: chapter.lessons.map(lesson => ({ id: uuid(), title: lesson.title, text: lesson.intro, pages: pagesFromSteps(lesson.steps), content: lesson.steps })),
    }));
    return { ...result.book, id: 'import-preview', owned: false, canManage: true, status: 'draft', chapterList, lessons: chapterList.flatMap(c => c.lessons) };
  }, [result]);

  // Optional second file: the same book in the other language, created as a linked edition.
  const [second, setSecond] = useState({ text: '', name: '' });
  const secondRef = useRef(null);
  const secondResult = useMemo(() => (second.text.trim() ? parseBookText(second.text) : null), [second.text]);
  const secondLines = useMemo(() => second.text.replace(/\r\n?/g, '\n').split('\n'), [second.text]);
  const sameLanguage = Boolean(result && secondResult && !secondResult.errors.length && result.book.language === secondResult.book.language);
  const secondBlocked = Boolean(secondResult && (secondResult.errors.length || sameLanguage));

  const loadText = (file, apply) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { notify('The file is larger than 5 MB.'); return; }
    if (!/\.(txt|md|text|pgn)$/i.test(file.name) && file.type && !file.type.startsWith('text/')) { notify('Choose a plain text (.txt) file.'); return; }
    const reader = new FileReader();
    reader.onload = () => apply(String(reader.result || ''), file.name);
    reader.onerror = () => notify('The file could not be read.');
    reader.readAsText(file, 'utf-8');
  };
  const readFile = file => loadText(file, (content, name) => { setText(content); setFileName(name); setServerProblems(null); setPasting(false); });
  const readSecond = file => loadText(file, (content, name) => { setSecond({ text: content, name }); setServerProblems(null); });
  // A single file in one language can go inside a book you already have in the other language
  // (as its translation) instead of becoming a separate book. The closest match is chosen for you.
  const homes = useMemo(() => {
    if (!result || result.errors.length || second.text.trim()) return [];
    const language = result.book.language;
    const lessons = result.stats.lessons, chapters = result.stats.chapters;
    return studioBooks(books)
      .filter(book => book.language !== language && !editionsOf(book, books).some(item => item.language === language))
      .map(book => {
        const score = (book.chapterList?.length === chapters ? 2 : 0) + ((book.lessons?.length || 0) === lessons ? 3 : 0)
          + (book.category === result.book.category ? 1 : 0) + (Number(book.price) === Number(result.book.price) ? 1 : 0);
        return { book, score };
      })
      .sort((a, b) => b.score - a.score);
  }, [result, books, second.text]);
  const [home, setHome] = useState(null); // null: not chosen yet (use the guess); '': a new book; id: inside that book
  const guess = homes[0]?.score >= 5 ? homes[0].book.id : '';
  const target = home === null ? guess : home;
  const targetBook = homes.find(item => item.book.id === target)?.book || null;
  const sending = useRef(false);
  const create = async () => {
    if (sending.current) return; // a second click while the first is on its way
    sending.current = true;
    setBusy(true);
    setServerProblems(null);
    try {
      if (targetBook) {
        await api(`/api/books/${encodeURIComponent(targetBook.id)}/edition/import`, { method: 'POST', body: { text, language: result.book.language } });
        onCreated(targetBook.id, { edition: true });
      } else {
        const created = await api('/api/books/import', { method: 'POST', body: { text, ...(second.text.trim() ? { secondText: second.text } : {}) } });
        onCreated(created.id);
      }
    } catch (error) {
      setServerProblems(error.message);
    } finally { sending.current = false; setBusy(false); }
  };

  const errors = result?.errors || [];
  const warnings = result?.warnings || [];
  return (
    <div className="importer">
      <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> Back</button>
      <header className="page-head">
        <div><h1>Import a book</h1><p className="lede">Upload a text file written with the template (version {TEMPLATE_VERSION}). Nothing is created until you confirm.</p></div>
        <span className="inline-form"><button className="btn btn-sm" onClick={downloadTemplate}><Download size={14} /> Template</button><button className="btn btn-sm" onClick={downloadExample}><Download size={14} /> Example</button></span>
      </header>

      {!text || pasting ? (
        <div className="import-upload">
          {!pasting && (
            <div
              className={`dropzone import-drop ${dragging ? 'is-dragging' : ''}`}
              onDragOver={e => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={e => { e.preventDefault(); setDragging(false); readFile(e.dataTransfer.files?.[0]); }}
            >
              <FileUp size={30} />
              <b>Drop your book file here</b>
              <span className="muted">or</span>
              <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>Choose a .txt file</button>
              <input ref={inputRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
              <button className="link" onClick={() => setPasting(true)}>Paste the text instead</button>
            </div>
          )}
          {pasting && (
            <div className="stack">
              <textarea className="input import-paste" value={text} onChange={e => { setText(e.target.value); setFileName('Pasted text'); }} placeholder="Paste the whole book here, starting with the TEMPLATE line." spellCheck={false} />
              <div className="inline-form"><button className="btn btn-primary" disabled={!text.trim()} onClick={() => setPasting(false)}>Check the book</button><button className="btn btn-quiet" onClick={() => { setPasting(false); setText(''); }}>Cancel</button></div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="import-file">
            <FileText size={16} /> <b>{fileName}</b> <span className="muted">· {sourceLines.length} lines</span>
            <span className="setup-row-spacer" />
            <button className="btn btn-sm" onClick={() => inputRef.current?.click()}>Choose another file</button>
            <button className="btn btn-sm btn-quiet" onClick={() => setPasting(true)}>Edit the text here</button>
            <input ref={inputRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>

          {errors.length > 0 ? (
            <section className="import-problems" aria-live="polite">
              <h3><AlertCircle size={18} /> {errors.length} problem{errors.length === 1 ? '' : 's'} to fix before importing</h3>
              <p className="muted">Fix these in your file and upload it again. No book has been created.</p>
              <ol>
                {errors.slice(0, 200).map((error, i) => (
                  <li key={i}>
                    <div className="problem-head"><span className="problem-line">Line {error.line}</span>{error.where && <span className="muted">{error.where}</span>}</div>
                    <p>{error.message}</p>
                    {sourceLines[error.line - 1]?.trim() && <code className="problem-source">{sourceLines[error.line - 1].trim()}</code>}
                  </li>
                ))}
              </ol>
              {errors.length > 200 && <p className="muted">…and {errors.length - 200} more.</p>}
            </section>
          ) : previewBook && (
            <>
              <section className="import-summary">
                <BookCover book={previewBook} size="sm" />
                <div className="import-summary-main">
                  <span className="eyebrow">{previewBook.category} · {previewBook.level} · {previewBook.language === 'ar' ? 'Arabic' : 'English'} · {Number(previewBook.price) ? formatMoney(previewBook.price) : 'Free'}</span>
                  <h2>{previewBook.title}</h2>
                  {previewBook.author && <p className="muted">by {previewBook.author}</p>}
                  <ul className="import-stats">
                    <li><b>{result.stats.chapters}</b> chapters</li>
                    <li><b>{result.stats.lessons}</b> lessons</li>
                    <li><b>{result.stats.steps}</b> steps</li>
                    <li><b>{result.stats.boards}</b> positions</li>
                    <li><b>{result.stats.moves}</b> moves</li>
                    <li><b>{result.stats.exercises}</b> exercises</li>
                    <li><b>{result.stats.quizzes}</b> quizzes</li>
                  </ul>
                </div>
                <div className="import-confirm">
                  {homes.length > 0 && (
                    <label className="field import-home">
                      <span className="field-label">Where should it go?</span>
                      <select className="select" value={target} onChange={e => setHome(e.target.value)} disabled={busy}>
                        <option value="">A new, separate book</option>
                        {homes.map(({ book }) => <option key={book.id} value={book.id}>{`Inside “${book.title}” as its ${previewBook.language === 'ar' ? 'Arabic' : 'English'} version`}</option>)}
                      </select>
                    </label>
                  )}
                  <button className="btn btn-primary btn-lg" disabled={busy || secondBlocked} onClick={create}><Check size={17} /> {busy ? 'Creating…' : targetBook ? 'Add inside that book' : secondResult ? 'Create both editions' : 'Create the book'}</button>
                  <span className="field-hint">{targetBook ? 'It becomes the translation of that book: price, cover and publishing follow it.' : 'Created as a draft. You can edit everything afterwards.'}</span>
                </div>
              </section>
              <section className="import-second">
                <div className="import-second-head">
                  <Globe size={18} />
                  <div>
                    <b>{previewBook.language === 'ar' ? 'English' : 'Arabic'} edition <span className="muted">— optional</span></b>
                    <p className="muted small">Import the same book in the other language at the same time. Both are created as linked editions: learners who own one can read both, and the book page offers a language switch.</p>
                  </div>
                  <span className="setup-row-spacer" />
                  {second.text
                    ? <span className="inline-form"><span className="small"><FileText size={14} /> {second.name}</span><button className="btn btn-sm" onClick={() => secondRef.current?.click()}>Replace</button><button className="btn btn-sm btn-quiet" onClick={() => setSecond({ text: '', name: '' })}>Remove</button></span>
                    : <button className="btn btn-sm" onClick={() => secondRef.current?.click()}><FileUp size={14} /> Add the {previewBook.language === 'ar' ? 'English' : 'Arabic'} file</button>}
                  <input ref={secondRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { readSecond(e.target.files?.[0]); e.target.value = ''; }} />
                </div>
                {secondResult && secondResult.errors.length > 0 && (
                  <div className="import-problems is-compact">
                    <h4><AlertCircle size={16} /> {secondResult.errors.length} problem{secondResult.errors.length === 1 ? '' : 's'} in the second file</h4>
                    <ol>
                      {secondResult.errors.slice(0, 50).map((error, i) => (
                        <li key={i}><span className="problem-line">Line {error.line}</span> {error.message}{secondLines[error.line - 1]?.trim() && <code className="problem-source">{secondLines[error.line - 1].trim()}</code>}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {sameLanguage && <p className="callout callout-bad"><AlertCircle size={16} /> Both files say LANGUAGE: {result.book.language === 'ar' ? 'Arabic' : 'English'}. Set the other language in the second file.</p>}
                {secondResult && !secondBlocked && (
                  <p className="callout callout-good"><Check size={16} /> <span><b>{secondResult.book.title}</b> · {secondResult.book.language === 'ar' ? 'Arabic' : 'English'} · {secondResult.stats.chapters} chapters · {secondResult.stats.lessons} lessons · {secondResult.stats.exercises} exercises · {secondResult.stats.quizzes} quizzes{secondResult.stats.lessons !== result.stats.lessons ? ` — note: the first file has ${result.stats.lessons} lessons` : ''}</span></p>
                )}
              </section>
              {serverProblems && <p className="callout callout-bad" role="alert"><AlertCircle size={16} /> {serverProblems}</p>}
              {warnings.length > 0 && (
                <ul className="import-warnings">
                  {warnings.map((w, i) => <li key={i}><TriangleAlert size={14} /> <span>{w.message}</span> <span className="muted">· line {w.line}</span></li>)}
                </ul>
              )}
              <section className="import-outline">
                {previewBook.chapterList.map((chapter, c) => (
                  <div key={chapter.id} className="import-chapter">
                    <h3><span className="chapter-num">{c + 1}</span>{chapter.title}</h3>
                    {chapter.lessons.map(lesson => {
                      const lessonIndex = previewBook.lessons.indexOf(lesson);
                      return (
                        <details key={lesson.id} className="import-lesson" open={lessonIndex === 0}>
                          <summary>
                            <b>{lesson.title}</b>
                            <span className="muted small">{lesson.content.length} steps</span>
                            <button className="btn btn-sm" onClick={e => { e.preventDefault(); setPreview({ lessonIndex }); }}><Eye size={14} /> Try as a student</button>
                          </summary>
                          {lesson.text && <p className="import-intro">{lesson.text}</p>}
                          <ol className="import-steps-list">
                            {lesson.content.map((step, i) => {
                              const kind = stepKind(step);
                              const Icon = KIND_ICON[kind];
                              const fen = thumb(step);
                              return (
                                <li key={step.id}>
                                  <span className="import-thumb">{fen ? <MiniBoard fen={fen} flipped={(kind === 'exercise' ? step.exercise.userColor : step.userColor) === 'b'} /> : <Icon size={18} />}</span>
                                  <span className="import-step-main">
                                    <span><span className={`kind-tag kind-${kind}`}>{i + 1} · {step.type === 'line' ? 'Moves' : step.type === 'position' ? 'Board' : STEP_KINDS[kind].label}</span> <b>{step.title || (kind === 'exercise' || kind === 'quiz' ? step.explanation : '')}</b></span>
                                    <small className="muted" dir="auto">{stepSummary(step)}</small>
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                        </details>
                      );
                    })}
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      )}

      {preview && previewBook && (
        <div className="preview-layer" role="dialog" aria-modal="true" aria-label="Student preview">
          <div className="preview-strip">
            <span><Eye size={15} /> Preview of the imported book — nothing is saved.</span>
            <button className="btn btn-sm" onClick={() => setPreview(null)}>Back to the import</button>
          </div>
          <LessonReader
            key={preview.lessonIndex}
            book={previewBook}
            lessonIndex={preview.lessonIndex}
            progress={{}}
            canSave={false}
            preview
            onExit={() => setPreview(null)}
            onOpenLesson={index => setPreview({ lessonIndex: index })}
          />
        </div>
      )}
    </div>
  );
}
