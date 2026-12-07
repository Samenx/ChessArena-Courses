import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { t } from '../i18n.js';
import { Dialog } from '../ui/common.jsx';
import { PracticeLock } from './PracticeGame.jsx';

/**
 * The floating "practise against the computer" button of an opening book. Everyone sees it when the
 * author turned the computer on; people without the book get a lock and the way to get the book.
 */
export default function PracticeButton({ book, onOpen, onUnlock, unlockLabel, placement = 'page' }) {
  const [asking, setAsking] = useState(false);
  if (!book?.practice?.enabled) return null;
  const canPlay = Boolean(book.owned || book.canManage);
  return (
    <>
      <button
        type="button"
        className={`practice-fab is-${placement} ${canPlay ? '' : 'is-locked'}`}
        onClick={() => (canPlay ? onOpen() : setAsking(true))}
        aria-label={canPlay ? t('Practise the opening against the computer') : t('Practise the opening against the computer (locked)')}
      >
        <span className="practice-fab-icon" aria-hidden="true">♞</span>
        <span className="practice-fab-label">{t('Practise vs computer')}</span>
        {!canPlay && <Lock size={14} className="practice-fab-lock" aria-hidden="true" />}
      </button>
      {asking && (
        <Dialog title={t('Practise the opening')} onClose={() => setAsking(false)}>
          <PracticeLock book={book} unlockLabel={unlockLabel} onUnlock={onUnlock ? () => { setAsking(false); onUnlock(); } : null} onClose={() => setAsking(false)} />
        </Dialog>
      )}
    </>
  );
}
