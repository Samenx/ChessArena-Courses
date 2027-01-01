import React, { useEffect, useRef, useState } from 'react';
import { Bot, BookOpen, BookOpenText, CalendarCheck, CalendarPlus, ChevronDown, Compass, Crown, Dumbbell, Gauge, GraduationCap, Handshake, History, Library, MapPin, Puzzle, Scale, Swords, Trophy, LifeBuoy, LogOut, Menu, Moon, PenLine, Search, ShoppingBag, Sun, UserRound, X } from 'lucide-react';
import { t } from '../i18n.js';
import Avatar from '../ui/Avatar.jsx';
import { pathFor } from './routes.js';

/** Plain clicks navigate inside the app; modified clicks (new tab, new window) keep the browser's behaviour. */
export function inAppClick(event, action) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  action();
}

/**
 * The main menu, grouped by what people come to do. Desktop shows each group as a button that opens
 * a short list; the phone menu shows the same groups as headed sections. `who`: 'in' only for
 * signed-in people, 'out' only for visitors. `also`: other views that count as this item's page.
 */
const GROUPS = [
  { key: 'play', label: 'Play', Icon: Swords, items: [
    { view: 'bots', Icon: Bot, fx: 'nod', label: 'Chess bots', hint: 'Play bots built from real players’ games' },
    { view: 'guess', Icon: Gauge, fx: 'rev', label: 'Elodle', hint: 'Guess the Elo of a real game, every day' },
    { view: 'puzzleHome', Icon: Puzzle, fx: 'snap', label: 'Puzzles', hint: 'Rated puzzles for every idea, free', also: ['puzzlePlay'] },
    { view: 'evaluate', Icon: Scale, fx: 'tip', label: 'Evaluate the Position', hint: 'Find the quiet move a master would play' },
    { view: 'games', Icon: History, fx: 'rewind', label: 'My games', hint: 'Your games and their reviews', who: 'in' },
    { view: 'start', Icon: Compass, fx: 'spin', label: 'Get started', hint: 'How Chess Arena works', who: 'out' },
  ] },
  { key: 'learn', label: 'Learn', Icon: BookOpen, items: [
    { view: 'store', Icon: BookOpenText, fx: 'lift', label: 'Courses', hint: 'Interactive chess books', also: ['product'] },
    { view: 'library', Icon: Library, fx: 'lift', label: 'My Library', hint: 'The courses you own', also: ['learn', 'practice'] },
    { view: 'review', Icon: Dumbbell, fx: 'pump', label: 'Practice', hint: 'Positions due for review', who: 'in', due: true },
  ] },
  { key: 'events', label: 'Events', Icon: Trophy, items: [
    { view: 'events', Icon: MapPin, fx: 'drop', label: 'Find events', hint: 'Tournaments, simuls and camps near you or online', also: ['event', 'organizer'] },
    { view: 'myEvents', Icon: CalendarCheck, fx: 'lift', label: 'My events', hint: 'Events you organize or joined', who: 'in', also: ['eventEdit', 'eventManage'] },
    { view: 'eventNew', Icon: CalendarPlus, fx: 'pop', label: 'Create an event', hint: 'Put your tournament or club night on the map' },
  ] },
];
// Shown when an admin turns the page on. Wide screens have room for its own button in the bar; below that
// it is the last item of Events, so the bar never gets wider (see partners.css).
const PARTNERS = { view: 'partners', Icon: Handshake, fx: 'lift', own: 'is-partners', label: 'Our partners', hint: 'Who works with Chess Arena' };
// Teaching: its own button where the bar has room, else the last item of Learn (see base.css).
const TEACH = { view: 'teach', Icon: GraduationCap, fx: 'lift', own: 'is-teach', label: 'Teach', hint: 'Make a course for your students' };
const itemOn = (item, view) => view === item.view || Boolean(item.also?.includes(view));
const visibleItems = (group, user) => group.items.filter(item => !item.who || (item.who === 'in') === Boolean(user));

/** Closes something open on Escape or on a click outside `ref`. */
function useDismiss(ref, open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (!ref.current?.contains(event.target)) close(false); };
    const onKey = event => { if (event.key === 'Escape') close(true); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
}

const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

function NavItem({ item, view, go, onDone, dueCount }) {
  const on = itemOn(item, view);
  return (
    <a href={pathFor({ view: item.view })} className={`nav-item has-icon ${item.own || ''} ${on ? 'is-on' : ''}`} aria-current={on ? 'page' : undefined}
      onClick={event => inAppClick(event, () => { go(item.view); onDone(); })}>
      <span className={`nav-tile fx-${item.fx}`} aria-hidden="true"><item.Icon size={19} strokeWidth={2.1} /></span>
      <span className="nav-item-title">{t(item.label)}{item.due && dueCount > 0 && <span className="nav-count" aria-label={t('{n} due', { n: dueCount })}>{dueCount}</span>}</span>
      <span className="nav-item-hint">{t(item.hint)}</span>
    </a>
  );
}

/** One desktop group: a button that opens its list on click, and on hover where a mouse is used. */
function NavGroup({ group, items, view, go, open, setOpen, dueCount }) {
  const ref = useRef(null), trigger = useRef(null), timer = useRef(0), hoveredAt = useRef(0);
  const on = items.some(item => !item.own && itemOn(item, view)) || group.items.some(item => itemOn(item, view));
  useDismiss(ref, open, refocus => { setOpen(null); if (refocus) trigger.current?.focus(); });
  useEffect(() => () => clearTimeout(timer.current), []);
  const hover = next => {
    if (!canHover()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (next) hoveredAt.current = Date.now();
      setOpen(current => (next ? group.key : current === group.key ? null : current));
    }, next ? 120 : 200);
  };
  const id = `nav-panel-${group.key}`;
  const count = group.key === 'learn' ? dueCount : 0;
  return (
    <div className={`nav-group ${open ? 'is-open' : ''}`} ref={ref} onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}
      onBlur={event => { if (open && !ref.current?.contains(event.relatedTarget)) setOpen(null); }}>
      <button ref={trigger} type="button" className={`topnav-link nav-trigger is-${group.key} ${on ? 'is-on' : ''}`} aria-expanded={open} aria-controls={id}
        onClick={() => {
          clearTimeout(timer.current);
          // the pointer opened it a moment ago: this click means "open", not "close"
          if (open && Date.now() - hoveredAt.current < 700) return;
          setOpen(open ? null : group.key);
        }}>
        <group.Icon className="nav-icon" size={18} strokeWidth={2.1} aria-hidden="true" />
        {t(group.label)}
        {count > 0 && <span className="nav-count" aria-label={t('{n} due', { n: count })}>{count}</span>}
        <ChevronDown className="nav-chevron" size={15} aria-hidden="true" />
      </button>
      <div className="nav-panel" id={id} hidden={!open}>
        {items.map(item => <NavItem key={item.view} item={item} view={view} go={go} dueCount={dueCount} onDone={() => setOpen(null)} />)}
      </div>
    </div>
  );
}

export default function Nav({ brand, view, go, user, cartCount, dueCount = 0, dark, toggleTheme, language, setLanguage, query, setQuery, signOut, canAuthor, inApp = false, showPartners = false }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(null);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null), headerRef = useRef(null), menuButton = useRef(null);
  useDismiss(menuRef, menu, () => setMenu(false));
  // the phone menu: Escape or a tap outside the bar closes it, and the page behind does not scroll
  useDismiss(headerRef, open, refocus => { setOpen(false); if (refocus) menuButton.current?.focus(); });
  useEffect(() => {
    if (!open) return undefined;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [open]);
  useEffect(() => { setGroup(null); }, [view]);
  useEffect(() => {
    const onKey = event => {
      if (event.key === '/' && !event.target.closest?.('input,textarea,select,[contenteditable]')) {
        event.preventDefault();
        document.getElementById('site-search')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pricingOn = view === 'pricing';
  const pricing = (
    <a href={pathFor({ view: 'pricing' })} className={`topnav-link is-pricing ${pricingOn ? 'is-on' : ''}`} aria-current={pricingOn ? 'page' : undefined} onClick={event => inAppClick(event, () => { go('pricing'); setOpen(false); })}>
      <span className="pricing-pill"><Crown size={14} aria-hidden="true" />{t('Pricing')}</span>
    </a>
  );
  const extra = { events: showPartners && PARTNERS, learn: !canAuthor && TEACH }; // who teaches already has the Studio in the account menu
  const itemsOf = g => [...visibleItems(g, user), ...(extra[g.key] ? [extra[g.key]] : [])];
  const teach = !canAuthor && (
    <a href={pathFor({ view: 'teach' })} className={`topnav-link is-teach ${view === 'teach' ? 'is-on' : ''}`} aria-current={view === 'teach' ? 'page' : undefined} onClick={event => inAppClick(event, () => { go('teach'); })}>
      <GraduationCap className="nav-icon" size={18} strokeWidth={2.1} aria-hidden="true" />{t('Teach')}
    </a>
  );
  const partnersOn = view === 'partners';
  const partners = showPartners && (
    <a href={pathFor({ view: 'partners' })} className={`topnav-link is-partners ${partnersOn ? 'is-on' : ''}`} aria-current={partnersOn ? 'page' : undefined} onClick={event => inAppClick(event, () => { go('partners'); })}>
      <Handshake className="nav-icon" size={18} strokeWidth={2.1} aria-hidden="true" />{t('Our partners')}
    </a>
  );
  const closeAll = () => { setOpen(false); setGroup(null); };
  const account = [
    ['account', UserRound, 'Account settings'],
    canAuthor ? ['editor', PenLine, 'Studio'] : ['teach', PenLine, 'Teach on Chess Arena'],
  ];
  return (
    <header className="topbar" ref={headerRef}>
      <div className="topbar-inner">
        <button ref={menuButton} className="icon-btn topbar-menu" onClick={() => setOpen(!open)} aria-label={t('Menu')} aria-expanded={open} aria-controls="phone-menu">{open ? <X size={20} /> : <Menu size={20} />}</button>
        <a className="brand" href="/" aria-label={brand.name} onClick={event => inAppClick(event, () => { go('home'); closeAll(); })}>
          {brand.logoUrl ? <img src={brand.logoUrl} alt="" /> : <span className="brand-mark" aria-hidden="true" />}
          <span className="brand-name" dir="auto">{brand.name}</span>
        </a>
        <nav className="topnav" aria-label={t('Main')}>
          {GROUPS.map(g => <NavGroup key={g.key} group={g} items={itemsOf(g)} view={view} go={go} dueCount={dueCount}
            open={group === g.key} setOpen={setGroup} />)}
          {teach}
          {partners}
          {pricing}
        </nav>
        {open && (
          <nav className="phone-menu" id="phone-menu" aria-label={t('Main')}>
            {GROUPS.map(g => (
              <section key={g.key} className="phone-menu-section" aria-labelledby={`phone-${g.key}`}>
                <h2 className="nav-section-title" id={`phone-${g.key}`}>{t(g.label)}</h2>
                {itemsOf(g).map(item => <NavItem key={item.view} item={item} view={view} go={go} dueCount={dueCount} onDone={closeAll} />)}
              </section>
            ))}
            <div className="phone-menu-section phone-menu-pricing">{pricing}</div>
            {user ? (
              <section className="phone-menu-section" aria-labelledby="phone-account">
                <h2 className="nav-section-title" id="phone-account">{t('Account')}</h2>
                {[...account, ['help', LifeBuoy, 'Help and support']].map(([target, Icon, label]) => (
                  <a key={target} href={pathFor({ view: target })} className={`nav-item is-compact ${view === target ? 'is-on' : ''}`} aria-current={view === target ? 'page' : undefined}
                    onClick={event => inAppClick(event, () => { go(target); closeAll(); })}><span className="nav-item-title"><Icon size={15} aria-hidden="true" /> {t(label)}</span></a>
                ))}
              </section>
            ) : (
              <div className="phone-menu-section"><button className="btn btn-quiet btn-block" onClick={() => { go('signin'); closeAll(); }}>{t('Sign in')}</button></div>
            )}
          </nav>
        )}
        <span className="topbar-spacer" />
        <label className="search">
          <Search size={15} />
          <input id="site-search" value={query} onChange={event => { setQuery(event.target.value); if (view !== 'store') go('store'); }} placeholder={t('Search courses')} aria-label={t('Search courses')} />
          <kbd>/</kbd>
        </label>
        {cartCount > 0 && (
          <button className="icon-btn cart-btn" onClick={() => go('cart')} aria-label={t('Cart, {n} items', { n: cartCount })}><ShoppingBag size={18} /><span>{cartCount}</span></button>
        )}
        <button className="icon-btn" onClick={toggleTheme} title={dark ? t('Light theme') : t('Dark theme')} aria-label={t('Toggle theme')}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        <select className="lang" aria-label={t('Language')} value={language} onChange={event => setLanguage(event.target.value)}>
          <option value="en">EN</option>
          <option value="ar">ع</option>
        </select>
        {user ? (
          <div className="account-menu" ref={menuRef}>
            <button className="avatar" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} title={user.name}><Avatar avatar={user.avatar} seed={user.id} size={34} /></button>
            {menu && (
              <div className="menu" role="menu">
                <div className="menu-head"><b>{user.name}</b><small>{user.email}</small></div>
                {account.map(([target, Icon, label]) => <button key={target} role="menuitem" onClick={() => { setMenu(false); go(target); }}><Icon size={15} /> {t(label)}</button>)}
                {!inApp && <button role="menuitem" onClick={() => { setMenu(false); go('cart'); }}><ShoppingBag size={15} /> {t('Cart and orders')}</button>}
                <button role="menuitem" onClick={() => { setMenu(false); go('help'); }}><LifeBuoy size={15} /> {t('Help and support')}</button>
                <button role="menuitem" onClick={() => { setMenu(false); signOut(); }}><LogOut size={15} /> {t('Sign out')}</button>
              </div>
            )}
          </div>
        ) : (
          <>
            <button className="btn btn-quiet btn-sm hide-sm" onClick={() => go('signin')}>{t('Sign in')}</button>
            <button className="btn btn-primary btn-sm" onClick={() => go('signup')}>{t('Sign up')}</button>
          </>
        )}
      </div>
    </header>
  );
}
