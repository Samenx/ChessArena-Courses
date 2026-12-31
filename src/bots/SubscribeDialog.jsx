import React, { useEffect, useState } from 'react';
import { Check, CreditCard, MessageCircle, Tag, X } from 'lucide-react';
import { api, PLAN_CHANGED } from '../app/api.js';
import { Dialog } from '../ui/common.jsx';
import { formatMoney } from '../commerce/money.js';
import { whatsappLink } from '../commerce/whatsapp.js';
import { inJordan } from '../commerce/region.js';
import { applyPromo, subscriptionPromoProblem } from '../commerce/promo.js';
import { t } from '../i18n.js';
import { planLabel, savings, SUB_TIER_NAMES } from './plans.js';
import { dateLabel } from './format.js';
import Agreement from '../legal/Agreement.jsx';
import { payByCard, useCards } from '../commerce/cardPayments.js';
import { cardCurrencySupported, cardPriceText, cardQuote, MIN_CARD_CENTS } from '../commerce/cardPrice.js';
import { buyWithPlay, passPlayOffer, playPriceLabel, startPlayBilling, usePlay } from '../commerce/playBilling.js';

const language = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');

/** Link that reopens the WhatsApp chat for a bot subscription that is waiting for payment. */
export function pendingChatLink(settings, pending, user) {
  if (!settings?.whatsapp || !/^CA-/.test(pending?.reference || '')) return '';
  return whatsappLink(settings.whatsapp, { reference: pending.reference, days: pending.days, plan: planLabel(pending.days, t), total: pending.amount, discount: pending.discount, name: user?.name, email: user?.email }, settings.currency, language());
}

/** One plan as a radio card: name, price, length and what it saves. */
export function PlanOption({ plan, plans, currency, checked, onChange, name = 'bot-plan', promo = null, playPrice = null }) {
  // in the Android app the price is Google Play's, in the buyer's currency
  const save = playPrice ? 0 : savings(plan, plans);
  const price = promo ? applyPromo(plan.price, promo) : null;
  return (
    <label className={`plan-option ${checked ? 'is-on' : ''}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span className="plan-option-name">{planLabel(plan.days, t)}{plan.featured && <em className="plan-tag">{t('Most popular')}</em>}</span>
      <span className="plan-option-price">{playPrice ? <b>{playPriceLabel(playPrice, language())}</b> : price?.discount > 0
        ? <><s className="muted">{formatMoney(plan.price, currency)}</s> <b>{price.total === 0 ? t('Free') : formatMoney(price.total, currency)}</b></>
        : <b>{formatMoney(plan.price, currency)}</b>} <small className="muted">{t('for {days} days', { days: plan.days })}</small></span>
      {save > 0 && <span className="plan-save">{t('Save {n}%', { n: save })}</span>}
    </label>
  );
}

/** What Pro and Premium include, with the numbers from Site settings → Pricing. Each item: [text, params]. */
export const tierPerks = (L = { deepGames: 200, masterGames: 2000, proBots: 3, maxBots: 10 }) => ({
  pro: [['Up to {n} bots', { n: L.proBots ?? 3 }], ['In-depth bots: built from {n} games', { n: L.deepGames }], ['Unlimited games with every bot you can open']],
  premium: [['Everything in Pro'], ['Up to {n} bots', { n: L.maxBots }], ['Master bots: up to {n} games analysed', { n: Number(L.masterGames).toLocaleString('en-US') }], ['Every Chess Arena course included']],
});

const plansFor = (settings, tier, play = null) => {
  const list = tier === 'premium' ? settings.premiumPlans : settings.plans;
  const all = list?.length ? list : [{ id: '', days: settings.days, price: settings.price }];
  if (!play?.inApp) return all;
  // the Android app sells only the lengths that exist as Google Play products
  const sold = all.filter(plan => plan.id && passPlayOffer(tier, plan.id, play));
  return sold.length ? sold : all;
};

export default function SubscribeDialog({ settings, initialPlan, initialTier = 'pro', onClose, onSent: sent, notify }) {
  // a plan that starts now changes what the whole site unlocks (Premium includes every course the store sells)
  const onSent = data => { if (data?.activated) window.dispatchEvent(new Event(PLAN_CHANGED)); sent(data); };
  const play = usePlay();
  const inApp = play.inApp;
  useEffect(() => { startPlayBilling(); }, []);
  const [tier, setTier] = useState(initialTier === 'premium' ? 'premium' : 'pro');
  const plans = plansFor(settings, tier, play);
  const [planId, setPlanId] = useState(() => (plans.some(p => p.id === initialPlan) ? initialPlan : plans.find(p => p.featured)?.id || plans[0].id));
  const pickTier = next => { setTier(next); const list = plansFor(settings, next, play); if (!list.some(p => p.id === planId)) setPlanId(list.find(p => p.featured)?.id || list[0].id); };
  const [busy, setBusy] = useState(false);
  const waiting = busy || !play.checked; // no payment button works before app or website is known
  // promo code: checked once on Apply, then priced here for every plan it covers
  const [code, setCode] = useState('');
  const [promo, setPromo] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [checking, setChecking] = useState(false);
  const promoNote = promo ? subscriptionPromoProblem(promo, tier) : '';
  const tierPromo = promo && !promoNote ? promo : null;
  const plan = plans.find(p => p.id === planId) || plans[0];
  const total = tierPromo ? applyPromo(plan.price, tierPromo).total : plan.price;
  const free = Boolean(tierPromo) && total === 0;
  const offer = inApp ? passPlayOffer(tier, plan.id, play) : null;
  const cardsOn = useCards();
  const cardCents = cardsOn && plan.id && cardCurrencySupported(settings.currency?.code)
    ? cardQuote([plan], { discount: tierPromo ? applyPromo(plan.price, tierPromo).discount : 0, code: settings.currency.code }).total : 0;
  const card = cardCents >= MIN_CARD_CENTS;
  const cliq = Boolean(settings.whatsapp) && inJordan() && !free && !inApp;
  const payCard = async () => {
    setBusy(true);
    try {
      await payByCard({ kind: 'pass', tier, planId: plan.id, promoCode: tierPromo?.code, language: language() });
    } catch (error) { notify(error.message); } finally { setBusy(false); }
  };
  const applyCode = async event => {
    event.preventDefault();
    if (!code.trim()) return;
    setChecking(true); setPromoError('');
    try { setPromo(await api('/api/bot-subscription/promo', { method: 'POST', body: { code } })); }
    catch (error) { setPromo(null); setPromoError(error.message); } finally { setChecking(false); }
  };
  const removeCode = () => { setPromo(null); setCode(''); setPromoError(''); };
  const buyInApp = async () => {
    setBusy(true);
    try { const data = await buyWithPlay(offer); onSent({ ...data, activated: true }); }
    catch (error) { if (!error.cancelled) notify(error.message); } finally { setBusy(false); }
  };
  const payCliq = async () => {
    setBusy(true);
    // open the tab before the request so the browser does not block it as a pop-up
    const win = window.open('', '_blank');
    try {
      const data = await api('/api/bot-subscription', { method: 'POST', body: { whatsapp: true, tier, planId: plan.id, promoCode: tierPromo?.code, language: language() } });
      if (win && data.whatsappUrl) { win.opener = null; win.location.href = data.whatsappUrl; } else win?.close();
      onSent(data);
    } catch (error) { win?.close(); notify(error.message); } finally { setBusy(false); }
  };
  const startFree = async () => {
    setBusy(true);
    try { onSent(await api('/api/bot-subscription', { method: 'POST', body: { tier, planId: plan.id, promoCode: tierPromo.code } })); }
    catch (error) { notify(error.message); } finally { setBusy(false); }
  };
  return (
    <Dialog title={t('Subscribe')} onClose={onClose} footer={<>
      <button className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button>
      {inApp ? <button className="btn btn-primary" disabled={waiting || !offer} onClick={buyInApp}>{t('Subscribe with Google Play')}</button>
        : free ? <button className="btn btn-primary" disabled={waiting} onClick={startFree}>{t('Start my subscription')}</button>
          : <>
            {cliq && <button className={`btn ${card ? '' : 'btn-primary'}`} disabled={waiting} onClick={payCliq}><MessageCircle size={16} /> {t('Pay by CliQ')}</button>}
            {(card || !cliq) && <button className="btn btn-primary" disabled={waiting || !card} onClick={payCard}>{card ? <><CreditCard size={16} /> {t('Pay {price} by card', { price: cardPriceText(cardCents) })}</> : t('Checkout unavailable')}</button>}
          </>}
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
          {plans.map(plan => <PlanOption key={plan.id || plan.days} plan={plan} plans={plans} currency={settings.currency} checked={plan.id === planId} onChange={() => setPlanId(plan.id)} promo={tierPromo} playPrice={inApp ? passPlayOffer(tier, plan.id, play)?.price : null} />)}
        </div>
        {inApp ? null : promo ? (
          <div className={`sub-promo-applied ${promoNote ? 'is-off' : ''}`}>
            <Tag size={15} aria-hidden="true" />
            <span><b>{promo.code}</b> {promoNote ? t(promoNote) : promo.type === 'amount' ? t('{amount} off', { amount: formatMoney(promo.value, settings.currency) }) : t('{n}% off', { n: promo.value })}</span>
            <button type="button" className="icon-btn" onClick={removeCode} aria-label={t('Remove promo code')}><X size={15} /></button>
          </div>
        ) : (
          <form className="promo-form sub-promo" onSubmit={applyCode}>
            <label className="field">
              <span className="field-label"><Tag size={13} aria-hidden="true" /> {t('Promo code')} <i>{t('optional')}</i></span>
              <span className="inline-form">
                <input className="input" value={code} maxLength={40} dir="ltr" placeholder="SPRING25" spellCheck={false} onChange={e => { setCode(e.target.value.toUpperCase()); setPromoError(''); }} aria-invalid={Boolean(promoError)} aria-describedby={promoError ? 'sub-promo-error' : undefined} />
                <button className="btn btn-sm" disabled={checking || code.trim().length < 3}>{t('Apply')}</button>
              </span>
            </label>
            {promoError && <span id="sub-promo-error" className="field-error" role="alert">{promoError}</span>}
          </form>
        )}
        {tier === 'premium' && <p className="muted small">{t('Upgrading from Pro? The Pro days you have left are added to Premium.')}</p>}
        {inApp ? (
          <p className="muted small">{offer ? t('Paid once through Google Play. It unlocks right away.') : t('This plan is not sold in the app.')} {t('Nothing renews automatically.')}</p>
        ) : free ? (
          <p className="muted small">{t('This code covers the whole price. Your subscription starts as soon as you confirm, with nothing to pay.')} {t('Nothing renews automatically.')}</p>
        ) : (
          <p className="muted small">{card ? t('One payment in US dollars, and your plan starts right after it.') : cliq ? '' : t('Paid checkout is currently unavailable.')} {cliq && t('With CliQ, WhatsApp opens with your order ready to send, and your plan starts when we confirm the transfer.')} {t('Nothing renews automatically.')}</p>
        )}
        <Agreement refunds />
      </div>
    </Dialog>
  );
}

/**
 * The permanent subscription button of the bot pages. Its label follows the state: subscribe,
 * subscribed until a date (opens the plans to extend), or waiting for a CliQ transfer (reopens the chat).
 */
export function SubscribeButton({ me, user, onSubscribe, className = '' }) {
  const { inApp } = usePlay();
  if (!me || user?.role === 'admin') return null;
  const { subscription, pending, settings } = me;
  // a request waiting for a CliQ transfer is website business; the app only sells through Google Play
  if (pending && !inApp) {
    const chat = pendingChatLink(settings, pending, user);
    const label = /^CA-/.test(pending.reference || '') ? t('Waiting for payment · {ref}', { ref: pending.reference }) : t('Payment waiting for confirmation');
    return chat
      ? <a className={`btn btn-sm sub-btn is-pending ${className}`} href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> {label}</a>
      : <span className={`btn btn-sm sub-btn is-pending ${className}`} aria-disabled="true">{label}</span>;
  }
  if (subscription) return <button className={`btn btn-sm sub-btn is-active ${className}`} onClick={onSubscribe}>{t('{tier} until {date}', { tier: t(SUB_TIER_NAMES[subscription.tier] || 'Pro'), date: dateLabel(subscription.endsAt) })}</button>;
  return <button className={`btn btn-sm btn-primary sub-btn ${className}`} onClick={onSubscribe}>{t('Subscribe')}</button>;
}
