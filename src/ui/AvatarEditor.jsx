import React, { useState } from 'react';
import { Dice5, RotateCcw } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { Dialog } from './common.jsx';
import { BACKGROUNDS, EYE_COLORS, HAIR_COLORS, HEADWEAR_COLORS, OPTIONS, SHIRT_COLORS, SKIN, avatarFor, randomAvatar } from './avatar.js';
import { t } from '../i18n.js';

/* Each tab: which option list it edits, and which colour rows sit under it. */
const TABS = [
  { key: 'face', label: 'Face', option: 'face', colors: [['skin', 'Skin tone', SKIN]] },
  { key: 'hair', label: 'Hair', option: 'hair', colors: [['hairColor', 'Hair colour', HAIR_COLORS]] },
  { key: 'eyes', label: 'Eyes', option: 'eyes', colors: [['eyeColor', 'Eye colour', EYE_COLORS]] },
  { key: 'brows', label: 'Eyebrows', option: 'brows', colors: [['hairColor', 'Colour', HAIR_COLORS]] },
  { key: 'nose', label: 'Nose', option: 'nose' },
  { key: 'mouth', label: 'Mouth', option: 'mouth' },
  { key: 'beard', label: 'Beard', option: 'beard', colors: [['hairColor', 'Colour', HAIR_COLORS]] },
  { key: 'glasses', label: 'Glasses', option: 'glasses' },
  { key: 'headwear', label: 'Headwear', option: 'headwear', colors: [['headwearColor', 'Colour', HEADWEAR_COLORS]] },
  { key: 'extras', label: 'Details', option: 'extras' },
  { key: 'style', label: 'Background', colors: [['background', 'Background', BACKGROUNDS], ['shirt', 'Top', SHIRT_COLORS]] },
];

const NAMES = {
  oval: 'Oval', round: 'Round', square: 'Square', long: 'Long', heart: 'Heart',
  short: 'Short', side: 'Side part', buzz: 'Buzz cut', curly: 'Curly', wavy: 'Wavy', afro: 'Afro', long_hair: 'Long', bob: 'Bob', bun: 'Bun', ponytail: 'Ponytail', mohawk: 'Mohawk', spiky: 'Spiky', bald: 'Bald',
  dots: 'Dots', smile: 'Smiling', wide: 'Wide', sleepy: 'Sleepy', wink: 'Wink',
  natural: 'Natural', thick: 'Thick', thin: 'Thin', arched: 'Arched', flat: 'Straight', angry: 'Frowning',
  button: 'Button', small: 'Small', wide_nose: 'Wide',
  grin: 'Big smile', neutral: 'Neutral', smirk: 'Smirk', open: 'Surprised', serious: 'Serious',
  none: 'None', stubble: 'Stubble', mustache: 'Moustache', goatee: 'Goatee', short_beard: 'Short beard', full: 'Full beard',
  aviator: 'Aviator', sunglasses: 'Sunglasses', round_glasses: 'Round', square_glasses: 'Square',
  hijab: 'Hijab', shemagh: 'Shemagh', cap: 'Cap', beanie: 'Beanie',
  freckles: 'Freckles', blush: 'Blush', mole: 'Beauty mark',
};
const nameOf = (option, value) => {
  const special = { hair: { long: 'long_hair' }, nose: { wide: 'wide_nose', round: 'round', long: 'long' }, beard: { short: 'short_beard' }, glasses: { round: 'round_glasses', square: 'square_glasses' } };
  return NAMES[special[option]?.[value] || value] || value;
};

/** Build a face. `value` is the saved avatar (or null), `seed` the id used for the default face. */
export default function AvatarEditor({ value, seed, title, onSave, onClose, busy = false }) {
  const [draft, setDraft] = useState(() => avatarFor(value, seed));
  const [tab, setTab] = useState('face');
  const current = TABS.find(x => x.key === tab);
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  return (
    <Dialog wide title={title || t('Edit avatar')} onClose={onClose} footer={<>
      <button className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button>
      <button className="btn btn-primary" disabled={busy} onClick={() => onSave(draft)}>{t('Save avatar')}</button>
    </>}>
      <div className="avatar-editor">
        <div className="avatar-editor-preview">
          <Avatar avatar={draft} size={176} />
          <div className="inline-form">
            <button className="btn btn-sm" onClick={() => setDraft(randomAvatar())}><Dice5 size={14} /> {t('Random')}</button>
            <button className="btn btn-sm btn-quiet" onClick={() => setDraft(avatarFor(value, seed))}><RotateCcw size={14} /> {t('Undo changes')}</button>
          </div>
        </div>
        <div className="avatar-editor-controls">
          <div className="avatar-tabs" role="tablist" aria-label={t('Face parts')}>
            {TABS.map(x => <button key={x.key} role="tab" aria-selected={tab === x.key} className={tab === x.key ? 'is-on' : ''} onClick={() => setTab(x.key)}>{t(x.label)}</button>)}
          </div>
          {current.option && (
            <div className="avatar-options" role="radiogroup" aria-label={t(current.label)}>
              {OPTIONS[current.option].map(v => {
                const label = t(nameOf(current.option, v));
                const on = draft[current.option] === v;
                return (
                  <button key={v} role="radio" aria-checked={on} className={`avatar-option ${on ? 'is-on' : ''}`} onClick={() => set({ [current.option]: v })} title={label}>
                    <Avatar avatar={{ ...draft, [current.option]: v }} size={64} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}
          {(current.colors || []).map(([field, label, list]) => (
            <div key={field} className="avatar-colors">
              <span className="field-label">{t(label)}</span>
              <div className="swatches" role="radiogroup" aria-label={t(label)}>
                {list.map((color, i) => <button key={color} role="radio" aria-checked={draft[field] === i} aria-label={`${t(label)} ${i + 1}`} className={`swatch ${draft[field] === i ? 'is-on' : ''}`} style={{ background: color }} onClick={() => set({ [field]: i })} />)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
