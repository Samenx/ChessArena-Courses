import React, { useLayoutEffect, useRef } from 'react';
import { t } from '../i18n.js';

export function AutoTextarea({ value, onChange, placeholder, rows = 3, serif = false, dir, id, autoFocus, onBlur, maxLength }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      id={id}
      className={`input textarea ${serif ? 'textarea-serif' : ''}`}
      value={value}
      rows={rows}
      maxLength={maxLength}
      dir={dir}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onBlur={onBlur}
      onChange={event => onChange(event.target.value)}
    />
  );
}

export function BoardTabs({ value, onChange, tabs, aside }) {
  return (
    <div className="board-tabs">
      <div role="tablist">
        {tabs.map(([key, label], index) => (
          <button key={key} role="tab" aria-selected={value === key} className={value === key ? 'is-on' : ''} onClick={() => onChange(key)}>
            <span className="tab-num">{index + 1}</span>{t(label)}
          </button>
        ))}
      </div>
      {aside}
    </div>
  );
}
