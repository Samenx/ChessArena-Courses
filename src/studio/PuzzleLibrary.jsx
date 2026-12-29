import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../app/api.js';
import { translate } from '../i18n.arabic.js';
import Art, { ART_KEYS, PALETTE } from '../puzzles/Art.jsx';
import { CATEGORY_COLORS, RESERVED, wordsOf } from '../puzzles/themes.js';
import { Dialog } from '../ui/common.jsx';
import { EditPuzzle, PuzzleRow, TryPuzzle, count, themeName } from './PuzzleParts.jsx';
import { dateLocale, t } from '../i18n.js';

const LEVELS = [['Below 600', null, 600], ['600 to 999', 600, 1000], ['1000 to 1399', 1000, 1400], ['1400 to 1799', 1400, 1800], ['1800 and up', 1800, null]];
const NO_FILTERS = { q: '', level: '', status: '', pack: '' };

/** A new key from a name: "Rook endings" → "rook-endings", never one already used. */
function newKey(name, catalog) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
  const start = base.length > 1 ? base : `topic-${Math.random().toString(36).slice(2, 8)}`;
  const used = new Set([...RESERVED, ...catalog.categories.map(item => item.key), ...catalog.themes.map(item => item.key)]);
  for (let n = 1; ; n += 1) { const key = n === 1 ? start : `${start}-${n}`; if (!used.has(key)) return key; }
}
const moved = (list, from, by) => { const next = [...list]; next.splice(from + by, 0, next.splice(from, 1)[0]); return next; };

const ThemeOptions = ({ catalog, except = null }) => catalog.categories.filter(category => category.themes.some(theme => theme.key !== except)).map(category => (
  <optgroup key={category.key} label={themeName(category)}>{category.themes.filter(theme => theme.key !== except).map(theme => <option key={theme.key} value={theme.key}>{themeName(theme)}</option>)}</optgroup>
));

/** The categories on one side, the puzzles of the chosen one on the other. Every change is saved at once. */
export default function PuzzleLibrary({ data, catalog, packs, setData, reload, notify, onImport }) {
  const [at, setAt] = useState(null); // null: everything, or { category } or { theme }
  const [dialog, setDialog] = useState(null); // { kind: 'category' | 'theme' | 'remove', item, category }
  const { categories, counts, total } = data;
  const theme = at?.theme ? catalog.theme(at.theme) : null;
  const category = categories.find(item => item.key === (theme ? theme.category : at?.category)) || null;

  /** Saves the whole list of categories; `move` says where the puzzles of a deleted sub-category go. */
  const save = async (next, message, move) => {
    const saved = await api('/api/puzzle-categories', { method: 'PUT', body: { categories: next, move } });
    setData(saved);
    if (message) notify(message);
  };
  const attempt = (...args) => save(...args).catch(error => notify(error.message));
  const inCategory = (key, change) => categories.map(item => (item.key === key ? { ...item, ...change(item) } : item));

  const list = theme ? category.themes : categories;
  const place = list.findIndex(item => item.key === (theme || category)?.key);
  const shift = by => attempt(theme ? inCategory(category.key, item => ({ themes: moved(item.themes, place, by) })) : moved(categories, place, by));
  const toggle = () => {
    const item = theme || category, hidden = !item.hidden;
    return attempt(theme ? inCategory(category.key, c => ({ themes: c.themes.map(x => (x.key === theme.key ? { ...x, hidden } : x)) })) : inCategory(category.key, () => ({ hidden })), hidden ? t('“{name}” is hidden from the Puzzles page.', { name: themeName(item) }) : t('“{name}” is on the Puzzles page.', { name: themeName(item) }));
  };
  const saveCategory = async values => {
    const { item } = dialog;
    if (item) await save(inCategory(item.key, () => values), t('Category saved.'));
    else { const key = newKey(values.name, catalog); await save([...categories, { key, hidden: false, themes: [], ...values }], t('“{name}” added.', { name: values.name })); setAt({ category: key }); }
    setDialog(null);
  };
  const saveTheme = async ({ home, ...values }) => {
    const { item } = dialog;
    const key = item?.key || newKey(values.name, catalog);
    const next = { hidden: false, names: [], ...item, ...values, key };
    if (item && item.category === home) await save(inCategory(home, c => ({ themes: c.themes.map(x => (x.key === key ? next : x)) })), t('Sub-category saved.'));
    else await save(categories.map(c => ({ ...c, themes: [...c.themes.filter(x => x.key !== key), ...(c.key === home ? [next] : [])] })), item ? t('Sub-category saved.') : t('“{name}” added. It appears on the Puzzles page once it has puzzles.', { name: values.name }));
    setAt({ theme: key });
    setDialog(null);
  };
  const remove = async to => {
    const { item, kind } = dialog;
    if (kind === 'remove-theme') await save(categories.map(c => ({ ...c, themes: c.themes.filter(x => x.key !== item.key) })), t('“{name}” deleted.', { name: themeName(item) }), to ? { [item.key]: to } : undefined);
    else await save(categories.filter(c => c.key !== item.key).map(c => (c.key === to ? { ...c, themes: [...c.themes, ...item.themes] } : c)), t('“{name}” deleted.', { name: themeName(item) }));
    setAt(kind === 'remove-theme' ? { category: item.category } : to ? { category: to } : null);
    setDialog(null);
  };

  const row = (item, kind) => {
    const n = kind === 'theme' ? counts[item.key]?.puzzles || 0 : null;
    const on = at?.[kind] === item.key;
    return (
      <button className={`lib-row ${kind === 'category' ? 'is-category' : ''} ${on ? 'is-on' : ''} ${item.hidden ? 'is-off' : ''}`} aria-current={on || undefined} onClick={() => setAt({ [kind]: item.key })}>
        {kind === 'category' && <i className="lib-dot" style={{ background: PALETTE[item.color][0] }} />}
        <span dir="auto">{themeName(item)}</span>{item.hidden && <EyeOff size={14} aria-label={t('Hidden')} />}{n !== null && <small>{n}</small>}
      </button>
    );
  };
  return (
    <div className="lib">
      <nav className="lib-tree" aria-label={t('Puzzle categories')}>
        <button className={`lib-row is-category ${at ? '' : 'is-on'}`} aria-current={!at || undefined} onClick={() => setAt(null)}><span>{t('All puzzles')}</span><small>{total.toLocaleString('en')}</small></button>
        <ul>{categories.map(item => <li key={item.key}>{row(item, 'category')}<ul>{item.themes.map(sub => <li key={sub.key}>{row(sub, 'theme')}</li>)}</ul></li>)}</ul>
        <button className="btn btn-sm" onClick={() => setDialog({ kind: 'category' })}><Plus size={15} /> {t('New category')}</button>
      </nav>

      <div>
        <header className="lib-head">
          {theme ? <Art name={theme.art} color={theme.color} /> : category ? <Art name={category.themes[0]?.art || 'one-pawn'} color={category.color} /> : <Art name="mixed" />}
          <div>
            <h2 dir="auto">{themeName(theme || category) || t('All puzzles')}{(theme || category)?.hidden && <span className="badge">{t('Hidden')}</span>}</h2>
            {theme ? <p>{wordsOf(theme, 'about', dateLocale(), translate)}</p> : category ? <p>{count(category.themes.length, 'sub-category', 'sub-categories')}</p> : <p>{t('{total} in {n}. Choose a category to change it, or work on the puzzles below.', { total: count(total, 'puzzle'), n: count(categories.length, 'category', 'categories') })}</p>}
            {category && (
              <div className="lib-tools">
                <button className="btn btn-sm" onClick={() => setDialog({ kind: theme ? 'theme' : 'category', item: theme || category })}><Pencil size={14} /> {t('Edit')}</button>
                <button className="btn btn-sm" onClick={toggle}>{(theme || category).hidden ? <><Eye size={14} /> {t('Show')}</> : <><EyeOff size={14} /> {t('Hide')}</>}</button>
                {!theme && <button className="btn btn-sm" onClick={() => setDialog({ kind: 'theme', category: category.key })}><Plus size={14} /> {t('New sub-category')}</button>}
                <button className="icon-btn" aria-label={t('Move up')} title={t('Move up')} disabled={place < 1} onClick={() => shift(-1)}><ArrowUp size={16} /></button>
                <button className="icon-btn" aria-label={t('Move down')} title={t('Move down')} disabled={place === list.length - 1} onClick={() => shift(1)}><ArrowDown size={16} /></button>
                {(theme ? !theme.builtIn : categories.length > 1) && <button className="icon-btn" aria-label={t('Delete')} title={t('Delete')} onClick={() => setDialog({ kind: theme ? 'remove-theme' : 'remove-category', item: theme || category })}><Trash2 size={16} /></button>}
              </div>
            )}
          </div>
        </header>
        {theme?.use && <p className="lib-hint muted small">{t('What belongs here: {use}', { use: theme.use })}</p>}
        {(theme?.hidden || category?.hidden) && <p className="lib-hint muted small">{t('Players cannot choose it, but its puzzles still come up in Mixed puzzles. To take the puzzles away too, select them and choose Hide.')}</p>}
        <Puzzles key={theme ? `t-${theme.key}` : category ? `c-${category.key}` : 'all'} keys={theme ? [theme.key] : category ? category.themes.map(item => item.key) : null}
          theme={theme} levels={theme ? counts[theme.key]?.levels || [0, 0, 0, 0, 0] : null} catalog={catalog} packs={packs} notify={notify} reload={reload} onImport={onImport} />
      </div>

      {dialog?.kind === 'category' && <CategoryDialog item={dialog.item} onClose={() => setDialog(null)} onSave={saveCategory} />}
      {dialog?.kind === 'theme' && <ThemeDialog item={dialog.item} home={dialog.category} categories={categories} onClose={() => setDialog(null)} onSave={saveTheme} />}
      {dialog?.kind === 'remove-theme' && (
        <RemoveDialog title={t('Delete “{name}”?', { name: themeName(dialog.item) })} needs={counts[dialog.item.key]?.puzzles > 0} onClose={() => setDialog(null)} onRemove={remove}
          text={counts[dialog.item.key]?.puzzles ? t('It holds {puzzles}. They are kept: choose where they go.', { puzzles: count(counts[dialog.item.key].puzzles, 'puzzle') }) : t('It is empty.')} options={<ThemeOptions catalog={catalog} except={dialog.item.key} />} />
      )}
      {dialog?.kind === 'remove-category' && (
        <RemoveDialog title={t('Delete “{name}”?', { name: themeName(dialog.item) })} needs={dialog.item.themes.length > 0} onClose={() => setDialog(null)} onRemove={remove}
          text={dialog.item.themes.length ? t('Its {n} and their puzzles are kept: choose the category they move to.', { n: count(dialog.item.themes.length, 'sub-category', 'sub-categories') }) : t('It is empty.')} options={categories.filter(c => c.key !== dialog.item.key).map(c => <option key={c.key} value={c.key}>{themeName(c)}</option>)} />
      )}
    </div>
  );
}

/* ---------- The puzzles of the chosen place ---------- */

function Puzzles({ keys, theme, levels, catalog, packs, notify, reload, onImport }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [found, setFound] = useState(null); // { ids, puzzles }
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [trying, setTrying] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const latest = useRef(0);
  const empty = keys && !keys.length;
  const filtered = Object.values(filters).some(Boolean);

  const fetchPage = offset => {
    const [, min, max] = LEVELS[filters.level] || [];
    const query = new URLSearchParams(Object.entries({ themes: keys?.join(','), min, max, status: filters.status, pack: filters.pack, q: filters.q.trim(), offset }).filter(([, value]) => value));
    return api(`/api/puzzle-library?${query}`);
  };
  const load = async () => {
    const turn = latest.current += 1;
    try {
      const next = empty ? { ids: [], puzzles: [] } : await fetchPage(0);
      if (turn !== latest.current) return;
      setFound(next);
      setPicked(old => new Set(next.ids.filter(id => old.has(id))));
    } catch (error) { if (turn === latest.current) notify(error.message); }
  };
  useEffect(() => { const wait = setTimeout(load, filters.q ? 250 : 0); return () => clearTimeout(wait); }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = async () => { const turn = latest.current; try { const next = await fetchPage(found.puzzles.length); if (turn === latest.current) setFound(old => ({ ids: old.ids, puzzles: [...old.puzzles, ...next.puzzles] })); } catch (error) { notify(error.message); } };
  const set = change => setFilters(old => ({ ...old, ...change }));
  const refresh = () => Promise.all([load(), reload()]);

  const change = async (action, to) => {
    setBusy(true);
    try {
      const { changed } = await api('/api/puzzle-library', { method: 'POST', body: { ids: [...picked], action, theme: to, from: theme?.key } });
      const where = to && `“${themeName(catalog.theme(to))}”`;
      notify({ show: t('{changed} can be played.', { changed: count(changed, 'puzzle') }), hide: t('{changed} hidden.', { changed: count(changed, 'puzzle') }), delete: t('{changed} deleted.', { changed: count(changed, 'puzzle') }), move: t('{changed} moved to {where}.', { changed: count(changed, 'puzzle'), where }), add: t('{changed} added to {where}.', { changed: count(changed, 'puzzle'), where }) }[action]);
      setPicked(new Set());
      await refresh();
    } catch (error) { notify(error.message); } finally { setBusy(false); setDeleting(false); }
  };
  const pick = id => setPicked(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const n = found?.ids.length || 0, tallest = levels ? Math.max(1, ...levels) : 1;
  const playing = trying && found ? found.puzzles.findIndex(puzzle => puzzle.id === trying) : -1;
  if (empty) return <div className="lib-empty"><p>{t('This category has no sub-categories yet. Add one, then fill it with puzzles.')}</p></div>;
  return (
    <>
      {levels && (
        <div className="lib-levels" role="group" aria-label={t('Puzzles by Elo')}>
          {LEVELS.map(([name], i) => (
            <button key={name} aria-pressed={filters.level === String(i)} className={`${filters.level === String(i) ? 'is-on' : ''} ${levels[i] ? '' : 'is-empty'}`} onClick={() => set({ level: filters.level === String(i) ? '' : String(i) })}>
              <i style={{ '--full': `${(levels[i] / tallest) * 100}%` }} /><span><b>{levels[i]}</b><br />{t(name)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="lib-filters">
        <input className="input" type="search" aria-label={t('Search the puzzles')} placeholder={t('Search titles and explanations')} value={filters.q} onChange={event => set({ q: event.target.value })} />
        {!levels && <select className="select" aria-label={t('Elo')} value={filters.level} onChange={event => set({ level: event.target.value })}><option value="">{t('Any Elo')}</option>{LEVELS.map(([name], i) => <option key={name} value={i}>{t(name)}</option>)}</select>}
        <select className="select" aria-label={t('Visibility')} value={filters.status} onChange={event => set({ status: event.target.value })}><option value="">{t('Shown and hidden')}</option><option value="shown">{t('Shown')}</option><option value="hidden">{t('Hidden')}</option></select>
        {packs.length > 1 && <select className="select" aria-label={t('Pack')} value={filters.pack} onChange={event => set({ pack: event.target.value })}><option value="">{t('Any pack')}</option>{packs.map(pack => <option key={pack.id} value={pack.id}>{pack.title}</option>)}</select>}
      </div>
      {!found ? <div className="loading"><span className="spinner" /></div> : !n ? (
        <div className="lib-empty">
          <p>{filtered ? t('No puzzle matches these filters.') : theme ? t('No puzzles here yet. Import a file with “CATEGORY: {name}”, or select puzzles elsewhere and move them here.', { name: theme.name }) : t('No puzzles here yet. Import a file, or select puzzles elsewhere and move them here.')}</p>
          {filtered ? <button className="btn btn-sm" onClick={() => setFilters(NO_FILTERS)}>{t('Clear the filters')}</button> : <button className="btn btn-sm" onClick={onImport}>{t('Import puzzles')}</button>}
        </div>
      ) : (
        <>
          <div className={`lib-bar ${picked.size ? 'is-active' : ''}`}>
            <label><input type="checkbox" checked={picked.size === n} ref={node => { if (node) node.indeterminate = picked.size > 0 && picked.size < n; }} onChange={() => setPicked(picked.size === n ? new Set() : new Set(found.ids))} /> {picked.size ? t('{n} selected', { n: picked.size.toLocaleString('en') }) : t('Select all {n}', { n: count(n, 'puzzle') })}</label>
            {picked.size > 0 && <>
              <span className="lib-space" />
              <select className="select select-sm" aria-label={t('Move to')} disabled={busy} value="" onChange={event => change('move', event.target.value)}><option value="">{t('Move to…')}</option><ThemeOptions catalog={catalog} except={theme?.key} /></select>
              <select className="select select-sm" aria-label={t('Also add to')} disabled={busy} value="" onChange={event => change('add', event.target.value)}><option value="">{t('Also add to…')}</option><ThemeOptions catalog={catalog} except={theme?.key} /></select>
              <button className="btn btn-sm" disabled={busy} onClick={() => change('show')}>{t('Show')}</button>
              <button className="btn btn-sm" disabled={busy} onClick={() => change('hide')}>{t('Hide')}</button>
              <button className="btn btn-sm btn-danger-quiet" disabled={busy} onClick={() => setDeleting(true)}>{t('Delete')}</button>
            </>}
          </div>
          <ul className="pack-list">
            {found.puzzles.map(puzzle => (
              <PuzzleRow key={puzzle.id} puzzle={puzzle} catalog={catalog} className={picked.has(puzzle.id) ? 'is-on' : ''} onTry={() => setTrying(puzzle.id)}
                lead={<input type="checkbox" aria-label={t('Select this puzzle')} checked={picked.has(puzzle.id)} onChange={() => pick(puzzle.id)} />}>
                <button className="btn btn-sm" onClick={() => setEditing(puzzle)}><Pencil size={14} /> {t('Edit')}</button>
              </PuzzleRow>
            ))}
          </ul>
          {n > found.puzzles.length && <button className="btn" onClick={more}>{t('Show more ({n} left)', { n: (n - found.puzzles.length).toLocaleString('en') })}</button>}
        </>
      )}
      {playing >= 0 && <TryPuzzle key={trying} puzzle={found.puzzles[playing]} catalog={catalog} onClose={() => setTrying(null)} onNext={found.puzzles[playing + 1] ? () => setTrying(found.puzzles[playing + 1].id) : null} />}
      {editing && <EditPuzzle puzzle={editing} catalog={catalog} onClose={() => setEditing(null)} onSave={async body => { await api(`/api/puzzles/${editing.id}`, { method: 'PATCH', body }); setEditing(null); notify(t('Puzzle saved.')); await refresh(); }} />}
      {deleting && <Dialog title={t('Delete {size}?', { size: count(picked.size, 'puzzle') })} onClose={() => setDeleting(false)} footer={<><button className="btn btn-quiet" onClick={() => setDeleting(false)}>{t('Cancel')}</button><button className="btn btn-danger" disabled={busy} onClick={() => change('delete')}>{t('Delete')}</button></>}><p>{t('Their results are deleted too. Players keep their Elo. To take them away for a while, hide them instead.')}</p></Dialog>}
    </>
  );
}

/* ---------- Dialogs ---------- */

/** The Arabic a reader sees today: the Studio's own, or the site's translation of the English. */
const arabicOf = (item, field) => item?.[`${field}Ar`] || (item?.[field] && translate(item[field], 'ar') !== item[field] ? translate(item[field], 'ar') : '');

function Form({ title, wide = false, onClose, onSubmit, children, label = 'Save' }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try { await onSubmit(); } catch (problem) { setError(problem.message); setBusy(false); }
  };
  return (
    <Dialog wide={wide} title={title} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {children}
        {error && <p className="field-error" role="alert">{t(error)}</p>}
        <div className="dialog-actions"><button type="button" className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{t(label)}</button></div>
      </form>
    </Dialog>
  );
}
const Field = ({ label, hint = '', values, set, name, arabic = false, ...rest }) => (
  <label className="field"><span className="field-label">{t(label)}</span><input className="input" dir={arabic ? 'rtl' : undefined} lang={arabic ? 'ar' : undefined} value={values[name]} onChange={event => set({ ...values, [name]: event.target.value })} {...rest} />{hint && <span className="field-hint">{t(hint)}</span>}</label>
);

function CategoryDialog({ item, onClose, onSave }) {
  const [values, set] = useState({ name: item?.name || '', nameAr: arabicOf(item, 'name'), color: item?.color || 'teal' });
  return (
    <Form title={item ? t('Edit the category') : t('New category')} onClose={onClose} onSubmit={() => onSave(values)} label={item ? t('Save') : t('Add the category')}>
      <div className="field-row"><Field label={t('Name')} name="name" values={values} set={set} required maxLength={60} /><Field label={t('Arabic name')} name="nameAr" values={values} set={set} arabic maxLength={60} /></div>
      <fieldset className="lib-fields"><legend className="field-label">{t('Colour of its posters')}</legend>
        <div className="lib-colors">{CATEGORY_COLORS.map(color => <label key={color} title={color} style={{ background: PALETTE[color][0] }}><input type="radio" name="color" aria-label={color} checked={values.color === color} onChange={() => set({ ...values, color })} /></label>)}</div>
      </fieldset>
    </Form>
  );
}

function ThemeDialog({ item, home, categories, onClose, onSave }) {
  const [values, set] = useState({ name: item?.name || '', nameAr: arabicOf(item, 'name'), about: item?.about || '', aboutAr: arabicOf(item, 'about'), use: item?.use || '', names: (item?.names || []).join(', '), art: item?.art || 'one-pawn', home: item?.category || home });
  const color = categories.find(category => category.key === values.home)?.color;
  return (
    <Form wide title={item ? t('Edit the sub-category') : t('New sub-category')} onClose={onClose} label={item ? t('Save') : t('Add the sub-category')}
      onSubmit={() => onSave({ ...values, names: values.names.split(/[,،]/).map(name => name.trim()).filter(Boolean) })}>
      <div className="field-row"><Field label={t('Name')} name="name" values={values} set={set} required maxLength={60} /><Field label={t('Arabic name')} name="nameAr" values={values} set={set} arabic maxLength={60} /></div>
      <div className="field-row"><Field label={t('Line under the name')} name="about" values={values} set={set} maxLength={120} placeholder={t('One piece, two victims.')} /><Field label={t('The same line in Arabic')} name="aboutAr" values={values} set={set} arabic maxLength={120} /></div>
      <label className="field"><span className="field-label">{t('Category')}</span><select className="select" value={values.home} onChange={event => set({ ...values, home: event.target.value })}>{categories.map(category => <option key={category.key} value={category.key}>{themeName(category)}</option>)}</select></label>
      <fieldset className="lib-fields"><legend className="field-label">{t('Poster')}</legend>
        <div className="lib-posters">{ART_KEYS.map(art => <label key={art}><input type="radio" name="art" aria-label={art} checked={values.art === art} onChange={() => set({ ...values, art })} /><Art name={art} color={color} /></label>)}</div>
      </fieldset>
      <Field label={t('What belongs here')} hint={t('For whoever writes puzzles: the template explains the sub-category with these words.')} name="use" values={values} set={set} maxLength={300} />
      <Field label={t('Other names a puzzle file may use')} hint={t('Separate them with commas.')} name="names" values={values} set={set} />
    </Form>
  );
}

function RemoveDialog({ title, text, needs, options, onClose, onRemove }) {
  const [to, setTo] = useState('');
  return (
    <Form title={title} onClose={onClose} label={t('Delete')} onSubmit={async () => { if (needs && !to) throw new Error(t('Choose where they go.')); await onRemove(to); }}>
      <p>{text}</p>
      {needs && <label className="field"><span className="field-label">{t('Move them to')}</span><select className="select" value={to} onChange={event => setTo(event.target.value)}><option value="">{t('Choose…')}</option>{options}</select></label>}
    </Form>
  );
}
