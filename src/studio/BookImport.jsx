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
import { t } from '../i18n.js';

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
          <span className="badge">{t('Template version {TEMPLATE_VERSION}', { TEMPLATE_VERSION })}</span>
          <h3>{t('Write a whole book in a text file')}</h3>
          <p className="muted">{t('Download the template, write your book in any text editor, then import it. Moves are written in normal chess notation — every position, exercise and quiz is built for you.')}</p>
        </div>
        <div className="import-actions">
          <button className="btn" onClick={downloadTemplate}><Download size={15} /> {t('Download the template')}</button>
          <button className="btn" onClick={downloadExample}><Download size={15} /> {t('Download the complete example')}</button>
          <button className="btn btn-primary" onClick={onStart}><FileUp size={15} /> {t('Import a book')}</button>
        </div>
      </section>
      <ol className="import-steps">
        <li><b>{t('Download')}</b><span>{t('the template or the example book.')}</span></li>
        <li><b>{t('Write')}</b><span>{t('your chapters, lessons, moves, exercises and quizzes.')}</span></li>
        <li><b>{t('Import')}</b><span>{t('the file. You see every problem with its line number — nothing is created until it is clean.')}</span></li>
        <li><b>{t('Review')}</b><span>{t('the reconstructed book, try lessons as a student, then create it as a draft.')}</span></li>
      </ol>
      <section className="syntax">
        <h3 className="section-title">{t('Syntax reference')}</h3>
        {SYNTAX.map(group => (
          <div key={group.title} className="syntax-group">
            <h4>{t(group.title)}</h4>
            <dl>
              {group.items.map(item => <div key={item.label}><dt><code>{item.label}</code></dt><dd>{t(item.use)}</dd></div>)}
            </dl>
          </div>
        ))}
      </section>
      <details className="example-box">
        <summary>{t('Show the complete example book')}</summary>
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
    return t('Correct: {v}{p1}{p2}{p3}', { v: right.join(', '), p1: wrong.length ? ` ${t('· Wrong with feedback: {v}', { v: wrong.join(', ') })}` : '', p2: depth ? depth === 1 ? ` ${t('· continues {depth} more move', { depth })}` : ` ${t('· continues {depth} more moves', { depth })}` : depth === 1 ? '' : '', p3: step.exercise.revealAfter ? step.exercise.revealAfter === 1 ? ` ${t('· answer shown after {revealAfter} try', { revealAfter: step.exercise.revealAfter })}` : ` ${t('· answer shown after {revealAfter} tries', { revealAfter: step.exercise.revealAfter })}` : step.exercise.revealAfter === 1 ? '' : '' });
  }
  if (kind === 'quiz') {
    const letters = step.correct.map(id => String.fromCharCode(65 + step.options.findIndex(o => o.id === id)));
    return t('{n} answers · correct: {v}', { n: step.options.length, v: letters.join(', ') });
  }
  if (step.type === 'line') {
    const shown = step.moves.slice(0, 8).map((m, i) => moveLabel(step.fen, i, m.san).text).join(' ');
    return step.moves.length > 8 ? step.moves.some(m => m.explanation) ? t('{shown} … ({n} moves, with notes)', { shown, n: step.moves.length }) : t('{shown} … ({n} moves)', { shown, n: step.moves.length }) : step.moves.some(m => m.explanation) ? t('{shown} ({n} moves, with notes)', { shown, n: step.moves.length }) : t('{shown} ({n} moves)', { shown, n: step.moves.length });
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
    if (file.size > 5 * 1024 * 1024) { notify(t('The file is larger than 5 MB.')); return; }
    if (!/\.(txt|md|text|pgn)$/i.test(file.name) && file.type && !file.type.startsWith('text/')) { notify(t('Choose a plain text (.txt) file.')); return; }
    const reader = new FileReader();
    reader.onload = () => apply(String(reader.result || ''), file.name);
    reader.onerror = () => notify(t('The file could not be read.'));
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
      <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> {t('Back')}</button>
      <header className="page-head">
        <div><h1>{t('Import a book')}</h1><p className="lede">{t('Upload a text file written with the template (version {TEMPLATE_VERSION}). Nothing is created until you confirm.', { TEMPLATE_VERSION })}</p></div>
        <span className="inline-form"><button className="btn btn-sm" onClick={downloadTemplate}><Download size={14} /> {t('Template')}</button><button className="btn btn-sm" onClick={downloadExample}><Download size={14} /> {t('Example')}</button></span>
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
              <b>{t('Drop your book file here')}</b>
              <span className="muted">{t('or')}</span>
              <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>{t('Choose a .txt file')}</button>
              <input ref={inputRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
              <button className="link" onClick={() => setPasting(true)}>{t('Paste the text instead')}</button>
            </div>
          )}
          {pasting && (
            <div className="stack">
              <textarea className="input import-paste" value={text} onChange={e => { setText(e.target.value); setFileName(t('Pasted text')); }} placeholder={t('Paste the whole book here, starting with the TEMPLATE line.')} spellCheck={false} />
              <div className="inline-form"><button className="btn btn-primary" disabled={!text.trim()} onClick={() => setPasting(false)}>{t('Check the book')}</button><button className="btn btn-quiet" onClick={() => { setPasting(false); setText(''); }}>{t('Cancel')}</button></div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="import-file">
            <FileText size={16} /> <b>{fileName}</b> <span className="muted">{t('· {n} lines', { n: sourceLines.length })}</span>
            <span className="setup-row-spacer" />
            <button className="btn btn-sm" onClick={() => inputRef.current?.click()}>{t('Choose another file')}</button>
            <button className="btn btn-sm btn-quiet" onClick={() => setPasting(true)}>{t('Edit the text here')}</button>
            <input ref={inputRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>

          {errors.length > 0 ? (
            <section className="import-problems" aria-live="polite">
              <h3><AlertCircle size={18} /> {errors.length === 1 ? t('{n} problem to fix before importing', { n: errors.length }) : t('{n} problems to fix before importing', { n: errors.length })}</h3>
              <p className="muted">{t('Fix these in your file and upload it again. No book has been created.')}</p>
              <ol>
                {errors.slice(0, 200).map((error, i) => (
                  <li key={i}>
                    <div className="problem-head"><span className="problem-line">{t('Line {line}', { line: error.line })}</span>{error.where && <span className="muted">{t(error.where)}</span>}</div>
                    <p>{t(error.message)}</p>
                    {sourceLines[error.line - 1]?.trim() && <code className="problem-source">{sourceLines[error.line - 1].trim()}</code>}
                  </li>
                ))}
              </ol>
              {errors.length > 200 && <p className="muted">{t('…and {n} more.', { n: errors.length - 200 })}</p>}
            </section>
          ) : previewBook && (
            <>
              <section className="import-summary">
                <BookCover book={previewBook} size="sm" />
                <div className="import-summary-main">
                  <span className="eyebrow">{previewBook.category} · {previewBook.level} · {previewBook.language === 'ar' ? t('Arabic') : t('English')} · {Number(previewBook.price) ? formatMoney(previewBook.price) : t('Free')}</span>
                  <h2>{previewBook.title}</h2>
                  {previewBook.author && <p className="muted">{t('by {author}', { author: previewBook.author })}</p>}
                  <ul className="import-stats">
                    <li><b>{result.stats.chapters}</b> {t('chapters')}</li>
                    <li><b>{result.stats.lessons}</b> {t('lessons')}</li>
                    <li><b>{result.stats.steps}</b> {t('steps')}</li>
                    <li><b>{result.stats.boards}</b> {t('positions')}</li>
                    <li><b>{result.stats.moves}</b> {t('moves')}</li>
                    <li><b>{result.stats.exercises}</b> {t('exercises')}</li>
                    <li><b>{result.stats.quizzes}</b> {t('quizzes')}</li>
                  </ul>
                </div>
                <div className="import-confirm">
                  {homes.length > 0 && (
                    <label className="field import-home">
                      <span className="field-label">{t('Where should it go?')}</span>
                      <select className="select" value={target} onChange={e => setHome(e.target.value)} disabled={busy}>
                        <option value="">{t('A new, separate book')}</option>
                        {homes.map(({ book }) => <option key={book.id} value={book.id}>{previewBook.language === 'ar' ? t('Inside “{title}” as its Arabic version', { title: book.title }) : t('Inside “{title}” as its English version', { title: book.title })}</option>)}
                      </select>
                    </label>
                  )}
                  <button className="btn btn-primary btn-lg" disabled={busy || secondBlocked} onClick={create}><Check size={17} /> {busy ? t('Creating…') : targetBook ? t('Add inside that book') : secondResult ? t('Create both editions') : t('Create the book')}</button>
                  <span className="field-hint">{targetBook ? t('It becomes the translation of that book: price, cover and publishing follow it.') : t('Created as a draft. You can edit everything afterwards.')}</span>
                </div>
              </section>
              <section className="import-second">
                <div className="import-second-head">
                  <Globe size={18} />
                  <div>
                    <b>{previewBook.language === 'ar' ? t('English edition') : t('Arabic edition')} <span className="muted">{t('— optional')}</span></b>
                    <p className="muted small">{t('Import the same book in the other language at the same time. Both are created as linked editions: learners who own one can read both, and the book page offers a language switch.')}</p>
                  </div>
                  <span className="setup-row-spacer" />
                  {second.text
                    ? <span className="inline-form"><span className="small"><FileText size={14} /> {second.name}</span><button className="btn btn-sm" onClick={() => secondRef.current?.click()}>{t('Replace')}</button><button className="btn btn-sm btn-quiet" onClick={() => setSecond({ text: '', name: '' })}>{t('Remove')}</button></span>
                    : <button className="btn btn-sm" onClick={() => secondRef.current?.click()}><FileUp size={14} /> {previewBook.language === 'ar' ? t('Add the English file') : t('Add the Arabic file')}</button>}
                  <input ref={secondRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { readSecond(e.target.files?.[0]); e.target.value = ''; }} />
                </div>
                {secondResult && secondResult.errors.length > 0 && (
                  <div className="import-problems is-compact">
                    <h4><AlertCircle size={16} /> {secondResult.errors.length === 1 ? t('{n} problem in the second file', { n: secondResult.errors.length }) : t('{n} problems in the second file', { n: secondResult.errors.length })}</h4>
                    <ol>
                      {secondResult.errors.slice(0, 50).map((error, i) => (
                        <li key={i}><span className="problem-line">{t('Line {line}', { line: error.line })}</span> {t(error.message)}{secondLines[error.line - 1]?.trim() && <code className="problem-source">{secondLines[error.line - 1].trim()}</code>}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {sameLanguage && <p className="callout callout-bad"><AlertCircle size={16} /> {result.book.language === 'ar' ? t('Both files say LANGUAGE: Arabic. Set the other language in the second file.') : t('Both files say LANGUAGE: English. Set the other language in the second file.')}</p>}
                {secondResult && !secondBlocked && (
                  <p className="callout callout-good"><Check size={16} /> <span><b>{secondResult.book.title}</b> {secondResult.book.language === 'ar' ? secondResult.stats.lessons !== result.stats.lessons ? t('· Arabic · {chapters} chapters · {lessons} lessons · {exercises} exercises · {quizzes} quizzes — note: the first file has {lessons2} lessons', { chapters: secondResult.stats.chapters, lessons: secondResult.stats.lessons, exercises: secondResult.stats.exercises, quizzes: secondResult.stats.quizzes, lessons2: result.stats.lessons }) : t('· Arabic · {chapters} chapters · {lessons} lessons · {exercises} exercises · {quizzes} quizzes', { chapters: secondResult.stats.chapters, lessons: secondResult.stats.lessons, exercises: secondResult.stats.exercises, quizzes: secondResult.stats.quizzes }) : secondResult.stats.lessons !== result.stats.lessons ? t('· English · {chapters} chapters · {lessons} lessons · {exercises} exercises · {quizzes} quizzes — note: the first file has {lessons2} lessons', { chapters: secondResult.stats.chapters, lessons: secondResult.stats.lessons, exercises: secondResult.stats.exercises, quizzes: secondResult.stats.quizzes, lessons2: result.stats.lessons }) : t('· English · {chapters} chapters · {lessons} lessons · {exercises} exercises · {quizzes} quizzes', { chapters: secondResult.stats.chapters, lessons: secondResult.stats.lessons, exercises: secondResult.stats.exercises, quizzes: secondResult.stats.quizzes })}</span></p>
                )}
              </section>
              {serverProblems && <p className="callout callout-bad" role="alert"><AlertCircle size={16} /> {t(serverProblems)}</p>}
              {warnings.length > 0 && (
                <ul className="import-warnings">
                  {warnings.map((w, i) => <li key={i}><TriangleAlert size={14} /> <span>{t(w.message)}</span> <span className="muted">{t('· line {line}', { line: w.line })}</span></li>)}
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
                            <span className="muted small">{t('{n} steps', { n: lesson.content.length })}</span>
                            <button className="btn btn-sm" onClick={e => { e.preventDefault(); setPreview({ lessonIndex }); }}><Eye size={14} /> {t('Try as a student')}</button>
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
                                    <span><span className={`kind-tag kind-${kind}`}>{i + 1} · {step.type === 'line' ? t('Moves') : step.type === 'position' ? t('Board') : t(STEP_KINDS[kind].label)}</span> <b>{step.title || (kind === 'exercise' || kind === 'quiz' ? step.explanation : '')}</b></span>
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
        <div className="preview-layer" role="dialog" aria-modal="true" aria-label={t('Student preview')}>
          <div className="preview-strip">
            <span><Eye size={15} /> {t('Preview of the imported book — nothing is saved.')}</span>
            <button className="btn btn-sm" onClick={() => setPreview(null)}>{t('Back to the import')}</button>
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
