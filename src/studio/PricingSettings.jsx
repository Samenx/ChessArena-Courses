import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Crown, Sparkles, Star, Zap } from 'lucide-react';
import { api } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { LIMIT_RANGES, planLabel, savings } from '../bots/plans.js';

/** The lengths offered for Pro and Premium. Typing a price turns one on; clearing it turns it off. */
const LENGTHS = [30, 90, 180, 365];

/** Saved plans → the card's rows: { [days]: { price: '5', featured } } plus lengths that are not one of the four. */
function toRows(plans = []) {
  const rows = Object.fromEntries(LENGTHS.map(days => [days, { price: '', featured: false }]));
  const extra = [];
  for (const p of plans) {
    if (LENGTHS.includes(p.days)) rows[p.days] = { price: String(p.price), featured: Boolean(p.featured) };
    else extra.push(p);
  }
  return { rows, extra };
}

/** The card's rows → plans as the server stores them. */
function toPlans({ rows, extra }) {
  return [
    ...LENGTHS.filter(days => rows[days].price !== '').map(days => ({ days, price: Number(rows[days].price), featured: rows[days].featured })),
    ...extra,
  ];
}

const fromSettings = s => ({
  pro: toRows(s.plans),
  premium: toRows(s.premiumPlans),
  limits: { ...s.limits },
  enabled: s.enabled,
  instructions: s.instructions || '',
});

/** A small number box inside a sentence ("Bots learn from [50] games"), checked against its range. */
function InlineNumber({ value, onChange, range, label }) {
  const n = Number(value);
  const bad = value === '' || !Number.isInteger(n) || n < range[0] || n > range[1];
  return (
    <span className="inline-number">
      <input className={`input input-sm ${bad ? 'is-bad' : ''}`} type="number" inputMode="numeric" min={range[0]} max={range[1]} value={value} aria-label={label} aria-invalid={bad}
        onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
      {bad && <small className="field-error">{range[0]}–{range[1]}</small>}
    </span>
  );
}

/** One paid plan's prices: a row per length, with its saving and the "most popular" star. */
function PriceRows({ plan, onChange, currency }) {
  const plans = toPlans(plan);
  const set = (days, patch) => onChange({ ...plan, rows: { ...plan.rows, [days]: { ...plan.rows[days], ...patch } } });
  const star = days => onChange({ ...plan, rows: Object.fromEntries(LENGTHS.map(d => [d, { ...plan.rows[d], featured: d === days ? !plan.rows[d].featured : false }])) });
  return (
    <ul className="price-rows">
      {LENGTHS.map(days => {
        const row = plan.rows[days];
        const on = row.price !== '';
        const save = on ? savings({ days, price: Number(row.price) }, plans.filter(p => LENGTHS.includes(p.days)).sort((a, b) => a.days - b.days)) : 0;
        return (
          <li key={days} className={on ? 'is-on' : 'is-off'}>
            <span className="price-rows-name">{planLabel(days)}{save > 0 && <small className="price-rows-save">saves {save}%</small>}</span>
            <span className="price-rows-input">
              <input className="input input-sm" type="number" inputMode="decimal" min="0" step="0.5" placeholder="off" value={row.price}
                aria-label={`${planLabel(days)} price`} onChange={e => set(days, { price: e.target.value, ...(e.target.value === '' ? { featured: false } : {}) })} />
              <small>{currency?.symbol || currency?.code}</small>
            </span>
            <button type="button" className={`price-rows-star ${row.featured ? 'is-on' : ''}`} disabled={!on} onClick={() => star(days)}
              aria-pressed={row.featured} title={row.featured ? 'Most popular' : 'Mark as most popular'} aria-label={`${planLabel(days)}: most popular`}>
              <Star size={15} fill={row.featured ? 'currentColor' : 'none'} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Site settings → Pricing, edited the way customers see it: Free, Pro and Premium as cards. Type a
 * price to offer a length, clear it to stop offering it, star the most popular one, and set what each
 * plan includes in plain sentences. Saved in the same shape as before (bot settings).
 */
export default function PricingSettings({ notify }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  useEffect(() => { api('/api/bot-settings').then(s => { setSaved(s); setDraft(fromSettings(s)); }).catch(e => setError(e.message)); }, []);
  const changed = useMemo(() => saved && draft && JSON.stringify(draft) !== JSON.stringify(fromSettings(saved)), [draft, saved]);
  if (!draft) return error ? <p className="field-error">{error}</p> : null;

  const currency = saved.currency;
  const set = patch => setDraft({ ...draft, ...patch });
  const limit = (key, value) => set({ limits: { ...draft.limits, [key]: value } });
  const L = draft.limits;
  const save = async () => {
    setError('');
    if (!toPlans(draft.pro).length) { setError('Pro needs at least one price.'); return; }
    if (!toPlans(draft.premium).length) { setError('Premium needs at least one price.'); return; }
    setBusy(true);
    try {
      const next = await api('/api/admin/bot-settings', { method: 'PUT', body: { enabled: draft.enabled, instructions: draft.instructions, plans: toPlans(draft.pro), premiumPlans: toPlans(draft.premium), limits: draft.limits } });
      setSaved(next); setDraft(fromSettings(next)); notify?.('Pricing saved.');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const extras = [['pro', 'Pro'], ['premium', 'Premium']].flatMap(([key, name]) => draft[key].extra.map(p => ({ key, name, plan: p })));

  return (
    <section className="panel pricing-settings">
      <header className="panel-head">
        <div><h3>Pricing</h3><p className="muted small">Type a price to offer a length, clear it to stop offering it, and tap ★ for the one to recommend.</p></div>
        <a className="btn btn-sm" href="/pricing" target="_blank" rel="noopener">View the Pricing page</a>
      </header>

      <div className="pricing-cards">
        <article className="price-edit is-free">
          <h4><Zap size={17} aria-hidden="true" /> Free</h4>
          <p className="price-edit-free">{formatMoney(0, currency)}</p>
          <p className="price-edit-line">Bots learn from <InlineNumber value={L.fastGames} range={LIMIT_RANGES.fastGames} label="Games a free bot learns from" onChange={v => limit('fastGames', v)} /> games</p>
          <p className="price-edit-line muted">1 bot · unlimited games</p>
        </article>

        <article className="price-edit is-pro">
          <h4><Sparkles size={17} aria-hidden="true" /> Pro</h4>
          <PriceRows plan={draft.pro} currency={currency} onChange={pro => set({ pro })} />
          <p className="price-edit-line">Bots learn from <InlineNumber value={L.deepGames} range={LIMIT_RANGES.deepGames} label="Games an In-depth bot learns from" onChange={v => limit('deepGames', v)} /> games</p>
          <p className="price-edit-line">Up to <InlineNumber value={L.maxBots} range={LIMIT_RANGES.maxBots} label="Bots per subscriber" onChange={v => limit('maxBots', v)} /> bots</p>
        </article>

        <article className="price-edit is-premium">
          <h4><Crown size={17} aria-hidden="true" /> Premium</h4>
          <PriceRows plan={draft.premium} currency={currency} onChange={premium => set({ premium })} />
          <p className="price-edit-line">Bots learn from up to <InlineNumber value={L.masterGames} range={LIMIT_RANGES.masterGames} label="Games a Master bot learns from" onChange={v => limit('masterGames', v)} /> games</p>
          <p className="price-edit-line muted">Everything in Pro + every course</p>
        </article>
      </div>

      <div className="pricing-more">
        <button type="button" className="pricing-more-toggle" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown size={15} aria-hidden="true" /> More options</button>
        {more && (
          <div className="pricing-more-body">
            <label className="check"><input type="checkbox" checked={draft.enabled} onChange={e => set({ enabled: e.target.checked })} /> People can create new bots</label>
            <label className="field"><span className="field-label">How to pay</span><textarea className="textarea" rows={3} dir="auto" maxLength={1000} value={draft.instructions} onChange={e => set({ instructions: e.target.value })} placeholder="e.g. Send the total by CliQ to alias CHESSARENA, then tap “I have paid” with the transfer number." /><span className="field-hint">Only shown when no WhatsApp number is set in Studio → Payments.</span></label>
            {extras.length > 0 && (
              <div className="field"><span className="field-label">Other lengths</span>
                {extras.map(({ key, name, plan }) => (
                  <div key={`${key}-${plan.days}`} className="inline-form"><span>{name} · {plan.days} days · {formatMoney(plan.price, currency)}</span>
                    <button className="btn btn-sm btn-quiet" onClick={() => set({ [key]: { ...draft[key], extra: draft[key].extra.filter(p => p !== plan) } })}>Remove</button></div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {error && <p className="field-error" role="alert">{error}</p>}
      {changed && (
        <div className="pricing-savebar" role="region" aria-label="Unsaved changes">
          <span>Unsaved changes</span>
          <button className="btn btn-quiet" disabled={busy} onClick={() => { setDraft(fromSettings(saved)); setError(''); }}>Discard</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save pricing'}</button>
        </div>
      )}
    </section>
  );
}
