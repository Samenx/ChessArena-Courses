import React, { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { api } from '../app/api.js';
import { Dialog } from '../ui/common.jsx';
import { formatMoney } from '../commerce/money.js';
import { whatsappLink } from '../commerce/whatsapp.js';
import { t } from '../i18n.js';
import { planLabel, savings } from './plans.js';
import { dateLabel } from './format.js';
import Agreement from '../legal/Agreement.jsx';

const language = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');

/** Link that reopens the WhatsApp chat for a bot subscription that is waiting for payment. */
export function pendingChatLink(settings, pending, user) {
  if (!settings?.whatsapp || !/^CA-/.test(pending?.reference || '')) return '';
  return whatsappLink(settings.whatsapp, { reference: pending.reference, days: pending.days, plan: planLabel(pending.days, t), total: pending.amount, name: user?.name, email: user?.email }, settings.currency, language());
}

/** One plan as a radio card: name, price, length and what it saves. */
export function PlanOption({ plan, plans, currency, checked, onChange }) {
  const save = savings(plan, plans);
  return (
    <label className={`plan-option ${checked ? 'is-on' : ''}`}>
      <input type="radio" name="bot-plan" checked={checked} onChange={onChange} />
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
export default function SubscribeDialog({ settings, initialPlan, onClose, onSent, notify }) {
  const plans = settings.plans?.length ? settings.plans : [{ id: '', days: settings.days, price: settings.price }];
  const [planId, setPlanId] = useState(initialPlan || plans.find(p => p.featured)?.id || plans[0].id);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const viaWhatsapp = Boolean(settings.whatsapp);
  const send = async () => {
    setBusy(true);
    // open the tab before the request so the browser does not block it as a pop-up
    const win = viaWhatsapp ? window.open('', '_blank') : null;
    try {
      const data = await api('/api/bot-subscription', { method: 'POST', body: { planId: planId || undefined, ...(viaWhatsapp ? { whatsapp: true, language: language() } : { reference }) } });
      if (win && data.whatsappUrl) { win.opener = null; win.location.href = data.whatsappUrl; } else win?.close();
      onSent(data);
    } catch (error) { win?.close(); notify(error.message); } finally { setBusy(false); }
  };
  return (
    <Dialog title={t('Bot subscription')} onClose={onClose} footer={<>
      <button className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button>
      <button className="btn btn-primary" disabled={busy} onClick={send}>{viaWhatsapp ? <><MessageCircle size={16} /> {t('Pay on WhatsApp')}</> : t('I have paid, send for confirmation')}</button>
    </>}>
      <div className="bot-sub">
        <p>{t('Unlimited games with your bot and with bots people share with you, plus bot updates.')}</p>
        <div className="plan-options" role="radiogroup" aria-label={t('Plan')}>
          {plans.map(plan => <PlanOption key={plan.id || plan.days} plan={plan} plans={plans} currency={settings.currency} checked={plan.id === planId} onChange={() => setPlanId(plan.id)} />)}
        </div>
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
  if (subscription) return <button className={`btn btn-sm sub-btn is-active ${className}`} onClick={onSubscribe}>{t('Subscribed until {date}', { date: dateLabel(subscription.endsAt) })}</button>;
  return <button className={`btn btn-sm btn-primary sub-btn ${className}`} onClick={onSubscribe}>{t('Subscribe')}</button>;
}
