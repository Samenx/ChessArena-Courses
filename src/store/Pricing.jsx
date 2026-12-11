import React, { useEffect, useState } from 'react';
import { BookOpen, Check, Crown, MessageCircle, Sparkles, Zap } from 'lucide-react';
import { api } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { t } from '../i18n.js';
import { planLabel, savings } from '../bots/plans.js';
import SubscribeDialog, { SubscribeButton } from '../bots/SubscribeDialog.jsx';
import { passPlayOffer, playPriceLabel, usePlay } from '../commerce/playBilling.js';

import { cardText, numberLines } from '../bots/planCopy.js';

const LIMITS = { fastGames: 50, deepGames: 200, masterGames: 2000, maxBots: 10 };

/** Public pricing: Free, Pro and Premium (paid by CliQ on WhatsApp), and courses. */
export default function Pricing({ user, go, notify }) {
  const play = usePlay();
  const inApp = play.inApp; // the Android app: Google Play prices and checkout only
  const [settings, setSettings] = useState(null);
  const [me, setMe] = useState(null);
  const [courses, setCourses] = useState(null);
  const [chosen, setChosen] = useState(null); // { tier, plan }
  const [length, setLength] = useState(null); // plan days shown in both paid columns
  const load = () => {
    api('/api/bot-settings').then(setSettings).catch(e => notify(e.message));
    api('/api/books').then(list => setCourses(list.filter(b => b.status === 'published' && Number(b.price) > 0).length)).catch(() => {});
    if (user) api('/api/bots/me').then(setMe).catch(() => {});
  };
  useEffect(load, [user?.id]);
  const plans = settings?.plans || [];
  const premiumPlans = settings?.premiumPlans || [];
  const currency = settings?.currency;
  const busy = Boolean(me?.pending) && !inApp;
  const lengths = [...new Set([...plans, ...premiumPlans].map(p => p.days))].sort((x, y) => x - y);
  const days = length ?? (plans.find(p => p.featured)?.days || lengths[0]);
  const pick = (list, d) => list.find(p => p.days === d) || list[0];
  const pro = plans.length ? pick(plans, days) : null;
  const premium = premiumPlans.length ? pick(premiumPlans, days) : null;
  const tier = me?.subscription?.tier;
  const limits = settings?.limits || LIMITS;
  const language = document.documentElement.lang === 'ar' ? 'ar' : 'en';
  // a card's words: the lines with numbers (from the limits), then the admin's text or the default wording
  const words = card => {
    const { intro, items, custom } = cardText(settings?.copy, card, language, t);
    return { intro, items: [...numberLines(limits)[card].map(([text, params]) => t(text, params)), ...items], custom };
  };
  const courseLine = t('Every chess course included');
  const choose = (which, plan) => (user ? setChosen({ tier: which, plan: plan.id }) : go('signin'));
  const column = (which, plan, list, icon, title, featured) => {
    const { intro, items, custom } = words(which);
    if (!plan) return null;
    const offer = inApp ? passPlayOffer(which, plan.id, play) : null;
    const save = inApp ? 0 : savings(plan, list);
    const current = tier === which;
    const unsold = inApp && play.checked && !offer;
    return (
      <article className={`panel price-card is-${which} ${featured ? 'is-featured' : ''}`}>
        {featured && <span className="price-card-flag">{t('Most popular')}</span>}
        <h2>{icon} {t(title)}</h2>
        <p className="price-card-price"><b>{inApp ? (offer ? playPriceLabel(offer.price, language) : '') : formatMoney(plan.price, currency)}</b> <span className="muted">{t('for {days} days', { days: plan.days })}</span></p>
        <p className="price-card-save">{save > 0 ? t('Save {n}%', { n: save }) : ' '}</p>
        {intro && <p className="price-card-intro" dir="auto">{intro}</p>}
        <ul className="price-card-list">{items.map((item, i) => <li key={i} dir="auto"><Check size={15} /> {item}{!custom && item === courseLine && courses ? <small className="muted"> · {t('{n} courses', { n: courses })}</small> : null}</li>)}</ul>
        <button className={`btn btn-block ${featured ? 'btn-primary' : ''}`} disabled={busy || unsold || (inApp && !play.checked)} onClick={() => choose(which, plan)}>
          {unsold ? t('Not sold in the app') : !user ? t('Sign in to subscribe') : current ? t('Extend {plan}', { plan: t(title) })
            : which === 'premium' && tier === 'pro' ? t('Upgrade to Premium') : <>{settings?.whatsapp && !inApp && <MessageCircle size={15} />} {t('Choose {plan}', { plan: t(title) })}</>}
        </button>
        {which === 'premium' && tier === 'pro' && <p className="muted small">{t('The Pro days you have left are added to Premium.')}</p>}
      </article>
    );
  };
  return (
    <div className="page pricing">
      <header className="pricing-head">
        <h1>{t('Simple pricing')}</h1>
        <p className="lede">{inApp ? t('Paid once through Google Play. Nothing renews automatically.') : t('Pay by CliQ from your bank app. No card needed, and nothing renews automatically.')}</p>
        {inApp && play.checked && !play.enabled && <p className="callout" role="status">{t('Purchases through Google Play are not available on this phone right now. Update Google Play and Chrome, then open the app again.')}{play.problem ? <span className="muted small" dir="ltr"> ({play.problem})</span> : null}</p>}
        {me && (me.subscription || me.pending) && <SubscribeButton me={me} user={user} onSubscribe={() => setChosen({ tier: tier || 'pro', plan: null })} />}
      </header>

      {lengths.length > 1 && (
        <div className="segmented pricing-length" role="radiogroup" aria-label={t('Length')}>
          {lengths.map(d => {
            const best = Math.max(savings(pick(plans, d), plans), savings(pick(premiumPlans, d), premiumPlans));
            return <button key={d} type="button" role="radio" aria-checked={d === days} className={d === days ? 'is-on' : ''} onClick={() => setLength(d)}>{planLabel(d, t)}{best > 0 && !inApp && <em className="plan-save">{t('Save {n}%', { n: best })}</em>}</button>;
          })}
        </div>
      )}

      <section className="pricing-grid is-tiers" aria-label={t('Plans')}>
        <article className="panel price-card is-free">
          <h2><Zap size={18} aria-hidden="true" /> {t('Free')}</h2>
          <p className="price-card-price"><b>{inApp ? t('Free') : formatMoney(0, currency)}</b></p>
          <p className="price-card-save"> </p>
          {words('free').intro && <p className="price-card-intro" dir="auto">{words('free').intro}</p>}
          <ul className="price-card-list">{words('free').items.map((item, i) => <li key={i} dir="auto"><Check size={15} /> {item}</li>)}</ul>
          <button className="btn btn-block" onClick={() => go(user ? 'bots' : 'signup')}>{user ? t('Go to chess bots') : t('Create a free account')}</button>
        </article>
        {column('pro', pro, plans, <Sparkles size={18} aria-hidden="true" />, 'Pro', true)}
        {column('premium', premium, premiumPlans, <Crown size={18} aria-hidden="true" />, 'Premium', false)}
      </section>
      {busy && <p className="muted small pricing-note">{t('You already have a payment waiting for confirmation.')}</p>}

      <section className="panel pricing-courses">
        <BookOpen size={22} />
        <div><h2>{t('Courses: buy once, keep forever')}</h2><p className="muted">{inApp ? t('Each interactive course has its own price. Buy it once and it stays in your library, with every update. Premium opens every course for as long as it lasts.') : t('Each interactive course has its own price. Pay once by CliQ and it stays in your library, with every update. Premium opens every course for as long as it lasts.')}</p></div>
        <button className="btn" onClick={() => go('store')}>{t('Browse courses')}</button>
      </section>

      <section className="pricing-how">
        {inApp ? <h2>{t('Questions')}</h2> : <>
        <h2>{t('How paying works')}</h2>
        <ol className="pricing-steps">
          <li><b>{t('Choose a plan or a course')}</b><span>{t('WhatsApp opens with your order number and total ready to send.')}</span></li>
          <li><b>{t('Transfer by CliQ')}</b><span>{t('We reply with our CliQ alias. Send the total from your bank app.')}</span></li>
          <li><b>{t('We unlock it')}</b><span>{t('Send the transfer confirmation in the chat. We unlock it as soon as we see the payment.')}</span></li>
        </ol></>}
        <dl className="pricing-faq">
          <dt>{t('Does it renew automatically?')}</dt><dd>{t('No. You pay for one period at a time and nothing is ever charged automatically.')}</dd>
          {!inApp && <><dt>{t('How long does confirmation take?')}</dt><dd>{t('Usually within a few hours, and always within a day.')}</dd></>}
          <dt>{t('What if I renew early?')}</dt><dd>{t('You keep the days you have left: the new period starts when the current one ends.')}</dd>
        </dl>
      </section>

      {chosen && settings && <SubscribeDialog settings={settings} initialTier={chosen.tier} initialPlan={chosen.plan || undefined} notify={notify} onClose={() => setChosen(null)} onSent={data => { setChosen(null); notify(data?.activated ? t('Your subscription is active. Enjoy the bots.') : t('Thanks. We will unlock it as soon as the payment is confirmed.')); load(); }} />}
    </div>
  );
}
