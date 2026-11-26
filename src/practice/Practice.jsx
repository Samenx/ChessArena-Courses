import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Check, ChevronLeft, FolderPlus, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { moveLabel, START_FEN } from '../lib/chess.js';
import Board from '../ui/Board.jsx';
import { EmptyState, SideDot } from '../ui/common.jsx';

function sequenceOf(pgn) {
  const game = new Chess();
  game.loadPgn(pgn);
  return game.history({ verbose: true });
}

/** Saved opening lines: record a line by playing it, then drill it from memory. */
export default function Practice({ notify }) {
  const [folders, setFolders] = useState([]);
  const [folderId, setFolderId] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [moves, setMoves] = useState([]);
  const [title, setTitle] = useState('');
  const [side, setSide] = useState('w');
  const [drill, setDrill] = useState(null); // { line, sequence, index, feedback, done }

  const load = () => api('/api/line-folders').then(rows => { setFolders(rows); setFolderId(id => id || rows[0]?.id || ''); }).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  const folder = folders.find(f => f.id === folderId) || folders[0];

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
      setDrill({ line, sequence, index, feedback: '', done: false });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { notify(`This line could not be read: ${e.message}`); }
  };
  const drillMove = (from, to, promotion) => {
    const expected = drill.sequence[drill.index];
    let played;
    try { played = new Chess(drillFen).move({ from, to, promotion }); } catch { return false; }
    if (!played) return false;
    if (played.san !== expected?.san) { setDrill({ ...drill, feedback: `${played.san} is not the move in your line. Try again.` }); return false; }
    let index = drill.index + 1;
    if (drill.sequence[index] && drill.sequence[index].color !== drill.line.userColor) index += 1;
    const done = index >= drill.sequence.length;
    setDrill({ ...drill, index, feedback: '', done });
    if (done) api(`/api/study-lines/${enc(drill.line.id)}/review`, { method: 'POST' }).then(load).catch(() => {});
    return true;
  };

  const save = async () => {
    if (!folder) { notify('Create a folder first.'); return; }
    const g = new Chess();
    moves.forEach(m => g.move(m));
    try {
      await api(`/api/line-folders/${enc(folder.id)}/lines`, { method: 'POST', body: { title: title.trim(), pgn: g.pgn(), userColor: side } });
      setMoves([]); setTitle('');
      notify('Line saved.');
      load();
    } catch (e) { notify(e.message); }
  };
  const createFolder = async () => {
    if (!newFolder.trim()) return;
    try { const row = await api('/api/line-folders', { method: 'POST', body: { name: newFolder.trim() } }); setNewFolder(''); setFolderId(row.id); load(); } catch (e) { notify(e.message); }
  };
  const removeFolder = async item => {
    if (!window.confirm(`Delete the folder “${item.name}” and its ${item.lines?.length || 0} line(s)?`)) return;
    try { await api(`/api/line-folders/${enc(item.id)}`, { method: 'DELETE' }); setFolderId(''); load(); } catch (e) { notify(e.message); }
  };
  const removeLine = async line => {
    if (!window.confirm(`Delete “${line.title}”?`)) return;
    try { await api(`/api/study-lines/${enc(line.id)}`, { method: 'DELETE' }); load(); } catch (e) { notify(e.message); }
  };

  const orientation = (drill ? drill.line.userColor : side) === 'b' ? 'black' : 'white';
  return (
    <div className="page practice">
      <header className="page-head"><div><h1>Practice</h1><p className="lede">Play a line once to save it. Then drill it from memory until it sticks.</p></div></header>
      <div className="stage stage-board">
        <div className="stage-left">
          {drill
            ? <Board fen={drillFen} orientation={orientation} movable={drill.done ? false : drill.line.userColor} onMove={drillMove} label="Practice board" />
            : <Board fen={composeFen} orientation={orientation} movable="both" onMove={composeMove} label="Line board" />}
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
              <div className="step-kicker"><SideDot color={drill.line.userColor} /> Drilling · you play {drill.line.userColor === 'b' ? 'Black' : 'White'}</div>
              <h2 className="step-title">{drill.line.title}</h2>
              <div aria-live="polite">
                {drill.done
                  ? <div className="callout callout-good"><Check size={18} /><div><b>Line complete</b><p>Your review has been recorded.</p></div></div>
                  : drill.feedback
                    ? <div className="callout callout-bad"><X size={18} /><p>{drill.feedback}</p></div>
                    : <p className="muted">Play move {Math.floor(drill.index / 2) + 1} from memory.</p>}
              </div>
              <div className="inline-form">
                <button className="btn" onClick={() => startDrill(drill.line)}><RotateCcw size={15} /> Again</button>
                {!drill.done && <button className="btn btn-quiet" onClick={() => setDrill({ ...drill, feedback: `The move is ${drill.sequence[drill.index].san}.` })}>Show the move</button>}
                <button className="btn btn-quiet" onClick={() => setDrill(null)}>Stop</button>
              </div>
            </div>
          ) : (
            <div className="stage-copy">
              <h2 className="step-title">Record a line</h2>
              <p className="muted">Play the moves on the board for both sides.</p>
              <div className="inline-form">
                <button className="btn btn-sm" disabled={!moves.length} onClick={() => setMoves(moves.slice(0, -1))}><ChevronLeft size={15} /> Undo</button>
                <button className="btn btn-sm btn-quiet" disabled={!moves.length} onClick={() => setMoves([])}>Clear</button>
              </div>
              <label className="field"><span className="field-label">Name</span><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Vienna Gambit main line" maxLength={180} /></label>
              <div className="field-row">
                <label className="field"><span className="field-label">You practise as</span><select className="select" value={side} onChange={e => setSide(e.target.value)}><option value="w">White</option><option value="b">Black</option></select></label>
                <label className="field"><span className="field-label">Folder</span><select className="select" value={folder?.id || ''} onChange={e => setFolderId(e.target.value)}>{!folders.length && <option value="">No folders yet</option>}{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
              </div>
              <button className="btn btn-primary" disabled={!moves.length || !title.trim() || !folder} onClick={save}>Save line</button>
            </div>
          )}
        </div>
      </div>

      <section className="section">
        <header className="section-head"><h2>Saved lines</h2></header>
        <div className="practice-lib">
          <aside className="folder-list">
            {folders.map(f => (
              <div key={f.id} className={`folder ${folder?.id === f.id ? 'is-on' : ''}`}>
                <button onClick={() => setFolderId(f.id)}><b>{f.name}</b><small>{f.lines?.length || 0}</small></button>
                <button className="icon-btn icon-btn-sm" onClick={() => removeFolder(f)} aria-label={`Delete folder ${f.name}`}><Trash2 size={13} /></button>
              </div>
            ))}
            <div className="inline-form">
              <input className="input input-sm" value={newFolder} onChange={e => setNewFolder(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createFolder(); }} placeholder="New folder" maxLength={100} />
              <button className="icon-btn" onClick={createFolder} aria-label="Create folder"><FolderPlus size={16} /></button>
            </div>
          </aside>
          <div className="line-list">
            {folder?.lines?.length ? folder.lines.map(line => (
              <article key={line.id} className="line-row">
                <div><b>{line.title}</b><small className="muted"><SideDot color={line.userColor} /> {line.userColor === 'b' ? 'Black' : 'White'} · reviewed {line.reviewCount || 0}×</small><span className="line-pgn" dir="ltr">{line.pgn}</span></div>
                <button className="btn btn-sm btn-primary" onClick={() => startDrill(line)}><Play size={14} /> Drill</button>
                <button className="icon-btn icon-btn-sm" onClick={() => removeLine(line)} aria-label={`Delete ${line.title}`}><Trash2 size={14} /></button>
              </article>
            )) : <EmptyState glyph="♖" title={folders.length ? 'No lines in this folder' : 'No saved lines yet'}>{folders.length ? 'Record a line above and save it here.' : 'Create a folder, then record your first line above.'}</EmptyState>}
          </div>
        </div>
      </section>
    </div>
  );
}
