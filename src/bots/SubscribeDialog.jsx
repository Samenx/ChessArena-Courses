import React, { useState } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { api } from '../app/api.js';
import { Dialog } from '../ui/common.jsx';
import { formatMoney } from '../commerce/money.js';
import { whatsappLink } from '../commerce/whatsapp.js';
import { t } from '../i18n.js';
import { planLabel, savings, SUB_TIER_NAMES } from './plans.js';
import { dateLabel } from './format.js';
import Agreement from '../legal/Agreement.jsx';

const language = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');

/** Link that reopens the WhatsApp chat for a bot subscription that is waiting for payment. */
export function pendingChatLink(settings, pending, user) {
  if (!settings?.whatsapp || !/^CA-/.test(pending?.reference || '')) return '';
  return whatsappLink(settings.whatsapp, { reference: pending.reference, days: pending.days, plan: planLabel(pending.days, t), total: pending.amount, name: user?.name, email: user?.email }, settings.currency, language());
}

/** One plan as a radio card: name, price, length and what it saves. */
export function PlanOption({ plan, plans, currency, checked, onChange, name = 'bot-plan' }) {
  const save = savings(plan, plans);
  return (
    <label className={`plan-option ${checked ? 'is-on' : ''}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span className="plan-option-name">{planLabel(plan.days, t)}{plan.featured && <em className="plan-tag">{t('Most popular')}</em>}</span>
      <span className="plan-option-price"><b>{formatMoney(plan.price, currency)}</b> <small className="muted">{t('for {days} days', { days: plan.days })}</small></span>
      {save > 0 && <span className="plan-save">{t('Save {n}%', { n: save })}</span>}
    </label>
  );
}

/**
 * Choose a bot plan and pay. With a store WhatsApp number, the chat opens with the order ready to
 * send (CliQ is arranged there); without one, the older "I have paid" form with a reference.
 */
/** What Pro and Premium include, with the numbers from Site settings → Pricing. Each item: [text, params]. */
export const tierPerks = (L = { deepGames: 200, masterGames: 2000, maxBots: 10 }) => ({
  pro: [['Up to {n} bots', { n: L.maxBots }], ['In-depth bots: built from {n} games', { n: L.deepGames }], ['Unlimited games with every bot you can open']],
  premium: [['Everything in Pro'], ['Master bots: up to {n} games analysed', { n: Number(L.masterGames).toLocaleString('en-US') }], ['Every chess course included']],
});

const plansFor = (settings, tier) => {
  const list = tier === 'premium' ? settings.premiumPlans : settings.plans;
  return list?.length ? list : [{ id: '', days: settings.days, price: settings.price }];
};

export default function SubscribeDialog({ settings, initialPlan, initialTier = 'pro', onClose, onSent, notify }) {
  const [tier, setTier] = useState(initialTier === 'premium' ? 'premium' : 'pro');
  const plans = plansFor(settings, tier);
  const [planId, setPlanId] = useState(initialPlan || plans.find(p => p.featured)?.id || plans[0].id);
  const pickTier = next => { setTier(next); const list = plansFor(settings, next); if (!list.some(p => p.id === planId)) setPlanId(list.find(p => p.featured)?.id || list[0].id); };
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const viaWhatsapp = Boolean(settings.whatsapp);
  const send = async () => {
    setBusy(true);
    // open the tab before the request so the browser does not block it as a pop-up
    const win = viaWhatsapp ? window.open('', '_blank') : null;
    try {
      const data = await api('/api/bot-subscription', { method: 'POST', body: { tier, planId: planId || undefined, ...(viaWhatsapp ? { whatsapp: true, language: language() } : { reference }) } });
      if (win && data.whatsappUrl) { win.opener = null; win.location.href = data.whatsappUrl; } else win?.close();
      onSent(data);
    } catch (error) { win?.close(); notify(error.message); } finally { setBusy(false); }
  };
  return (
    <Dialog title={t('Subscribe')} onClose={onClose} footer={<>
      <button className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button>
      <button className="btn btn-primary" disabled={busy} onClick={send}>{viaWhatsapp ? <><MessageCircle size={16} /> {t('Pay on WhatsApp')}</> : t('I have paid, send for confirmation')}</button>
    </>}>
      <div className="bot-sub">
        <div className="sub-tiers" role="radiogroup" aria-label={t('Plan')}>
          {['pro', 'premium'].map(key => (
            <label key={key} className={`sub-tier ${tier === key ? 'is-on' : ''}`}>
              <input type="radio" name="sub-tier" checked={tier === key} onChange={() => pickTier(key)} />
              <b>{t(SUB_TIER_NAMES[key])}</b>
              <ul>{tierPerks(settings.limits)[key].map(([p, params]) => <li key={p}><Check size={13} aria-hidden="true" /> {t(p, params)}</li>)}</ul>
            </label>
          ))}
        </div>
        <div className="plan-options" role="radiogroup" aria-label={t('Length')}>
          {plans.map(plan => <PlanOption key={plan.id || plan.days} plan={plan} plans={plans} currency={settings.currency} checked={plan.id === planId} onChange={() => setPlanId(plan.id)} />)}
        </div>
        {tier === 'premium' && <p className="muted small">{t('Upgrading from Pro? The Pro days you have left are added to Premium.')}</p>}
        {viaWhatsapp ? (
          <p className="muted small">{t('WhatsApp opens with your order ready to send. We reply with the CliQ alias, you transfer from your bank app and send us the confirmation. We unlock the bots as soon as it is confirmed.')} {t('Nothing renews automatically.')}</p>
        ) : (
          <>
            <div className="callout"><div><b>{t('How to pay')}</b><p className="bot-sub-how" dir="auto">{settings.instructions || t('Contact us through Help and support to pay. We confirm your payment by hand, usually within a day.')}</p></div></div>
            <label className="field"><span className="field-label">{t('Payment reference')} <i>{t('optional')}</i></span><input className="input" dir="auto" maxLength={200} value={reference} onChange={e => setReference(e.target.value)} placeholder={t('e.g. the transfer number or your phone number')} /></label>
          </>
        )}
        <Agreement refunds />
      </div>
    </Dialog>
  );
}

/**
 * The permanent subscription button of the bot pages. Its label follows the state: subscribe,
 * subscribed until a date (opens the plans to extend), or waiting for payment (reopens the chat).
 */
export function SubscribeButton({ me, user, onSubscribe, className = '' }) {
  if (!me || user?.role === 'admin') return null;
  const { subscription, pending, settings } = me;
  if (pending) {
    const chat = pendingChatLink(settings, pending, user);
    const label = /^CA-/.test(pending.reference || '') ? t('Waiting for payment · {ref}', { ref: pending.reference }) : t('Payment waiting for confirmation');
    return chat
      ? <a className={`btn btn-sm sub-btn is-pending ${className}`} href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> {label}</a>
      : <span className={`btn btn-sm sub-btn is-pending ${className}`} aria-disabled="true">{label}</span>;
  }
  if (subscription) return <button className={`btn btn-sm sub-btn is-active ${className}`} onClick={onSubscribe}>{t('{tier} until {date}', { tier: t(SUB_TIER_NAMES[subscription.tier] || 'Pro'), date: dateLabel(subscription.endsAt) })}</button>;
  return <button className={`btn btn-sm btn-primary sub-btn ${className}`} onClick={onSubscribe}>{t('Subscribe')}</button>;
}
