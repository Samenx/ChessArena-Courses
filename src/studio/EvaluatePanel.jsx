import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, EyeOff, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { api, enc } from '../app/api.js';
import Board from '../ui/Board.jsx';
import { THEMES, THEME_NAMES } from '../evaluate/themes.js';

const STATUS = [['review', 'Waiting for review'], ['live', 'Live'], ['hidden', 'Hidden']];
const evalText = cp => `${cp > 0 ? '+' : cp < 0 ? '−' : ''}${(Math.abs(cp) / 100).toFixed(2)}`;

/** One position: the board, the engine's idea, and the buttons that decide it. */
function PositionRow({ p, onChange, onDelete, notify }) {
  const [explanation, setExplanation] = useState(p.explanation || '');
  const [busy, setBusy] = useState(false);
  const patch = async body => {
    setBusy(true);
    try { onChange(await api(`/api/admin/evaluate/${enc(p.id)}`, { method: 'PATCH', body })); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm('Delete this position for good? Answers to it are deleted too.')) return;
    try { await api(`/api/admin/evaluate/${enc(p.id)}`, { method: 'DELETE' }); onDelete(p.id); } catch (e) { notify(e.message); }
  };
  const turn = p.fen.split(' ')[1];
  return (
    <li className="evs-row">
      <div className="evs-board"><Board fen={p.fen} orientation={turn === 'b' ? 'black' : 'white'} movable={false} sound={false} animation={0} coordinates={false}
        arrows={[{ from: p.bestUci.slice(0, 2), to: p.bestUci.slice(2, 4), color: 'green' }]} label="Position" /></div>
      <div className="evs-info">
        <p className="evs-best"><b>{turn === 'w' ? 'White' : 'Black'} plays {p.bestSan}</b> <span className="muted">{evalText(p.evalCp)} · quality {p.quality} · rating {p.rating} · {p.plays ? `${p.wins}/${p.plays} found` : 'not played yet'}</span></p>
        <p className="muted small" dir="ltr">{p.line.join(' ')}</p>
        {p.master && <p className="small">{p.master.white} – {p.master.black}, {p.master.event}{p.master.year && !String(p.master.event || '').includes(String(p.master.year)) ? `, ${p.master.year}` : ''}. Played: <b>{p.master.san}</b></p>}
        <div className="evs-edit">
          <label>Idea
            <select value={p.theme} disabled={busy} onChange={e => patch({ theme: e.target.value })}>
              {THEMES.map(k => <option key={k} value={k}>{THEME_NAMES[k]}</option>)}
            </select>
          </label>
          <label className="evs-grow">Own sentence (empty: the idea’s sentence)
            <input value={explanation} maxLength={300} onChange={e => setExplanation(e.target.value)}
              onBlur={() => explanation !== (p.explanation || '') && patch({ explanation })} placeholder="Rd1 takes the only open file before Black can double rooks." />
          </label>
        </div>
        <div className="evs-actions">
          {p.status !== 'live' && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => patch({ status: 'live' })}><Check size={15} /> Approve</button>}
          {p.status !== 'hidden' && <button className="btn btn-sm" disabled={busy} onClick={() => patch({ status: 'hidden' })}><EyeOff size={15} /> Hide</button>}
          {p.status === 'hidden' && <button className="btn btn-sm" disabled={busy} onClick={() => patch({ status: 'review' })}>Back to review</button>}
          <button className="btn btn-sm btn-ghost" onClick={remove}><Trash2 size={15} /> Delete</button>
        </div>
      </div>
    </li>
  );
}

/** Paste a FEN, or a PGN and a move: the engine checks it, then it is saved. */
function AddPosition({ notify, onSaved }) {
  const [text, setText] = useState('');
  const [move, setMove] = useState('');
  const [side, setSide] = useState('w');
  const [found, setFound] = useState(null);
  const [explanation, setExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const isPgn = /\d\.\s*[a-hNBRQKO]/.test(text) || text.includes('[');
  const check = async () => {
    setBusy(true); setFound(null);
    try { setFound(await api('/api/admin/evaluate/examine', { method: 'POST', body: isPgn ? { pgn: text, move: Number(move), side } : { fen: text } })); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const save = async status => {
    setBusy(true);
    try { await api('/api/admin/evaluate/save', { method: 'POST', body: { position: found, status, explanation } }); notify('Position saved.'); setFound(null); setText(''); setExplanation(''); onSaved(); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="panel evs-add">
      <h3>Add a position</h3>
      <p className="muted small">Paste a FEN, or a whole game in PGN and the move the position comes before. The engine checks it first (about half a minute).</p>
      <textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="r1bq1rk1/pp2bppp/2n1pn2/... w - - 0 12   or a PGN" />
      {isPgn && (
        <div className="evs-edit">
          <label>Move number<input type="number" min="1" value={move} onChange={e => setMove(e.target.value)} /></label>
          <label>Side to move<select value={side} onChange={e => setSide(e.target.value)}><option value="w">White</option><option value="b">Black</option></select></label>
        </div>
      )}
      <button className="btn" disabled={busy || !text.trim() || (isPgn && !move)} onClick={check}><Search size={15} /> {busy && !found ? 'Checking…' : 'Check with the engine'}</button>
      {found && (
        <div className="evs-found">
          <div className="evs-board"><Board fen={found.fen} orientation={found.fen.split(' ')[1] === 'b' ? 'black' : 'white'} movable={false} sound={false} animation={0}
            arrows={[{ from: found.bestUci.slice(0, 2), to: found.bestUci.slice(2, 4), color: 'green' }]} label="Position" /></div>
          <div className="evs-info">
            <p><b>Best: {found.bestSan}</b> · {THEME_NAMES[found.theme]} · quality {found.quality} · {evalText(found.evalCp)}</p>
            <p className="muted small" dir="ltr">{found.line.join(' ')}</p>
            {found.warnings.length > 0
              ? <p className="callout callout-hint small">The finder would skip it: {found.warnings.join('; ')}.</p>
              : <p className="callout callout-good small">It passes every check.</p>}
            <label className="evs-grow">Own sentence (optional)<input value={explanation} maxLength={300} onChange={e => setExplanation(e.target.value)} /></label>
            <div className="evs-actions">
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => save('live')}>Save as live</button>
              <button className="btn btn-sm" disabled={busy} onClick={() => save('review')}>Save for review</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default function EvaluatePanel({ notify }) {
  const [status, setStatus] = useState('review');
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const file = useRef(null);

  const load = useCallback(() => {
    api(`/api/admin/evaluate?status=${status}`).then(d => { setData(d); setSettings(s => s || d.settings); }).catch(e => notify(e.message));
  }, [status, notify]);
  useEffect(load, [load]);

  const saveSettings = async () => {
    try { setSettings(await api('/api/admin/evaluate/settings', { method: 'PUT', body: settings })); notify('Settings saved.'); } catch (e) { notify(e.message); }
  };
  const findNow = async () => {
    try { await api('/api/admin/evaluate/find', { method: 'POST' }); notify('Looking for up to 10 positions. It takes a few minutes; refresh later.'); load(); } catch (e) { notify(e.message); }
  };
  const importFile = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (parsed?.kind !== 'chess-arena-eval-positions') throw new Error('This is not a positions file from the finder script.');
      const r = await api('/api/admin/evaluate/import', { method: 'POST', body: { positions: parsed.positions } });
      notify(`${r.added} positions added, ${r.skipped} skipped.`);
      load();
    } catch (error) { notify(error.message); }
  };

  const counts = data?.counts || {};
  return (
    <div className="evs">
      <section className="panel">
        <header className="panel-head">
          <div>
            <h3>Evaluate the Position</h3>
            <p className="muted small">Calm positions from master games where the best move is a quiet idea. The finder publishes the clearest ones and puts borderline ones here for review. Players’ notes are never stored on the server.</p>
          </div>
          <span className="inline-form">
            <button className="btn" onClick={findNow} disabled={data?.finding || data?.engine === false} title={data?.engine === false ? 'The engine is turned off on this server. Import a file of positions instead.' : undefined}><RefreshCw size={15} /> {data?.finding ? 'Finding…' : 'Find more now'}</button>
            <button className="btn" onClick={() => file.current?.click()}><Upload size={15} /> Import a file</button>
            <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
          </span>
        </header>
        {settings && (
          <div className="evs-edit">
            <label className="evs-check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> Open to players</label>
            <label>Live positions to keep<input type="number" min="10" max="5000" value={settings.target} onChange={e => setSettings({ ...settings, target: Number(e.target.value) })} /></label>
            <label>Finder seconds per hour<input type="number" min="0" max="900" value={settings.upkeepSeconds} onChange={e => setSettings({ ...settings, upkeepSeconds: Number(e.target.value) })} /></label>
            <button className="btn btn-sm" onClick={saveSettings}>Save settings</button>
          </div>
        )}
      </section>

      <AddPosition notify={notify} onSaved={load} />

      <div className="subnav" role="tablist">
        {STATUS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={status === key} className={status === key ? 'is-on' : ''} onClick={() => setStatus(key)}>{label} ({counts[key] || 0})</button>
        ))}
      </div>
      {!data ? <p className="muted">Loading…</p>
        : !data.positions.length ? <p className="muted">No positions here.</p>
          : (
            <ul className="evs-list">
              {data.positions.map(p => (
                <PositionRow key={p.id} p={p} notify={notify}
                  onChange={next => setData(d => ({ ...d, positions: next.status === status ? d.positions.map(x => (x.id === next.id ? next : x)) : d.positions.filter(x => x.id !== next.id) }))}
                  onDelete={id => setData(d => ({ ...d, positions: d.positions.filter(x => x.id !== id) }))} />
              ))}
            </ul>
          )}
    </div>
  );
}
