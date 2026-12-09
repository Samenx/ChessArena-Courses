import React, { useEffect, useRef, useState } from 'react';
import { Bot, CalendarDays, Crown, Gamepad2, LifeBuoy, LogOut, Menu, Moon, Search, ShoppingBag, Sun, UserRound, X } from 'lucide-react';
import { t } from '../i18n.js';
import Avatar from '../ui/Avatar.jsx';
import { pathFor } from './routes.js';

/** Plain clicks navigate inside the app; modified clicks (new tab, new window) keep the browser's behaviour. */
export function inAppClick(event, action) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  action();
}

export default function Nav({ brand, view, go, user, cartCount, dueCount = 0, dark, toggleTheme, language, setLanguage, query, setQuery, signOut, canAuthor }) {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const close = event => { if (!menuRef.current?.contains(event.target)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);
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

  const nav = (target, label, count = 0) => {
    const on = view === target || (target === 'store' && view === 'product') || (target === 'events' && ['event', 'eventNew', 'eventEdit', 'eventManage', 'organizer', 'myEvents'].includes(view));
    return (
      <a href={pathFor({ view: target })} className={`topnav-link is-${target} ${on ? 'is-on' : ''}`} aria-current={on ? 'page' : undefined} onClick={event => inAppClick(event, () => { go(target); setOpen(false); })}>
        {target === 'pricing' ? <span className="pricing-pill"><Crown size={14} aria-hidden="true" />{label}</span> : label}
        {target === 'bots' && <span className="bot-sticker" aria-hidden="true"><Bot size={13} strokeWidth={2.4} /></span>}
        {count > 0 && <span className="nav-count" aria-label={t('{n} due', { n: count })}>{count}</span>}
      </a>
    );
  };
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="icon-btn topbar-menu" onClick={() => setOpen(!open)} aria-label={t('Menu')} aria-expanded={open}>{open ? <X size={20} /> : <Menu size={20} />}</button>
        <a className="brand" href="/" onClick={event => inAppClick(event, () => go('home'))}>
          {brand.logoUrl ? <img src={brand.logoUrl} alt="" /> : <span className="brand-mark" aria-hidden="true">♞</span>}
          <span className="brand-name">{brand.name}</span>
        </a>
        <nav className={`topnav ${open ? 'is-open' : ''}`} aria-label={t('Main')}>
          {nav('bots', t('Chess bots'))}
          {nav('store', t('Courses'))}
          {nav('events', t('Events'))}
          {nav('pricing', t('Pricing'))}
          {nav('library', t('My Library'))}
          {user && nav('review', t('Practice'), dueCount)}
          {user && nav('games', t('My games'))}
          {canAuthor && nav('editor', t('Studio'))}
          {!user && nav('start', t('Get started'))}
          {!user && <button className="topnav-link show-sm" onClick={() => { go('signin'); setOpen(false); }}>{t('Sign in')}</button>}
        </nav>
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
                <button role="menuitem" onClick={() => { setMenu(false); go('account'); }}><UserRound size={15} /> {t('Account settings')}</button>
                <button role="menuitem" onClick={() => { setMenu(false); go('games'); }}><Gamepad2 size={15} /> {t('My games')}</button>
                <button role="menuitem" onClick={() => { setMenu(false); go('myEvents'); }}><CalendarDays size={15} /> {t('My events')}</button>
                <button role="menuitem" onClick={() => { setMenu(false); go('cart'); }}><ShoppingBag size={15} /> {t('Cart and orders')}</button>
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
