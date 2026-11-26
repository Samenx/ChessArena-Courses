import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Download, Eye, FileText, FileUp, Image as ImageIcon, ListChecks, Target, TriangleAlert } from 'lucide-react';
import { api } from '../app/api.js';
import { parseBookText } from '../import/bookText.js';
import { EXAMPLE_TEXT, SYNTAX, TEMPLATE_TEXT, TEMPLATE_VERSION } from '../import/template.js';
import { pagesFromSteps, stepKind, STEP_KINDS } from '../courses/steps.js';
import { moveLabel, uuid } from '../lib/chess.js';
import LessonReader from '../reader/LessonReader.jsx';
import MiniBoard from '../ui/MiniBoard.jsx';
import { BookCover } from '../ui/common.jsx';

const KIND_ICON = { explain: FileText, exercise: Target, quiz: ListChecks, media: ImageIcon };

function download(name, text) {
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
export function Importer({ onBack, onCreated, notify }) {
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

  const readFile = file => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { notify('The file is larger than 5 MB.'); return; }
    if (!/\.(txt|md|text|pgn)$/i.test(file.name) && file.type && !file.type.startsWith('text/')) { notify('Choose a plain text (.txt) file.'); return; }
    const reader = new FileReader();
    reader.onload = () => { setText(String(reader.result || '')); setFileName(file.name); setServerProblems(null); setPasting(false); };
    reader.onerror = () => notify('The file could not be read.');
    reader.readAsText(file, 'utf-8');
  };
  const create = async () => {
    setBusy(true);
    setServerProblems(null);
    try {
      const created = await api('/api/books/import', { method: 'POST', body: { text } });
      onCreated(created.id);
    } catch (error) {
      setServerProblems(error.message);
    } finally { setBusy(false); }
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
                  <span className="eyebrow">{previewBook.category} · {previewBook.level} · {previewBook.language === 'ar' ? 'Arabic' : 'English'} · {Number(previewBook.price) ? `$${Number(previewBook.price).toFixed(2)}` : 'Free'}</span>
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
                  <button className="btn btn-primary btn-lg" disabled={busy} onClick={create}><Check size={17} /> {busy ? 'Creating…' : 'Create the book'}</button>
                  <span className="field-hint">Created as a draft. You can edit everything afterwards.</span>
                </div>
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
