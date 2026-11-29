import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';

const date = v => (v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const STATUS = { queued: 'Queued', analysing: 'Building', ready: 'Ready', failed: 'Failed', archived: 'Archived' };

/** Studio → Chess bots: price and payment instructions, manual payment confirmations, all bots. */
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
    if (action === 'confirm' && !window.confirm(`Confirm ${formatMoney(sub.amount, settings?.currency)} from ${sub.userName}? This unlocks bots for ${sub.days} days.`)) return;
    try { await api(`/api/admin/bot-subscriptions/${enc(sub.id)}`, { method: 'PATCH', body: { action } }); notify(action === 'confirm' ? 'Subscription activated.' : 'Request rejected.'); load(); }
    catch (e) { notify(e.message); }
  };
  if (!settings) return null;
  const pending = subs.filter(s => s.status === 'pending');
  const set = patch => setSettings({ ...settings, ...patch });

  return (
    <div className="studio-panel bot-admin">
      <section className="panel">
        <div className="panel-head"><div><h3>Payments to confirm</h3><p className="muted small">People who said they paid for a bot subscription. Check the payment arrived, then confirm. A renewal starts when the current period ends.</p></div></div>
        {pending.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Person</th><th>Amount</th><th>Reference</th><th>Sent</th><th /></tr></thead>
            <tbody>{pending.map(s => (
              <tr key={s.id}><td><b>{s.userName}</b><br /><small className="muted">{s.userEmail}</small></td><td>{formatMoney(s.amount, settings.currency)} · {s.days} days</td><td dir="auto">{s.reference || <span className="muted">—</span>}</td><td>{date(s.createdAt)}</td>
                <td><div className="row-actions"><button className="btn btn-sm btn-primary" onClick={() => review(s, 'confirm')}><Check size={14} /> Confirm</button><button className="btn btn-sm btn-quiet" onClick={() => review(s, 'reject')}><X size={14} /> Reject</button></div></td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">Nothing waiting.</p>}
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>Subscription</h3><p className="muted small">Everyone gets one free game with their own bot and one with each bot shared with them. After that, playing and updating need a subscription.</p></div></div>
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => set({ enabled: e.target.checked })} /> People can create new bots</label>
        <div className="field-row">
          <label className="field"><span className="field-label">Price ({settings.currency?.code})</span><input className="input" type="number" min="0" step="0.5" value={settings.price} onChange={e => set({ price: e.target.value })} /></label>
          <label className="field"><span className="field-label">Length (days)</span><input className="input" type="number" min="1" max="366" value={settings.days} onChange={e => set({ days: Number(e.target.value) })} /></label>
        </div>
        <label className="field"><span className="field-label">How to pay</span><textarea className="textarea" rows={3} dir="auto" maxLength={1000} value={settings.instructions} onChange={e => set({ instructions: e.target.value })} placeholder="e.g. Send 5 JD by CliQ to alias CHESSARENA, then tap “I have paid” with the transfer number." /><span className="field-hint">Shown to learners when they subscribe.</span></label>
        <button className="btn btn-primary" disabled={saving} onClick={save}>Save</button>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>All bots</h3><p className="muted small">{bots.length} bot{bots.length === 1 ? '' : 's'}. Building runs in the bot worker (<code>npm run bots:worker</code>).</p></div></div>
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
