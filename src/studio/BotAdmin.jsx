import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { planLabel } from '../bots/plans.js';
import BotGames from '../bots/GameReview.jsx';

const date = v => (v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const STATUS = { queued: 'Queued', analysing: 'Building', ready: 'Ready', failed: 'Failed', archived: 'Archived' };

/** Studio → Chess bots: prices and payment instructions, manual payment confirmations, all bots. */
export default function BotAdmin({ notify }) {
  const [settings, setSettings] = useState(null);
  const [subs, setSubs] = useState([]);
  const [bots, setBots] = useState([]);
  const [viewing, setViewing] = useState(null); // a bot whose games the admin is looking at
  const load = () => {
    api('/api/bot-settings').then(setSettings).catch(e => notify(e.message));
    api('/api/admin/bot-subscriptions').then(setSubs).catch(e => notify(e.message));
    api('/api/admin/bots').then(setBots).catch(e => notify(e.message));
  };
  useEffect(load, []);

  const review = async (sub, action) => {
    if (action === 'confirm' && !window.confirm(`Confirm ${formatMoney(sub.amount, settings?.currency)} from ${sub.userName}? This starts ${sub.tier === 'premium' ? 'Premium' : 'Pro'} for ${sub.days} days.`)) return;
    try { await api(`/api/admin/bot-subscriptions/${enc(sub.id)}`, { method: 'PATCH', body: { action } }); notify(action === 'confirm' ? 'Subscription activated.' : 'Request rejected.'); load(); }
    catch (e) { notify(e.message); }
  };
  if (!settings) return null;
  const pending = subs.filter(s => s.status === 'pending');

  return (
    <div className="studio-panel bot-admin">
      <section className="panel">
        <div className="panel-head"><div><h3>Payments to confirm</h3><p className="muted small">People who said they paid for Pro or Premium. Check the payment arrived, then confirm. A renewal starts when the current period ends; Premium bought during Pro starts at once and keeps the Pro days left.</p></div></div>
        {pending.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Person</th><th>Amount</th><th>Reference</th><th>Sent</th><th /></tr></thead>
            <tbody>{pending.map(s => (
              <tr key={s.id}><td><b>{s.userName}</b><br /><small className="muted">{s.userEmail}</small></td><td><b>{s.tier === 'premium' ? 'Premium' : 'Pro'}</b> · {formatMoney(s.amount, settings.currency)} · {planLabel(s.days)}{s.promoCode && <><br /><small className="muted">Code <code>{s.promoCode}</code>: {formatMoney(s.discount, settings.currency)} off {formatMoney(s.listPrice, settings.currency)}</small></>}</td><td dir="auto">{s.reference || <span className="muted">—</span>}</td><td>{date(s.createdAt)}</td>
                <td><div className="row-actions"><button className="btn btn-sm btn-primary" onClick={() => review(s, 'confirm')}><Check size={14} /> Confirm</button><button className="btn btn-sm btn-quiet" onClick={() => review(s, 'reject')}><X size={14} /> Reject</button></div></td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="muted">Nothing waiting.</p>}
      </section>

      <p className="callout">Prices, plan lengths and what each plan includes are in <b>Site settings → Pricing</b>.</p>

      {viewing && (
        <section className="panel bot-admin-games">
          <div className="panel-head">
            <div><h3>Games against {viewing.name}</h3><p className="muted small">Every game played against this bot, with who played it. Open one to replay and review it.</p></div>
            <button className="btn btn-sm" onClick={() => setViewing(null)}><ArrowLeft size={14} className="flip-rtl" /> All bots</button>
          </div>
          <BotGames source={`/api/admin/bots/${enc(viewing.id)}/games`} user={null} notify={notify} title={`${viewing.games} game${viewing.games === 1 ? '' : 's'}`} label={`Games against ${viewing.name}`} />
        </section>
      )}

      <section className="panel" hidden={Boolean(viewing)}>
        <div className="panel-head"><div><h3>All bots</h3><p className="muted small">{bots.length} bot{bots.length === 1 ? '' : 's'}. Bots are built on their owners’ devices.</p></div></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Bot</th><th>Owner</th><th>Source</th><th>Status</th><th>Games played</th><th>Created</th></tr></thead>
          <tbody>{bots.map(b => (
            <tr key={b.id}><td><b>{b.name}</b> <small className="muted">v{b.version}</small></td><td>{b.ownerName}</td><td>{b.platform} · <span dir="ltr">{b.username}</span></td>
              <td>{STATUS[b.status] || b.status}{['queued', 'analysing'].includes(b.status) ? ` · ${b.progress}%` : ''}{b.error && <small className="muted" style={{ display: 'block', maxWidth: '40ch' }}>{b.error}</small>}</td><td>{b.games ? <button className="link" onClick={() => setViewing(b)}>{b.games} game{b.games === 1 ? '' : 's'} — view</button> : 0}</td><td>{date(b.createdAt)}</td></tr>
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
