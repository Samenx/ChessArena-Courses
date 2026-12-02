import React, { useEffect, useMemo, useState } from 'react';
import { Crown, Plus, Sparkles, Star, X, Zap } from 'lucide-react';
import { api } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { LIMIT_RANGES, MAX_PLANS, planLabel, savings } from '../bots/plans.js';

/** The lengths and prices of one paid plan, with a live preview of each length's name and saving. */
export function PlanEditor({ title, icon, hint, plans, onChange, currency, name }) {
  const setPlan = (i, patch) => onChange(plans.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const sorted = [...plans].map(p => ({ ...p, days: Number(p.days), price: Number(p.price) })).sort((a, b) => a.days - b.days);
  return (
    <div className="plan-editor">
      <div className="plan-editor-head"><b>{icon} {title}</b><span className="muted small">{hint}</span></div>
      {plans.map((plan, i) => {
        const save = savings({ ...plan, days: Number(plan.days), price: Number(plan.price) }, sorted);
        return (
          <div key={i} className="plan-editor-row">
            <label className="field"><span className="field-label">Length (days)</span><input className="input" type="number" min="1" max="366" value={plan.days} onChange={e => setPlan(i, { days: Number(e.target.value) })} /></label>
            <label className="field"><span className="field-label">Price ({currency?.code})</span><input className="input" type="number" min="0" step="0.5" value={plan.price} onChange={e => setPlan(i, { price: e.target.value })} /></label>
            <span className="plan-editor-name"><b>{planLabel(Number(plan.days) || 1)}</b>{save > 0 && <small className="muted"> · saves {save}%</small>}</span>
            <label className="check"><input type="radio" name={`featured-${name}`} checked={Boolean(plan.featured)} onChange={() => onChange(plans.map((p, j) => ({ ...p, featured: j === i })))} /> Most popular</label>
            <button className="btn btn-sm btn-quiet" disabled={plans.length < 2} onClick={() => onChange(plans.filter((_, j) => j !== i))} aria-label={`Remove the ${planLabel(Number(plan.days) || 1)} length`}><X size={14} /></button>
          </div>
        );
      })}
      {plans.length < MAX_PLANS && <button className="btn btn-sm" onClick={() => onChange([...plans, { days: 180, price: Number(plans.at(-1)?.price || 10) * 5, featured: false }])}><Plus size={14} /> Add a length</button>}
    </div>
  );
}

function NumberField({ label, hint, value, onChange, range }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input className="input" type="number" min={range[0]} max={range[1]} step="1" value={value} onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
      <span className="field-hint">{hint} ({range[0]}–{range[1]})</span>
    </label>
  );
}

/**
 * Site settings → Pricing: every paid plan in one place. Pro and Premium lengths and prices, and what each
 * plan includes (games per kind of bot, bots per subscriber). The Pricing page, the bot pages and the
 * subscribe dialog read these, so a change shows everywhere at once.
 */
export default function PricingSettings({ notify }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api('/api/bot-settings').then(s => { setSaved(s); setDraft(s); }).catch(e => setError(e.message)); }, []);
  const changed = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  if (!draft) return error ? <p className="field-error">{error}</p> : null;
  const set = patch => setDraft({ ...draft, ...patch });
  const setLimit = (key, value) => set({ limits: { ...draft.limits, [key]: value } });
  const money = price => formatMoney(price, draft.currency);
  const from = list => (list?.length ? money(Math.min(...list.map(p => Number(p.price) || 0))) : '—');
  const save = async () => {
    setBusy(true); setError('');
    try {
      const next = await api('/api/admin/bot-settings', { method: 'PUT', body: { enabled: draft.enabled, plans: draft.plans, premiumPlans: draft.premiumPlans, instructions: draft.instructions, limits: draft.limits } });
      setSaved(next); setDraft(next); notify?.('Pricing saved. The Pricing page shows it now.');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const L = draft.limits || {};
  return (
    <section className="panel pricing-settings">
      <header className="panel-head">
        <div><h3>Pricing</h3><p className="muted small">The plans on the Pricing page. Prices are in {draft.currency?.code || 'your currency'} (change it under Currency). Nothing renews automatically: people pay for one period at a time.</p></div>
        <a className="btn btn-sm" href="/pricing" target="_blank" rel="noopener">Open the Pricing page</a>
      </header>

      <div className="pricing-overview" aria-label="Summary">
        <div><Zap size={16} aria-hidden="true" /><b>Free</b><span>{money(0)}</span><small>1 bot · Fast bots from {L.fastGames} games</small></div>
        <div><Sparkles size={16} aria-hidden="true" /><b>Pro</b><span>from {from(draft.plans)}</span><small>Up to {L.maxBots} bots · In-depth from {L.deepGames} games</small></div>
        <div><Crown size={16} aria-hidden="true" /><b>Premium</b><span>from {from(draft.premiumPlans)}</span><small>Everything in Pro · Master up to {L.masterGames} games · every course</small></div>
      </div>

      <PlanEditor title="Pro" icon={<Sparkles size={15} aria-hidden="true" />} name="pro" plans={draft.plans || []} currency={draft.currency} onChange={next => set({ plans: next })}
        hint={`Up to ${MAX_PLANS} lengths. 30 days shows as “Monthly”, 90 as “3 months”, 365 as “Yearly”; savings are worked out from the shortest length.`} />
      <PlanEditor title="Premium" icon={<Crown size={15} aria-hidden="true" />} name="premium" plans={draft.premiumPlans || []} currency={draft.currency} onChange={next => set({ premiumPlans: next })}
        hint="Includes everything in Pro, Master bots and every paid course while it lasts. Someone upgrading from Pro keeps the Pro days they have left." />

      <div className="plan-editor">
        <div className="plan-editor-head"><b><Star size={15} aria-hidden="true" /> What each plan includes</b><span className="muted small">Fewer games build faster; more games copy the player more closely. A change applies to bots built from now on.</span></div>
        <div className="field-row">
          <NumberField label="Fast bots (Free): games" hint="The latest games a free bot learns from" range={LIMIT_RANGES.fastGames} value={L.fastGames} onChange={v => setLimit('fastGames', v)} />
          <NumberField label="In-depth bots (Pro): games" hint="Games an In-depth bot learns from" range={LIMIT_RANGES.deepGames} value={L.deepGames} onChange={v => setLimit('deepGames', v)} />
          <NumberField label="Master bots (Premium): games" hint="Games a Master bot learns from, at most" range={LIMIT_RANGES.masterGames} value={L.masterGames} onChange={v => setLimit('masterGames', v)} />
          <NumberField label="Bots per subscriber" hint="Pro and Premium; free accounts keep 1" range={LIMIT_RANGES.maxBots} value={L.maxBots} onChange={v => setLimit('maxBots', v)} />
        </div>
      </div>

      <label className="check"><input type="checkbox" checked={draft.enabled} onChange={e => set({ enabled: e.target.checked })} /> People can create new bots</label>
      <label className="field"><span className="field-label">How to pay</span><textarea className="textarea" rows={3} dir="auto" maxLength={1000} value={draft.instructions || ''} onChange={e => set({ instructions: e.target.value })} placeholder="e.g. Send the total by CliQ to alias CHESSARENA, then tap “I have paid” with the transfer number." /><span className="field-hint">Shown only when no WhatsApp number is set in Studio → Payments. With a number, people pay on WhatsApp instead.</span></label>

      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="inline-form">
        {changed && <span className="muted small">Unsaved changes</span>}
        <span className="setup-row-spacer" />
        <button className="btn btn-quiet" disabled={!changed || busy} onClick={() => { setDraft(saved); setError(''); }}>Discard</button>
        <button className="btn btn-primary" disabled={!changed || busy} onClick={save}>{busy ? 'Saving…' : 'Save pricing'}</button>
      </div>
      {!draft.premiumPlans?.length || !draft.plans?.length ? null : <p className="muted small">Course prices are set on each course, in Studio.</p>}
    </section>
  );
}
