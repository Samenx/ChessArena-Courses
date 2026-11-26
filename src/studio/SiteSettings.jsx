import React, { useState } from 'react';
import { uploadFile } from '../app/api.js';
import { DEFAULT_HOME, HOME_TARGETS } from '../branding/home.js';
import { InlineText } from '../ui/Prose.jsx';
import ExerciseEditor from './ExerciseEditor.jsx';
import { AutoTextarea } from './fields.jsx';

function TargetSelect({ value, onChange, label }) {
  return (
    <select className="select" value={value} onChange={e => onChange(e.target.value)} aria-label={label}>
      {Object.entries(HOME_TARGETS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  );
}

/** Admin-only: home page hero (text, buttons, puzzle), brand and logo, user roles. */
export default function SiteSettings({ heroDraft, setHeroDraft, saveHero, heroImage, home, homeDraft, setHomeDraft, saveHome, brand, brandDraft, setBrandDraft, saveBrand, adminUsers, updateUserRole }) {
  const [error, setError] = useState('');
  const [puzzleKey, setPuzzleKey] = useState(0);
  const upload = async (file, apply) => {
    setError('');
    try { const media = await uploadFile(file); if (media) apply(media.url); } catch (e) { setError(e.message); }
  };
  const setHome = patch => setHomeDraft({ ...homeDraft, ...patch });
  const homeChanged = JSON.stringify(home) !== JSON.stringify(homeDraft);
  const puzzleStep = { id: 'home-puzzle', type: 'exercise', ...homeDraft.puzzle };

  return (
    <div className="site-settings">
      {error && <p className="field-error">{error}</p>}

      <section className="panel">
        <header className="panel-head">
          <div><h3>Home page</h3><p className="muted small">The introduction visitors see first, its buttons, and the puzzle next to it.</p></div>
          <span className="inline-form">
            {homeChanged && <button className="btn btn-quiet btn-sm" onClick={() => { setHomeDraft(home); setPuzzleKey(k => k + 1); }}>Discard changes</button>}
            <button className="btn btn-primary" disabled={!homeChanged} onClick={saveHome}>Save home page</button>
          </span>
        </header>
        <div className="home-preview" aria-label="Headline preview">
          <h2><InlineText text={homeDraft.title || 'Headline'} /></h2>
          {homeDraft.subtitle && <p className="muted">{homeDraft.subtitle}</p>}
        </div>
        <label className="field">
          <span className="field-label">Headline</span>
          <input className="input input-lg" maxLength={160} value={homeDraft.title} onChange={e => setHome({ title: e.target.value })} />
          <span className="field-hint">Wrap a word in *asterisks* to set it in the accent colour, e.g. “Chess books you can *play*.”</span>
        </label>
        <label className="field">
          <span className="field-label">Introduction</span>
          <AutoTextarea value={homeDraft.subtitle} onChange={value => setHome({ subtitle: value })} rows={2} />
        </label>
        <div className="field-row">
          <label className="field"><span className="field-label">Main button text</span><input className="input" maxLength={60} value={homeDraft.primaryLabel} onChange={e => setHome({ primaryLabel: e.target.value })} /></label>
          <label className="field"><span className="field-label">Main button opens</span><TargetSelect label="Main button opens" value={homeDraft.primaryTarget} onChange={value => setHome({ primaryTarget: value })} /></label>
        </div>
        <div className="field-row">
          <label className="field"><span className="field-label">Second button text <i>empty = hidden</i></span><input className="input" maxLength={60} value={homeDraft.secondaryLabel} onChange={e => setHome({ secondaryLabel: e.target.value })} /></label>
          <label className="field"><span className="field-label">Second button opens</span><TargetSelect label="Second button opens" value={homeDraft.secondaryTarget} onChange={value => setHome({ secondaryTarget: value })} /></label>
        </div>
        <div className="puzzle-settings">
          <div className="inline-form">
            <label className="check"><input type="checkbox" checked={homeDraft.showPuzzle} onChange={e => setHome({ showPuzzle: e.target.checked })} /> Show a puzzle next to the introduction</label>
            <span className="setup-row-spacer" />
            <button className="btn btn-quiet btn-sm" onClick={() => { if (window.confirm('Replace the puzzle with the original back-rank mate?')) { setHome({ puzzle: DEFAULT_HOME.puzzle }); setPuzzleKey(k => k + 1); } }}>Restore the original puzzle</button>
          </div>
          {homeDraft.showPuzzle && (
            <ExerciseEditor
              key={puzzleKey}
              step={puzzleStep}
              onChange={next => setHome({ puzzle: { title: next.title || '', explanation: next.explanation || '', exercise: next.exercise } })}
            />
          )}
        </div>
      </section>

      <section className="panel">
        <header className="panel-head"><div><h3>Logo and brand</h3><p className="muted small">Shown in the top bar on every page.</p></div>
          <span className="brand-sample" style={{ '--sample': brandDraft.primary }}>{brandDraft.logoUrl ? <img src={brandDraft.logoUrl} alt="" /> : <span>♞</span>}<b>{brandDraft.name || brand.name}</b></span>
        </header>
        <div className="inline-form">
          <label className="btn">{brandDraft.logoUrl ? 'Replace logo' : 'Upload logo'}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], url => setBrandDraft({ ...brandDraft, logoUrl: url }))} /></label>
          {brandDraft.logoUrl && <button className="btn btn-quiet btn-sm" onClick={() => setBrandDraft({ ...brandDraft, logoUrl: '' })}>Use the knight mark</button>}
          <span className="field-hint">A square PNG with a transparent background works best.</span>
        </div>
        <div className="field-row">
          <label className="field"><span className="field-label">Platform name</span><input className="input" maxLength={60} value={brandDraft.name} onChange={e => setBrandDraft({ ...brandDraft, name: e.target.value })} /></label>
          <label className="field"><span className="field-label">Accent colour</span><input className="input color-input" type="color" value={brandDraft.primary} onChange={e => setBrandDraft({ ...brandDraft, primary: e.target.value })} /></label>
          <label className="field"><span className="field-label">Default theme</span><select className="select" value={brandDraft.theme || 'light'} onChange={e => setBrandDraft({ ...brandDraft, theme: e.target.value })}><option value="light">Light</option><option value="dark">Dark</option></select></label>
        </div>
        <div className="inline-form"><span className="setup-row-spacer" /><button className="btn btn-primary" onClick={saveBrand}>Save logo and brand</button></div>
      </section>

      <section className="panel">
        <header className="panel-head"><div><h3>Home page image</h3><p className="muted small">Optional photograph behind the home page introduction.</p></div>{heroImage && <img className="hero-thumb" src={heroImage} alt="" />}</header>
        <div className="inline-form">
          <input className="input" value={heroDraft} onChange={e => setHeroDraft(e.target.value)} placeholder="Image URL, or upload" />
          <label className="btn btn-sm">Upload<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], setHeroDraft)} /></label>
          <button className="btn btn-primary" onClick={saveHero}>Save</button>
        </div>
      </section>

      <section className="panel">
        <header className="panel-head"><div><h3>People</h3><p className="muted small">Instructors can write their own books. Admins manage everything.</p></div><span className="muted small">{adminUsers.length} accounts</span></header>
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
          <tbody>
            {adminUsers.map(item => (
              <tr key={item.id}>
                <td>{item.name}</td><td className="muted">{item.email}</td>
                <td><select className="select select-sm" value={item.role} onChange={e => updateUserRole(item.id, e.target.value)}><option value="student">Student</option><option value="instructor">Instructor</option><option value="admin">Admin</option></select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
