import React, { useEffect, useState } from 'react';
import { BookOpen, Check, MessageCircle } from 'lucide-react';
import { api } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { t } from '../i18n.js';
import { planLabel, savings } from '../bots/plans.js';
import SubscribeDialog, { SubscribeButton } from '../bots/SubscribeDialog.jsx';

const INCLUDED = ['Unlimited games with every bot you can open', 'Update your bot with new games', 'Full game review and style report'];

/** Public pricing: the free tier, the bot plans (paid by CliQ on WhatsApp) and courses. */
export default function Pricing({ user, go, notify }) {
  const [settings, setSettings] = useState(null);
  const [me, setMe] = useState(null);
  const [chosen, setChosen] = useState(null);
  const load = () => {
    api('/api/bot-settings').then(setSettings).catch(e => notify(e.message));
    if (user) api('/api/bots/me').then(setMe).catch(() => {});
  };
  useEffect(load, [user?.id]);
  const choose = plan => (user ? setChosen(plan.id) : go('signin'));
  const plans = settings?.plans || [];
  const currency = settings?.currency;
  const busy = Boolean(me?.pending);
  return (
    <div className="page pricing">
      <header className="pricing-head">
        <h1>{t('Simple pricing')}</h1>
        <p className="lede">{t('Pay by CliQ from your bank app. No card needed, and nothing renews automatically.')}</p>
        {me && (me.subscription || me.pending) && <SubscribeButton me={me} user={user} onSubscribe={() => setChosen(plans.find(p => p.featured)?.id || plans[0]?.id)} />}
      </header>

      <section className="pricing-grid" aria-label={t('Chess bot plans')}>
        <article className="panel price-card">
          <h2>{t('Free')}</h2>
          <p className="price-card-price"><b>{formatMoney(0, currency)}</b></p>
          <ul className="price-card-list">
            <li><Check size={15} /> {t('Build a bot from any player')}</li>
            <li><Check size={15} /> {t('1 free game with your bot')}</li>
            <li><Check size={15} /> {t('1 free game with each bot shared with you')}</li>
          </ul>
          <button className="btn btn-block" onClick={() => go(user ? 'bots' : 'signup')}>{user ? t('Go to chess bots') : t('Create a free account')}</button>
        </article>
        {plans.map(plan => {
          const save = savings(plan, plans);
          return (
            <article key={plan.id} className={`panel price-card ${plan.featured ? 'is-featured' : ''}`}>
              {plan.featured && <span className="price-card-flag">{t('Most popular')}</span>}
              <h2>{planLabel(plan.days, t)}</h2>
              <p className="price-card-price"><b>{formatMoney(plan.price, currency)}</b> <span className="muted">{t('for {days} days', { days: plan.days })}</span></p>
              <p className="price-card-save">{save > 0 ? t('Save {n}%', { n: save }) : ' '}</p>
              <ul className="price-card-list">{INCLUDED.map(item => <li key={item}><Check size={15} /> {t(item)}</li>)}</ul>
              <button className={`btn btn-block ${plan.featured ? 'btn-primary' : ''}`} disabled={busy} onClick={() => choose(plan)}>
                {user ? (settings?.whatsapp ? <><MessageCircle size={15} /> {t('Choose {plan}', { plan: planLabel(plan.days, t) })}</> : t('Choose {plan}', { plan: planLabel(plan.days, t) })) : t('Sign in to subscribe')}
              </button>
            </article>
          );
        })}
      </section>
      {busy && <p className="muted small pricing-note">{t('You already have a payment waiting for confirmation.')}</p>}

      <section className="panel pricing-courses">
        <BookOpen size={22} />
        <div><h2>{t('Courses: buy once, keep forever')}</h2><p className="muted">{t('Each interactive course has its own price. Pay once by CliQ and it stays in your library, with every update.')}</p></div>
        <button className="btn" onClick={() => go('store')}>{t('Browse courses')}</button>
      </section>

      <section className="pricing-how">
        <h2>{t('How paying works')}</h2>
        <ol className="pricing-steps">
          <li><b>{t('Choose a plan or a course')}</b><span>{t('WhatsApp opens with your order number and total ready to send.')}</span></li>
          <li><b>{t('Transfer by CliQ')}</b><span>{t('We reply with our CliQ alias. Send the total from your bank app.')}</span></li>
          <li><b>{t('We unlock it')}</b><span>{t('Send the transfer confirmation in the chat. We unlock it as soon as we see the payment.')}</span></li>
        </ol>
        <dl className="pricing-faq">
          <dt>{t('Does it renew automatically?')}</dt><dd>{t('No. You pay for one period at a time and nothing is ever charged automatically.')}</dd>
          <dt>{t('How long does confirmation take?')}</dt><dd>{t('Usually within a few hours, and always within a day.')}</dd>
          <dt>{t('What if I renew early?')}</dt><dd>{t('You keep the days you have left: the new period starts when the current one ends.')}</dd>
        </dl>
      </section>

      {chosen && settings && <SubscribeDialog settings={settings} initialPlan={chosen} notify={notify} onClose={() => setChosen(null)} onSent={() => { setChosen(null); notify(t('Thanks. We will unlock your bots as soon as the payment is confirmed.')); load(); }} />}
    </div>
  );
}
