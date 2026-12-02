import React, { useEffect, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { MAX_PLANS, planLabel, savings } from '../bots/plans.js';

const date = v => (v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const STATUS = { queued: 'Queued', analysing: 'Building', ready: 'Ready', failed: 'Failed', archived: 'Archived' };

/** The lengths and prices of one subscription tier. */
function PlanEditor({ title, hint, plans, onChange, currency, name }) {
  const setPlan = (i, patch) => onChange(plans.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const sorted = [...plans].map(p => ({ ...p, days: Number(p.days), price: Number(p.price) })).sort((a, b) => a.days - b.days);
  return (
    <div className="plan-editor">
      <div className="plan-editor-head"><b>{title}</b><span className="muted small">{hint} Up to {MAX_PLANS} lengths. The name comes from the length: 30 days is “Monthly”, 90 is “3 months”, 365 is “Yearly”. Savings are worked out from the shortest plan.</span></div>
      {plans.map((plan, i) => (
        <div key={i} className="plan-editor-row">
          <label className="field"><span className="field-label">Length (days)</span><input className="input" type="number" min="1" max="366" value={plan.days} onChange={e => setPlan(i, { days: Number(e.target.value) })} /></label>
          <label className="field"><span className="field-label">Price ({currency?.code})</span><input className="input" type="number" min="0" step="0.5" value={plan.price} onChange={e => setPlan(i, { price: e.target.value })} /></label>
          <span className="plan-editor-name"><b>{planLabel(Number(plan.days) || 1)}</b>{savings({ ...plan, price: Number(plan.price) }, sorted) > 0 && <small className="muted"> · saves {savings({ ...plan, price: Number(plan.price) }, sorted)}%</small>}</span>
          <label className="check"><input type="radio" name={`featured-${name}`} checked={Boolean(plan.featured)} onChange={() => onChange(plans.map((p, j) => ({ ...p, featured: j === i })))} /> Most popular</label>
          <button className="btn btn-sm btn-quiet" disabled={plans.length < 2} onClick={() => onChange(plans.filter((_, j) => j !== i))} aria-label="Remove plan"><X size={14} /></button>
        </div>
      ))}
      {plans.length < MAX_PLANS && <button className="btn btn-sm" onClick={() => onChange([...plans, { days: 180, price: 25, featured: false }])}><Plus size={14} /> Add a length</button>}
    </div>
  );
}

/** Studio → Chess bots: prices and payment instructions, manual payment confirmations, all bots. */
export default function BotAdmin({ notify }) {
  const [settings, setSettings] = useState(null);
  const [subs, setSubs] = useState([]);
  const [bots, setBots] = useState([]);
  const [saving, setSaving] = useState(false);
  const load = () => {
    api('/api/bot-settings').then(setSettings).catch(e => notify(e.message));
    api('/api/admin/bot-subscriptions').then(setSubs).catch(e => notify(e.message));
    api('/api/admin/bots').then(setBots).catch(e => notify(e.message));
  };
  useEffect(load, []);

  const save = async () => {
    setSaving(true);
    try { setSettings(await api('/api/admin/bot-settings', { method: 'PUT', body: settings })); notify('Bot settings saved.'); }
    catch (e) { notify(e.message); } finally { setSaving(false); }
  };
  const review = async (sub, action) => {
    if (action === 'confirm' && !window.confirm(`Confirm ${formatMoney(sub.amount, settings?.currency)} from ${sub.userName}? This starts ${sub.tier === 'premium' ? 'Premium' : 'Pro'} for ${sub.days} days.`)) return;
    try { await api(`/api/admin/bot-subscriptions/${enc(sub.id)}`, { method: 'PATCH', body: { action } }); notify(action === 'confirm' ? 'Subscription activated.' : 'Request rejected.'); load(); }
    catch (e) { notify(e.message); }
  };
  if (!settings) return null;
  const pending = subs.filter(s => s.status === 'pending');
  const set = patch => setSettings({ ...settings, ...patch });

  return (
    <div className="studio-panel bot-admin">
      <section className="panel">
        <div className="panel-head"><div><h3>Payments to confirm</h3><p className="muted small">People who said they paid for Pro or Premium. Check the payment arrived, then confirm. A renewal starts when the current period ends; Premium bought during Pro starts at once and keeps the Pro days left.</p></div></div>
        {pending.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Person</th><th>Amount</th><th>Reference</th><th>Sent</th><th /></tr></thead>
            <tbody>{pending.map(s => (
              <tr key={s.id}><td><b>{s.userName}</b><br /><small className="muted">{s.userEmail}</small></td><td><b>{s.tier === 'premium' ? 'Premium' : 'Pro'}</b> · {formatMoney(s.amount, settings.currency)} · {planLabel(s.days)}</td><td dir="auto">{s.reference || <span className="muted">—</span>}</td><td>{date(s.createdAt)}</td>
                <td><div className="row-actions"><button className="btn btn-sm btn-primary" onClick={() => review(s, 'confirm')}><Check size={14} /> Confirm</button><button className="btn btn-sm btn-quiet" onClick={() => review(s, 'reject')}><X size={14} /> Reject</button></div></td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">Nothing waiting.</p>}
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>Plans</h3><p className="muted small">Fast bots (latest 50 games) are free and unlimited, one per account. Pro adds up to 10 bots and In-depth bots (200 games). Premium adds Master bots (up to 2,000 games) and opens every paid course while it lasts.</p></div></div>
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => set({ enabled: e.target.checked })} /> People can create new bots</label>
        <PlanEditor title="Pro" hint="Bots." name="pro" plans={settings.plans || []} currency={settings.currency} onChange={next => set({ plans: next })} />
        <PlanEditor title="Premium" hint="Bots, Master bots and every course." name="premium" plans={settings.premiumPlans || []} currency={settings.currency} onChange={next => set({ premiumPlans: next })} />
        <label className="field"><span className="field-label">How to pay</span><textarea className="textarea" rows={3} dir="auto" maxLength={1000} value={settings.instructions} onChange={e => set({ instructions: e.target.value })} placeholder="e.g. Send 5 JD by CliQ to alias CHESSARENA, then tap “I have paid” with the transfer number." /><span className="field-hint">Shown only when no WhatsApp number is set in Studio → Payments. With a number, people pay on WhatsApp instead.</span></label>
        <button className="btn btn-primary" disabled={saving} onClick={save}>Save</button>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>All bots</h3><p className="muted small">{bots.length} bot{bots.length === 1 ? '' : 's'}. Bots are built on their owners’ devices.</p></div></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Bot</th><th>Owner</th><th>Source</th><th>Status</th><th>Games played</th><th>Created</th></tr></thead>
          <tbody>{bots.map(b => (
            <tr key={b.id}><td><b>{b.name}</b> <small className="muted">v{b.version}</small></td><td>{b.ownerName}</td><td>{b.platform} · <span dir="ltr">{b.username}</span></td>
              <td>{STATUS[b.status] || b.status}{['queued', 'analysing'].includes(b.status) ? ` · ${b.progress}%` : ''}{b.error && <small className="muted" style={{ display: 'block', maxWidth: '40ch' }}>{b.error}</small>}</td><td>{b.games}</td><td>{date(b.createdAt)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>Subscription history</h3></div></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Person</th><th>Status</th><th>Amount</th><th>Period</th></tr></thead>
          <tbody>{subs.filter(s => s.status !== 'pending').map(s => <tr key={s.id}><td>{s.userName}</td><td>{s.status === 'active' ? 'Confirmed' : 'Rejected'}</td><td>{formatMoney(s.amount, settings.currency)}</td><td>{s.status === 'active' ? `${date(s.startsAt)} – ${date(s.endsAt)}` : '—'}</td></tr>)}</tbody>
        </table></div>
      </section>
    </div>
  );
}
