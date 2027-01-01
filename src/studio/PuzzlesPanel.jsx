import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Download, Eye, EyeOff, FileText, FileUp, Trash2, TriangleAlert } from 'lucide-react';
import { api } from '../app/api.js';
import { parsePuzzleText } from '../import/puzzleText.js';
import { PUZZLE_EXAMPLE_TEXT, PUZZLE_TEMPLATE_VERSION, puzzleSyntax, puzzleTemplateText } from '../import/puzzleTemplate.js';
import { catalogOf } from '../puzzles/themes.js';
import { Dialog } from '../ui/common.jsx';
import { download } from './BookImport.jsx';
import PuzzleLibrary from './PuzzleLibrary.jsx';
import { EditPuzzle, PuzzleList, count, themeName } from './PuzzleParts.jsx';
import { t } from '../i18n.js';

/** The template lists the site's own categories, as they are named today. */
const downloadTemplate = catalog => download(`chess-arena-puzzle-template-${PUZZLE_TEMPLATE_VERSION}.txt`, puzzleTemplateText(catalog));
const downloadExample = () => download(`chess-arena-example-puzzles-${PUZZLE_TEMPLATE_VERSION}.txt`, PUZZLE_EXAMPLE_TEXT);

/** Studio → Puzzles: the library with its categories, and the files it was filled from. */
export default function PuzzlesPanel({ notify }) {
  const [data, setData] = useState(null); // { categories, counts, total }
  const [packs, setPacks] = useState(null);
  const [area, setArea] = useState('library'); // 'library' | 'files'
  const [screen, setScreen] = useState('packs'); // 'packs' | 'import' | a pack's id
  const load = () => Promise.all([api('/api/puzzle-categories').then(setData), api('/api/puzzle-packs').then(setPacks)]).catch(error => notify(error.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const catalog = useMemo(() => catalogOf(data), [data]);
  if (!data || !packs) return <div className="loading"><span className="spinner" /></div>;

  const back = () => { setScreen('packs'); load(); };
  const open = packs.find(pack => pack.id === screen);
  const importing = () => { setArea('files'); setScreen('import'); };
  if (area === 'files' && screen === 'import') return <PuzzleImporter catalog={catalog} notify={notify} onBack={back} onDone={id => { load(); setScreen(id); }} />;
  if (area === 'files' && open) return <Pack pack={open} catalog={catalog} notify={notify} onBack={back} onChange={load} />;
  return (
    <>
      <div className="segmented lib-tabs" role="group" aria-label={t('Puzzles')}>
        <button aria-pressed={area === 'library'} className={area === 'library' ? 'is-on' : ''} onClick={() => setArea('library')}>{t('Categories and puzzles')}</button>
        <button aria-pressed={area === 'files'} className={area === 'files' ? 'is-on' : ''} onClick={() => setArea('files')}>{t('Import and packs')}</button>
      </div>
      {area === 'library'
        ? <PuzzleLibrary data={data} catalog={catalog} packs={packs} setData={setData} reload={load} notify={notify} onImport={importing} />
        : <Files packs={packs} catalog={catalog} notify={notify} load={load} setScreen={setScreen} />}
    </>
  );
}

function Files({ packs, catalog, notify, load, setScreen }) {
  const [busy, setBusy] = useState(false);
  const setPublished = async (pack, published) => {
    try { await api(`/api/puzzle-packs/${pack.id}`, { method: 'PATCH', body: { published } }); notify(published ? t('Players can meet these puzzles.') : t('Pack hidden from players.')); load(); } catch (error) { notify(error.message); }
  };
  const addStarter = async () => {
    setBusy(true);
    try { const added = await api('/api/puzzle-packs/starter', { method: 'POST' }); notify(t('Starter pack added: {added}.', { added: count(added.added, 'puzzle') })); load(); } catch (error) { notify(error.message); } finally { setBusy(false); }
  };
  return (
    <div className="import-guide">
      <section className="panel import-hero">
        <div>
          <span className="badge">{t('Template version {PUZZLE_TEMPLATE_VERSION}', { PUZZLE_TEMPLATE_VERSION })}</span>
          <h3>{t('Write puzzles in a text file')}</h3>
          <p className="muted">{t('Moves, explanations, arrows on the board, notes, hints, and who each puzzle is for (“ELO: 300-400”). The template explains everything. Import the file and the puzzles are playable at once.')}</p>
        </div>
        <div className="import-actions">
          <button className="btn" onClick={() => downloadTemplate(catalog)}><Download size={15} /> {t('Download the template')}</button>
          <button className="btn" onClick={downloadExample}><Download size={15} /> {t('Download the examples')}</button>
          <button className="btn btn-primary" onClick={() => setScreen('import')}><FileUp size={15} /> {t('Import puzzles')}</button>
        </div>
      </section>

      <section className="panel">
        <header className="panel-head">
          <div><h3>{t('Puzzle packs')}</h3><p className="muted small">{t('Each imported file is a pack. Players never see packs: they see categories, and puzzles near their own rating.')}</p></div>
          {!packs.some(pack => pack.title === 'Starter pack') && <button className="btn btn-sm" disabled={busy} onClick={addStarter}>{busy ? t('Adding…') : t('Add the starter pack')}</button>}
        </header>
        {packs.length ? (
          <div className="pack-scroll"><table className="table">
            <thead><tr><th>{t('Pack')}</th><th className="num">{t('Puzzles')}</th><th>{t('Elo')}</th><th className="num">{t('Times played')}</th><th>{t('Players')}</th><th /></tr></thead>
            <tbody>
              {packs.map(pack => (
                <tr key={pack.id}>
                  <td><button className="link" onClick={() => setScreen(pack.id)} dir="auto">{pack.title}</button>{pack.author && <span className="muted small"> {t('by {author}', { author: pack.author })}</span>}</td>
                  <td className="num">{pack.puzzles}{pack.hidden > 0 && <span className="muted small"> {t('({hidden} hidden)', { hidden: pack.hidden })}</span>}</td>
                  <td>{pack.puzzles ? `${pack.min}–${pack.max}` : '–'}</td>
                  <td className="num">{pack.plays}</td>
                  <td><label className="pack-switch"><input type="checkbox" checked={pack.published} onChange={event => setPublished(pack, event.target.checked)} /> {pack.published ? t('Can play') : t('Hidden')}</label></td>
                  <td className="num"><button className="btn btn-sm" onClick={() => setScreen(pack.id)}>{t('Open it')}</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="muted">{t('No puzzles yet. Import a file, or add the starter pack: 1,400 puzzles from real games, in every category, from beginner to expert.')}</p>}
      </section>

      <section className="syntax">
        <h3 className="section-title">{t('How to write puzzles')}</h3>
        {puzzleSyntax(catalog).map(group => (
          <div key={group.title} className="syntax-group">
            <h4>{t(group.title)}</h4>
            <dl>{group.items.map(item => <div key={item.label}><dt><code dir="auto">{item.label}</code></dt><dd>{t(item.use)}</dd></div>)}</dl>
          </div>
        ))}
      </section>
      <details className="example-box"><summary>{t('Show the example puzzles')}</summary><pre>{PUZZLE_EXAMPLE_TEXT}</pre></details>
    </div>
  );
}

/** One stored pack: its puzzles, each with its own Elo, categories and visibility. */
function Pack({ pack, catalog, notify, onBack, onChange }) {
  const [puzzles, setPuzzles] = useState(null);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null); // 'pack' | a puzzle
  useEffect(() => { api(`/api/puzzle-packs/${pack.id}/puzzles`).then(rows => setPuzzles(rows.map(row => ({ ...row, key: row.id })))).catch(error => notify(error.message)); }, [pack.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = async (puzzle, body) => {
    const row = await api(`/api/puzzles/${puzzle.id}`, { method: 'PATCH', body });
    setPuzzles(list => list.map(item => (item.id === row.id ? { ...row, key: row.id } : item)));
  };
  const save = async () => {
    try { const source = await api(`/api/puzzle-packs/${pack.id}/source`); download(`${source.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.txt`, source.text); } catch (error) { notify(error.message); }
  };
  const remove = async () => {
    try {
      if (removing === 'pack') { await api(`/api/puzzle-packs/${pack.id}`, { method: 'DELETE' }); notify(t('Pack deleted.')); onBack(); return; }
      await api(`/api/puzzles/${removing.id}`, { method: 'DELETE' });
      setPuzzles(list => list.filter(item => item.id !== removing.id));
      setRemoving(null);
      onChange();
    } catch (error) { notify(error.message); }
  };
  return (
    <div className="importer">
      <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} /> {t('All packs')}</button>
      <header className="page-head">
        <div><h1 dir="auto">{pack.title}</h1><p className="lede" dir="auto">{pack.description || count(pack.puzzles, 'puzzle')}</p></div>
        <span className="inline-form"><button className="btn btn-sm" onClick={save}><Download size={14} /> {t('Download the file')}</button><button className="btn btn-sm btn-quiet" onClick={() => setRemoving('pack')}><Trash2 size={14} /> {t('Delete the pack')}</button></span>
      </header>
      <p className="muted small">{t('To change texts, moves or arrows, download the file, edit it and import it again. Elo and categories can be changed here too; importing the file again sets them back to what the file says.')}</p>
      {!puzzles ? <div className="loading"><span className="spinner" /></div> : (
        <PuzzleList puzzles={puzzles} catalog={catalog} actions={puzzle => (
          <>
            <button className="btn btn-sm" onClick={() => setEditing(puzzle)}>{t('Edit')}</button>
            <button className="icon-btn" title={puzzle.hidden ? t('Show to players') : t('Hide from players')} aria-label={puzzle.hidden ? t('Show to players') : t('Hide from players')} onClick={() => change(puzzle, { hidden: !puzzle.hidden }).catch(error => notify(error.message))}>{puzzle.hidden ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            <button className="icon-btn" title={t('Delete')} aria-label={t('Delete')} onClick={() => setRemoving(puzzle)}><Trash2 size={16} /></button>
          </>
        )} />
      )}
      {editing && <EditPuzzle puzzle={editing} catalog={catalog} onClose={() => setEditing(null)} onSave={async body => { await change(editing, body); setEditing(null); notify(t('Puzzle saved.')); }} />}
      {removing && (
        <Dialog title={removing === 'pack' ? t('Delete “{title}”?', { title: pack.title }) : t('Delete this puzzle?')} onClose={() => setRemoving(null)} footer={<><button className="btn btn-quiet" onClick={() => setRemoving(null)}>{t('Cancel')}</button><button className="btn btn-danger" onClick={remove}>{t('Delete')}</button></>}>
          <p>{removing === 'pack' ? t('All {puzzles} and their results are deleted. Players keep their ratings. To take them away for a while, hide the pack instead.', { puzzles: count(pack.puzzles, 'puzzle') }) : t('Its results are deleted too. Players keep their ratings.')}</p>
        </Dialog>
      )}
    </div>
  );
}

/** Upload or paste, read every problem with its line, try the puzzles, then add them. */
function PuzzleImporter({ catalog, notify, onBack, onDone }) {
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [pasting, setPasting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [check, setCheck] = useState(null); // what adding this file would change
  const [removeMissing, setRemoveMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const input = useRef(null);
  const result = useMemo(() => (text.trim() && !pasting ? parsePuzzleText(text, catalog) : null), [text, pasting, catalog]);
  const lines = useMemo(() => text.replace(/\r\n?/g, '\n').split('\n'), [text]);
  const puzzles = useMemo(() => (result?.puzzles || []).map(puzzle => ({ ...puzzle, key: puzzle.signature, min: puzzle.elo.min, max: puzzle.elo.max })), [result]);
  const errors = result?.errors || [];

  useEffect(() => {
    setCheck(null); setProblem(''); setRemoveMissing(false);
    if (!result || result.errors.length) return undefined;
    let alive = true;
    api('/api/puzzle-packs/import', { method: 'POST', body: { text, check: true } }).then(found => alive && setCheck(found)).catch(error => alive && setProblem(error.message));
    return () => { alive = false; };
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const read = file => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { notify(t('The file is larger than 5 MB. Split it in two.')); return; }
    const reader = new FileReader();
    reader.onload = () => { setText(String(reader.result || '')); setName(file.name); setPasting(false); };
    reader.onerror = () => notify(t('The file could not be read.'));
    reader.readAsText(file, 'utf-8');
  };
  const add = async () => {
    setBusy(true);
    try {
      const saved = await api('/api/puzzle-packs/import', { method: 'POST', body: { text, removeMissing } });
      notify(saved.updated ? saved.removed ? t('{added} added, {updated} updated, {removed} removed.', { added: count(saved.added, 'new puzzle'), updated: saved.updated, removed: saved.removed }) : t('{added} added, {updated} updated.', { added: count(saved.added, 'new puzzle'), updated: saved.updated }) : saved.removed ? t('{added} added, {removed} removed.', { added: count(saved.added, 'new puzzle'), removed: saved.removed }) : t('{added} added.', { added: count(saved.added, 'new puzzle') }));
      onDone(saved.id);
    } catch (error) { setProblem(error.message); } finally { setBusy(false); }
  };
  const picker = <input ref={input} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={event => { read(event.target.files?.[0]); event.target.value = ''; }} />;
  return (
    <div className="importer">
      <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} /> {t('Back')}</button>
      <header className="page-head">
        <div><h1>{t('Import puzzles')}</h1><p className="lede">{t('Choose a text file written with the puzzle template (version {PUZZLE_TEMPLATE_VERSION}). Nothing is added until you confirm.', { PUZZLE_TEMPLATE_VERSION })}</p></div>
        <span className="inline-form"><button className="btn btn-sm" onClick={() => downloadTemplate(catalog)}><Download size={14} /> {t('Template')}</button><button className="btn btn-sm" onClick={downloadExample}><Download size={14} /> {t('Examples')}</button></span>
      </header>
      {picker}
      {!text || pasting ? (pasting ? (
        <div className="stack">
          <textarea className="input import-paste" aria-label={t('Puzzle text')} value={text} onChange={event => { setText(event.target.value); setName(t('Pasted text')); }} placeholder={t('Paste the puzzles here, starting with the TEMPLATE line.')} spellCheck={false} />
          <div className="inline-form"><button className="btn btn-primary" disabled={!text.trim()} onClick={() => setPasting(false)}>{t('Check the puzzles')}</button><button className="btn btn-quiet" onClick={() => { setPasting(false); setText(''); }}>{t('Cancel')}</button></div>
        </div>
      ) : (
        <div className={`dropzone import-drop ${dragging ? 'is-dragging' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); read(event.dataTransfer.files?.[0]); }}>
          <FileUp size={30} /><b>{t('Drop your puzzle file here')}</b><span className="muted">{t('or')}</span>
          <button className="btn btn-primary" onClick={() => input.current?.click()}>{t('Choose a .txt file')}</button>
          <button className="link" onClick={() => setPasting(true)}>{t('Paste the text instead')}</button>
        </div>
      )) : (
        <>
          <div className="import-file">
            <FileText size={16} /> <b>{name}</b> <span className="muted">· {count(lines.length, 'line')}</span>
            <span className="setup-row-spacer" />
            <button className="btn btn-sm" onClick={() => input.current?.click()}>{t('Choose another file')}</button>
            <button className="btn btn-sm btn-quiet" onClick={() => setPasting(true)}>{t('Edit the text here')}</button>
          </div>
          {errors.length > 0 ? (
            <section className="import-problems" aria-live="polite">
              <h3><AlertCircle size={18} /> {t('{n} to fix before importing', { n: count(errors.length, 'problem') })}</h3>
              <p className="muted">{t('Fix these in your file and choose it again, or edit the text here. Nothing has been added.')}</p>
              <ol>
                {errors.slice(0, 200).map((error, i) => (
                  <li key={i}>
                    <div className="problem-head"><span className="problem-line">{t('Line {line}', { line: error.line })}</span>{error.where && <span className="muted" dir="auto">{t(error.where)}</span>}</div>
                    <p>{t(error.message)}</p>
                    {lines[error.line - 1]?.trim() && <code className="problem-source" dir="auto">{lines[error.line - 1].trim()}</code>}
                  </li>
                ))}
              </ol>
              {errors.length > 200 && <p className="muted">{t('…and {n} more.', { n: errors.length - 200 })}</p>}
            </section>
          ) : result && (
            <>
              <section className="panel pack-summary">
                <div>
                  <h2 dir="auto">{result.pack.title}</h2>
                  <p>{t('{puzzles}, Elo {min} to {max}.', { puzzles: count(result.stats.puzzles, 'puzzle'), min: result.stats.min, max: result.stats.max })}</p>
                  <p className="muted small">{Object.entries(result.stats.byTheme).map(([key, n]) => `${themeName(catalog.theme(key))} ${n}`).join(' · ')}</p>
                  {check && <p className="small">{check.pack ? t('You already have “{title}”: {updated} updated, {added} new.', { title: check.pack.title, updated: count(check.updated, 'puzzle'), added: check.added }) : t('This is a new pack.')}{check.elsewhere > 0 && ` ${t('{elsewhere} already in {v} will be left as they are.', { elsewhere: count(check.elsewhere, 'puzzle'), v: check.elsewhereIn.map(title => `“${title}”`).join(', ') })}`}</p>}
                  {check?.missing > 0 && <label className="small pack-switch"><input type="checkbox" checked={removeMissing} onChange={event => setRemoveMissing(event.target.checked)} /> {t('Also delete {missing} of this pack no longer in the file', { missing: count(check.missing, 'puzzle') })}</label>}
                </div>
                <button className="btn btn-primary btn-lg" disabled={busy || !check || (!check.added && !check.updated)} onClick={add}><Check size={17} /> {busy ? t('Adding…') : check?.pack ? t('Update the pack') : t('Add these puzzles')}</button>
              </section>
              {problem && <p className="callout callout-bad" role="alert"><AlertCircle size={16} /> {t(problem)}</p>}
              {result.warnings.length > 0 && <ul className="import-warnings">{result.warnings.slice(0, 50).map((warning, i) => <li key={i}><TriangleAlert size={14} /> <span>{t(warning.message)}</span> <span className="muted">{t('· {where}, line {line}', { where: t(warning.where), line: warning.line })}</span></li>)}</ul>}
              <PuzzleList puzzles={puzzles} catalog={catalog} />
            </>
          )}
        </>
      )}
    </div>
  );
}
