import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Check, ChevronLeft, FolderPlus, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { moveLabel, START_FEN } from '../lib/chess.js';
import Board from '../ui/Board.jsx';
import { EmptyState, SideDot } from '../ui/common.jsx';
import { t, tn } from '../i18n.js';
import { dueLines, nextReview } from '../progress/review.js';
import DailyPuzzle from './DailyPuzzle.jsx';

function sequenceOf(pgn) {
  const game = new Chess();
  game.loadPgn(pgn);
  return game.history({ verbose: true });
}

/** Saved opening lines: record a line by playing it, then drill it from memory. */
export default function Practice({ notify, onDueChange, onOpenBook }) {
  const [folders, setFolders] = useState([]);
  const [folderId, setFolderId] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [moves, setMoves] = useState([]);
  const [title, setTitle] = useState('');
  const [side, setSide] = useState('w');
  const [drill, setDrill] = useState(null); // { line, sequence, index, feedback, done, mistakes, nextDays }

  const load = () => api('/api/line-folders').then(rows => { setFolders(rows); setFolderId(id => id || rows[0]?.id || ''); onDueChange?.(dueLines(rows).length); }).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  const folder = folders.find(f => f.id === folderId) || folders[0];
  const due = useMemo(() => dueLines(folders), [folders]);

  const composeFen = useMemo(() => { const g = new Chess(); moves.forEach(m => g.move(m)); return g.fen(); }, [moves]);
  const drillFen = useMemo(() => {
    if (!drill) return START_FEN;
    const g = new Chess();
    drill.sequence.slice(0, drill.index).forEach(m => g.move(m.san));
    return g.fen();
  }, [drill]);

  const composeMove = (from, to, promotion) => {
    try { const m = new Chess(composeFen).move({ from, to, promotion }); if (!m) return false; setMoves([...moves, m.san]); return true; } catch { return false; }
  };
  const startDrill = line => {
    try {
      const sequence = sequenceOf(line.pgn);
      let index = 0;
      if (sequence[0] && sequence[0].color !== line.userColor) index = 1;
      setDrill({ line, sequence, index, feedback: '', done: false, mistakes: 0, nextDays: 0 });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { notify(t('This line could not be read: {reason}', { reason: e.message })); }
  };
  const drillMove = (from, to, promotion) => {
    const expected = drill.sequence[drill.index];
    let played;
    try { played = new Chess(drillFen).move({ from, to, promotion }); } catch { return false; }
    if (!played) return false;
    if (played.san !== expected?.san) { setDrill({ ...drill, mistakes: drill.mistakes + 1, feedback: t('{move} is not the move in your line. Try again.', { move: played.san }) }); return false; }
    let index = drill.index + 1;
    if (drill.sequence[index] && drill.sequence[index].color !== drill.line.userColor) index += 1;
    const done = index >= drill.sequence.length;
    const nextDays = done ? nextReview(drill.line.reviewStreak || 0, drill.mistakes).days : 0;
    setDrill({ ...drill, index, feedback: '', done, nextDays });
    if (done) api(`/api/study-lines/${enc(drill.line.id)}/review`, { method: 'POST', body: { mistakes: drill.mistakes } }).then(load).catch(() => {});
    return true;
  };

  const save = async () => {
    if (!folder) { notify(t('Create a folder first.')); return; }
    const g = new Chess();
    moves.forEach(m => g.move(m));
    try {
      await api(`/api/line-folders/${enc(folder.id)}/lines`, { method: 'POST', body: { title: title.trim(), pgn: g.pgn(), userColor: side } });
      setMoves([]); setTitle('');
      notify(t('Line saved.'));
      load();
    } catch (e) { notify(e.message); }
  };
  const createFolder = async () => {
    if (!newFolder.trim()) return;
    try { const row = await api('/api/line-folders', { method: 'POST', body: { name: newFolder.trim() } }); setNewFolder(''); setFolderId(row.id); load(); } catch (e) { notify(e.message); }
  };
  const removeFolder = async item => {
    if (!window.confirm(t('Delete the folder “{name}” and its {n} saved lines?', { name: item.name, n: item.lines?.length || 0 }))) return;
    try { await api(`/api/line-folders/${enc(item.id)}`, { method: 'DELETE' }); setFolderId(''); load(); } catch (e) { notify(e.message); }
  };
  const removeLine = async line => {
    if (!window.confirm(t('Delete “{name}”?', { name: line.title }))) return;
    try { await api(`/api/study-lines/${enc(line.id)}`, { method: 'DELETE' }); load(); } catch (e) { notify(e.message); }
  };

  const orientation = (drill ? drill.line.userColor : side) === 'b' ? 'black' : 'white';
  return (
    <div className="page practice">
      <header className="page-head"><div><h1>{t('Practice')}</h1><p className="lede">{t('Play a line once to save it. Then drill it from memory until it sticks.')}</p></div></header>
      {!drill && <DailyPuzzle onOpenBook={onOpenBook} />}

      {due.length > 0 && (
        <section className="section due-section">
          <header className="section-head">
            <h2>{t('Due for review')} <span className="count-pill">{due.length}</span></h2>
            {!drill && <button className="btn btn-primary btn-sm" onClick={() => startDrill(due[0])}><Play size={14} /> {t('Start review')}</button>}
          </header>
          <div className="due-list">
            {due.slice(0, 8).map(line => (
              <button key={line.id} className={`due-item ${drill?.line.id === line.id ? 'is-on' : ''}`} onClick={() => startDrill(line)}>
                <SideDot color={line.userColor} /><b>{line.title}</b><small className="muted">{line.folderName} · {line.reviewCount ? t('reviewed {n}×', { n: line.reviewCount }) : t('new')}</small>
              </button>
            ))}
            {due.length > 8 && <span className="muted small">{t('and {n} more', { n: due.length - 8 })}</span>}
          </div>
        </section>
      )}

      <div className="stage stage-board">
        <div className="stage-left">
          {drill
            ? <Board fen={drillFen} orientation={orientation} movable={drill.done ? false : drill.line.userColor} onMove={drillMove} label={t('Practice board')} />
            : <Board fen={composeFen} orientation={orientation} movable="both" onMove={composeMove} label={t('Line board')} />}
          <div className="movetext" dir="ltr">
            {(drill ? drill.sequence.slice(0, drill.index).map(m => m.san) : moves).map((san, i) => {
              const label = moveLabel(START_FEN, i, san);
              return <span key={i} className="mv">{label.isWhite ? <span className="mv-num">{label.number}.</span> : null}{san}</span>;
            })}
          </div>
        </div>
        <div className="stage-right">
          {drill ? (
            <div className="stage-copy">
              <div className="step-kicker"><SideDot color={drill.line.userColor} /> {drill.line.userColor === 'b' ? t('Drilling · you play Black') : t('Drilling · you play White')}</div>
              <h2 className="step-title">{drill.line.title}</h2>
              <div aria-live="polite">
                {drill.done
                  ? <div className="callout callout-good"><Check size={18} /><div><b>{t('Line complete')}</b><p>{drill.mistakes ? t('You will see this line again tomorrow.') : tn(drill.nextDays, 'Clean recall. Next review in {n} day.', 'Clean recall. Next review in {n} days.')}</p></div></div>
                  : drill.feedback
                    ? <div className="callout callout-bad"><X size={18} /><p>{drill.feedback}</p></div>
                    : <p className="muted">{t('Play move {n} from memory.', { n: Math.floor(drill.index / 2) + 1 })}</p>}
              </div>
              <div className="inline-form">
                {drill.done && due.some(line => line.id !== drill.line.id) && <button className="btn btn-primary" onClick={() => startDrill(due.find(line => line.id !== drill.line.id))}>{t('Next due line')}</button>}
                <button className="btn" onClick={() => startDrill(drill.line)}><RotateCcw size={15} /> {t('Again')}</button>
                {!drill.done && <button className="btn btn-quiet" onClick={() => setDrill({ ...drill, mistakes: drill.mistakes + 1, feedback: t('The move is {move}.', { move: drill.sequence[drill.index].san }) })}>{t('Show the move')}</button>}
                <button className="btn btn-quiet" onClick={() => setDrill(null)}>{t('Stop')}</button>
              </div>
            </div>
          ) : (
            <div className="stage-copy">
              <h2 className="step-title">{t('Record a line')}</h2>
              <p className="muted">{t('Play the moves on the board for both sides.')}</p>
              <div className="inline-form">
                <button className="btn btn-sm" disabled={!moves.length} onClick={() => setMoves(moves.slice(0, -1))}><ChevronLeft size={15} /> {t('Undo')}</button>
                <button className="btn btn-sm btn-quiet" disabled={!moves.length} onClick={() => setMoves([])}>{t('Clear')}</button>
              </div>
              <label className="field"><span className="field-label">{t('Name')}</span><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder={t('e.g. Vienna Gambit main line')} maxLength={180} /></label>
              <div className="field-row">
                <label className="field"><span className="field-label">{t('You practise as')}</span><select className="select" value={side} onChange={e => setSide(e.target.value)}><option value="w">{t('White')}</option><option value="b">{t('Black')}</option></select></label>
                <label className="field"><span className="field-label">{t('Folder')}</span><select className="select" value={folder?.id || ''} onChange={e => setFolderId(e.target.value)}>{!folders.length && <option value="">{t('No folders yet')}</option>}{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
              </div>
              <button className="btn btn-primary" disabled={!moves.length || !title.trim() || !folder} onClick={save}>{t('Save line')}</button>
            </div>
          )}
        </div>
      </div>

      <section className="section">
        <header className="section-head"><h2>{t('Saved lines')}</h2></header>
        <div className="practice-lib">
          <aside className="folder-list">
            {folders.map(f => (
              <div key={f.id} className={`folder ${folder?.id === f.id ? 'is-on' : ''}`}>
                <button onClick={() => setFolderId(f.id)}><b>{f.name}</b><small>{f.lines?.length || 0}</small></button>
                <button className="icon-btn icon-btn-sm" onClick={() => removeFolder(f)} aria-label={t('Delete folder {name}', { name: f.name })}><Trash2 size={13} /></button>
              </div>
            ))}
            <div className="inline-form">
              <input className="input input-sm" value={newFolder} onChange={e => setNewFolder(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createFolder(); }} placeholder={t('New folder')} maxLength={100} />
              <button className="icon-btn" onClick={createFolder} aria-label={t('Create folder')}><FolderPlus size={16} /></button>
            </div>
          </aside>
          <div className="line-list">
            {folder?.lines?.length ? folder.lines.map(line => (
              <article key={line.id} className="line-row">
                <div><b>{line.title}</b><small className="muted"><SideDot color={line.userColor} /> {line.userColor === 'b' ? t('Black') : t('White')} · {t('reviewed {n}×', { n: line.reviewCount || 0 })}{line.nextReviewAt && new Date(line.nextReviewAt) > new Date() ? ` · ${t('next {date}', { date: new Date(line.nextReviewAt).toLocaleDateString() })}` : ''}</small><span className="line-pgn" dir="ltr">{line.pgn}</span></div>
                <button className="btn btn-sm btn-primary" onClick={() => startDrill(line)}><Play size={14} /> {t('Drill')}</button>
                <button className="icon-btn icon-btn-sm" onClick={() => removeLine(line)} aria-label={t('Delete “{name}”?', { name: line.title }).replace(/[?؟]$/, '')}><Trash2 size={14} /></button>
              </article>
            )) : <EmptyState glyph="♖" title={folders.length ? t('No lines in this folder') : t('No saved lines yet')}>{folders.length ? t('Record a line above and save it here.') : t('Create a folder, then record your first line above.')}</EmptyState>}
          </div>
        </div>
      </section>
    </div>
  );
}
