import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { t } from '../i18n.js';
import { Dialog } from '../ui/common.jsx';
import { PracticeLock } from './PracticeGame.jsx';
import { BotCrest, botName, useBookBot } from './identity.jsx';

/**
 * The floating button of a book's bot: the bot trained on this book. Everyone sees it when the author
 * turned it on; people without the book get a lock and the way to get the book.
 */
export default function PracticeButton({ book, clientId, onOpen, onUnlock, unlockLabel, placement = 'page' }) {
  const [asking, setAsking] = useState(false);
  const bot = useBookBot(book, clientId);
  if (!book?.practice?.enabled) return null;
  const canPlay = Boolean(book.owned || book.canManage);
  const name = botName(book, bot);
  return (
    <>
      <button
        type="button"
        className={`practice-fab is-${placement} ${canPlay ? '' : 'is-locked'}`}
        onClick={() => (canPlay ? onOpen() : setAsking(true))}
        aria-label={canPlay ? t('Practise the opening against the {name}, trained on this book', { name }) : t('Practise the opening against the {name}, trained on this book (locked)', { name })}
        title={name}
      >
        <BotCrest book={book} size={placement === 'reader' ? 28 : 36} seal={false} />
        <span className="practice-fab-label">
          <small>{t('Trained on this book')}</small>
          <b>{t('Practise the opening')}</b>
        </span>
        {!canPlay && <Lock size={14} className="practice-fab-lock" aria-hidden="true" />}
      </button>
      {asking && (
        <Dialog title={name} onClose={() => setAsking(false)}>
          <PracticeLock book={book} clientId={clientId} unlockLabel={unlockLabel} onUnlock={onUnlock ? () => { setAsking(false); onUnlock(); } : null} onClose={() => setAsking(false)} />
        </Dialog>
      )}
    </>
  );
}
