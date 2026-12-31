import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Crown, Lock, Plus, Sparkles, Star, X, Zap } from 'lucide-react';
import { api } from '../app/api.js';
import { formatMoney } from '../commerce/money.js';
import { LIMIT_RANGES, planLabel, savings } from '../bots/plans.js';
import { CARDS, DEFAULT_COPY, MAX_LINES } from '../bots/planCopy.js';
import { translate } from '../i18n.arabic.js';
import { t } from '../i18n.js';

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

/** A card's default words in both languages, as editable text. */
const defaultWords = card => ({
  intro: { en: DEFAULT_COPY[card].intro, ar: translate(DEFAULT_COPY[card].intro, 'ar') },
  items: DEFAULT_COPY[card].items.map(i => ({ en: i, ar: translate(i, 'ar') })),
});

/** Saved custom words, or the defaults, for every card: what the editor shows. */
const toWords = copy => Object.fromEntries(CARDS.map(card => [card, copy?.[card] ? JSON.parse(JSON.stringify(copy[card])) : defaultWords(card)]));

/** Only cards that differ from their default wording are saved, so untouched cards keep the automatic translations. */
const toCopy = words => Object.fromEntries(CARDS.filter(card => JSON.stringify(words[card]) !== JSON.stringify(defaultWords(card))).map(card => [card, words[card]]));

const fromSettings = s => ({
  pro: toRows(s.plans),
  premium: toRows(s.premiumPlans),
  limits: { ...s.limits },
  enabled: s.enabled,
  words: toWords(s.copy),
});

/**
 * A card's words in one language: the intro line and the bullet lines. `auto` are the lines with
 * numbers, shown locked (they follow the number boxes); the others can be changed, removed or added.
 */
function CardWords({ value, onChange, language, auto = [] }) {
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const setIntro = text => onChange({ ...value, intro: { ...value.intro, [language]: text } });
  const setItem = (i, text) => onChange({ ...value, items: value.items.map((item, j) => (j === i ? { ...item, [language]: text } : item)) });
  return (
    <div className="card-words" lang={language}>
      <input className="input input-sm card-words-intro" dir={dir} value={value.intro[language] || ''} placeholder={language === 'ar' ? value.intro.en : t('A short line under the price')} aria-label={t('Intro line')} onChange={e => setIntro(e.target.value)} />
      <ul>
        {auto.map(line => <li key={line} className="is-auto" title={t('Follows the number above')}><Lock size={12} aria-hidden="true" /><span dir={dir}>{line}</span></li>)}
        {value.items.map((item, i) => (
          <li key={i}>
            <Check size={13} aria-hidden="true" />
            <input className="input input-sm" dir={dir} value={item[language] || ''} placeholder={language === 'ar' ? item.en : ''} aria-label={t('Line {n}', { n: i + 1 })} onChange={e => setItem(i, e.target.value)} />
            <button type="button" className="icon-btn icon-btn-sm" aria-label={t('Remove line {n}', { n: i + 1 })} onClick={() => onChange({ ...value, items: value.items.filter((_, j) => j !== i) })}><X size={13} /></button>
          </li>
        ))}
      </ul>
      {value.items.length < MAX_LINES && <button type="button" className="card-words-add" onClick={() => onChange({ ...value, items: [...value.items, { en: '', ar: '' }] })}><Plus size={13} aria-hidden="true" /> {t('Add a line')}</button>}
    </div>
  );
}

/** A small number box inside a sentence ("Bots learn from [50] games"), checked against its range. */
function InlineNumber({ value, onChange, range, label }) {
  const n = Number(value);
  const bad = value === '' || !Number.isInteger(n) || n < range[0] || n > range[1];
  return (
    <span className="inline-number">
      <input className={`input input-sm ${bad ? 'is-bad' : ''}`} type="number" inputMode="numeric" min={range[0]} max={range[1]} value={value} aria-label={t(label)} aria-invalid={bad}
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
            <span className="price-rows-name">{planLabel(days)}{save > 0 && <small className="price-rows-save">{t('saves {save}%', { save })}</small>}</span>
            <span className="price-rows-input">
              <input className="input input-sm" type="number" inputMode="decimal" min="0" step="0.5" placeholder={t('off')} value={row.price}
                aria-label={t('{days} price', { days: planLabel(days) })} onChange={e => set(days, { price: e.target.value, ...(e.target.value === '' ? { featured: false } : {}) })} />
              <small>{currency?.symbol || currency?.code}</small>
            </span>
            <button type="button" className={`price-rows-star ${row.featured ? 'is-on' : ''}`} disabled={!on} onClick={() => star(days)}
              aria-pressed={row.featured} title={row.featured ? t('Most popular') : t('Mark as most popular')} aria-label={t('{days}: most popular', { days: planLabel(days) })}>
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
  const [language, setLanguage] = useState('en');
  useEffect(() => { api('/api/bot-settings').then(s => { setSaved(s); setDraft(fromSettings(s)); }).catch(e => setError(e.message)); }, []);
  const changed = useMemo(() => saved && draft && JSON.stringify(draft) !== JSON.stringify(fromSettings(saved)), [draft, saved]);
  if (!draft) return error ? <p className="field-error">{t(error)}</p> : null;

  const currency = saved.currency;
  const set = patch => setDraft({ ...draft, ...patch });
  const limit = (key, value) => set({ limits: { ...draft.limits, [key]: value } });
  const L = draft.limits;
  const save = async () => {
    setError('');
    if (!toPlans(draft.pro).length) { setError(t('Pro needs at least one price.')); return; }
    if (!toPlans(draft.premium).length) { setError(t('Premium needs at least one price.')); return; }
    setBusy(true);
    try {
      const next = await api('/api/admin/bot-settings', { method: 'PUT', body: { enabled: draft.enabled, plans: toPlans(draft.pro), premiumPlans: toPlans(draft.premium), limits: draft.limits, copy: toCopy(draft.words) } });
      setSaved(next); setDraft(fromSettings(next)); notify?.(t('Pricing saved.'));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const words = (card, auto) => <CardWords value={draft.words[card]} language={language} auto={auto} onChange={w => set({ words: { ...draft.words, [card]: w } })} />;
  const autoLine = (en, ar) => (language === 'ar' ? ar : en);
  const extras = [['pro', 'Pro'], ['premium', 'Premium']].flatMap(([key, name]) => draft[key].extra.map(p => ({ key, name, plan: p })));

  return (
    <section className="panel pricing-settings">
      <header className="panel-head">
        <div><h3>{t('Pricing')}</h3><p className="muted small">{t('Type a price to offer a length, clear it to stop offering it, and tap ★ for the one to recommend. The words on each card are yours to change too.')}</p></div>
        <a className="btn btn-sm" href="/pricing" target="_blank" rel="noopener">{t('View the Pricing page')}</a>
      </header>
      <div className="pricing-language">
        <span className="muted small">{t('Card text in')}</span>
        <div className="segmented" role="radiogroup" aria-label={t('Language of the card text')}>
          {[['en', 'English'], ['ar', 'العربية']].map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={language === key} className={language === key ? 'is-on' : ''} onClick={() => setLanguage(key)}>{t(label)}</button>)}
        </div>
      </div>

      <div className="pricing-cards">
        <article className="price-edit is-free">
          <h4><Zap size={17} aria-hidden="true" /> {t('Free')}</h4>
          <p className="price-edit-free">{formatMoney(0, currency)}</p>
          <p className="price-edit-line">{t('Bots learn from')} <InlineNumber value={L.fastGames} range={LIMIT_RANGES.fastGames} label={t('Games a free bot learns from')} onChange={v => limit('fastGames', v)} /> {t('games')}</p>
          {words('free', [autoLine(`Fast bots: built from the latest ${L.fastGames} games`, translate('Fast bots: built from the latest {n} games', 'ar', { n: L.fastGames }))])}
        </article>

        <article className="price-edit is-pro">
          <h4><Sparkles size={17} aria-hidden="true" /> {t('Pro')}</h4>
          <PriceRows plan={draft.pro} currency={currency} onChange={pro => set({ pro })} />
          <p className="price-edit-line">{t('Bots learn from')} <InlineNumber value={L.deepGames} range={LIMIT_RANGES.deepGames} label={t('Games an In-depth bot learns from')} onChange={v => limit('deepGames', v)} /> {t('games')}</p>
          <p className="price-edit-line">{t('Up to')} <InlineNumber value={L.proBots} range={LIMIT_RANGES.proBots} label={t('Bots per Pro subscriber')} onChange={v => limit('proBots', v)} /> {t('bots')}</p>
          {words('pro', [autoLine(`Up to ${L.proBots} bots`, translate('Up to {n} bots', 'ar', { n: L.proBots })), autoLine(`In-depth bots: built from ${L.deepGames} games`, translate('In-depth bots: built from {n} games', 'ar', { n: L.deepGames }))])}
        </article>

        <article className="price-edit is-premium">
          <h4><Crown size={17} aria-hidden="true" /> {t('Premium')}</h4>
          <PriceRows plan={draft.premium} currency={currency} onChange={premium => set({ premium })} />
          <p className="price-edit-line">{t('Bots learn from up to')} <InlineNumber value={L.masterGames} range={LIMIT_RANGES.masterGames} label={t('Games a Master bot learns from')} onChange={v => limit('masterGames', v)} /> {t('games')}</p>
          <p className="price-edit-line">{t('Up to')} <InlineNumber value={L.maxBots} range={LIMIT_RANGES.maxBots} label={t('Bots per Premium subscriber')} onChange={v => limit('maxBots', v)} /> {t('bots')}</p>
          {words('premium', [autoLine(`Up to ${L.maxBots} bots`, translate('Up to {n} bots', 'ar', { n: L.maxBots })), autoLine(`Master bots: up to ${Number(L.masterGames).toLocaleString('en-US')} games analysed`, translate('Master bots: up to {n} games analysed', 'ar', { n: Number(L.masterGames).toLocaleString('en-US') }))])}
        </article>
      </div>

      <div className="pricing-more">
        <button type="button" className="pricing-more-toggle" aria-expanded={more} onClick={() => setMore(!more)}><ChevronDown size={15} aria-hidden="true" /> {t('More options')}</button>
        {more && (
          <div className="pricing-more-body">
            <label className="check"><input type="checkbox" checked={draft.enabled} onChange={e => set({ enabled: e.target.checked })} /> {t('People can create new bots')}</label>
            {extras.length > 0 && (
              <div className="field"><span className="field-label">{t('Other lengths')}</span>
                {extras.map(({ key, name, plan }) => (
                  <div key={`${key}-${plan.days}`} className="inline-form"><span>{t('{name} · {days} days · {price}', { name, days: plan.days, price: formatMoney(plan.price, currency) })}</span>
                    <button className="btn btn-sm btn-quiet" onClick={() => set({ [key]: { ...draft[key], extra: draft[key].extra.filter(p => p !== plan) } })}>{t('Remove')}</button></div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {error && <p className="field-error" role="alert">{t(error)}</p>}
      {changed && (
        <div className="pricing-savebar" role="region" aria-label={t('Unsaved changes')}>
          <span>{t('Unsaved changes')}</span>
          <button className="btn btn-quiet" disabled={busy} onClick={() => { setDraft(fromSettings(saved)); setError(''); }}>{t('Discard')}</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t('Saving…') : t('Save pricing')}</button>
        </div>
      )}
    </section>
  );
}
