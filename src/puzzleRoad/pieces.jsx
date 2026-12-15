import React from 'react';
import { t } from '../i18n.js';

/* The five pieces of the road as one-colour shapes (currentColor), like the stamps of a chess diagram. */
const BASE = <path d="M12 39.5h24a1.5 1.5 0 0 1 1.5 1.5v2H10.5v-2a1.5 1.5 0 0 1 1.5-1.5Z" />;
const SHAPES = {
  pawn: <><circle cx="24" cy="14.5" r="6.2" /><path d="M17.5 22h13l-2.6 4.2c.4 5 2.5 8.3 5.1 11.3H15c2.600-3 4.700-6.300 5.100-11.300Z" /></>,
  knight: <path d="M14.500 37.500c0-7.500 8.200-10.300 8.500-16-2.800 1.300-4.600 4.300-8.500 4.500-3.200.2-5-2.600-3.500-5.200 1.600-2.800 3.400-4.200 4.300-7.100.8-2.700 3.300-4.600 6.500-5l1-4.200 4.200 4.100C35 11.200 37.500 19 37 27.500c-.2 3.900-1.400 7-2.500 10Z" />,
  bishop: <><circle cx="24" cy="7" r="2.700" /><path fillRule="evenodd" d="M24 10.500c5.600 4.200 8.500 8.700 8.500 12.800 0 3-1.700 5.200-4.200 6.200l2.700 8H17l2.700-8c-2.500-1-4.200-3.200-4.200-6.200 0-4.100 2.900-8.600 8.500-12.800Zm-1.300 5.900v3.600h-3.600v2.600h3.600v4h2.600v-4h3.600V20h-3.600v-3.600Z" /></>,
  rook: <path d="M13.500 9h5v4h3V9h5v4h3V9h5v9.500l-3.800 2.800v11l2.800 5.200h-19l2.800-5.200v-11l-3.800-2.800Z" />,
  queen: <><circle cx="9.500" cy="14" r="2.500" /><circle cx="17.300" cy="9.500" r="2.500" /><circle cx="24" cy="7.500" r="2.500" /><circle cx="30.700" cy="9.500" r="2.500" /><circle cx="38.500" cy="14" r="2.500" /><path d="m10 17 5.800 9.500L17.300 13l5 12.500L24 11l1.700 14.500 5-12.500 1.500 13.500L38 17l-4 16v4.500H14V33Z" /></>,
};

export function Piece({ id, size = 28, className = '' }) {
  return <svg viewBox="0 0 48 48" width={size} height={size} className={`road-piece ${className}`} fill="currentColor" aria-hidden="true">{SHAPES[id]}{BASE}</svg>;
}

export const pieceName = id => ({ pawn: t('Pawn'), knight: t('Knight'), bishop: t('Bishop'), rook: t('Rook'), queen: t('Queen') })[id];

/** "12 puzzles to knight": how far the next promotion is. */
export function nextText(status) {
  const n = status.toNext;
  if (!status.next) return t('You solved the whole book. You are a queen.');
  return ({
    knight: t('Puzzles left until you are a knight: {n}', { n }),
    bishop: t('Puzzles left until you are a bishop: {n}', { n }),
    rook: t('Puzzles left until you are a rook: {n}', { n }),
    queen: t('Puzzles left until you are a queen: {n}', { n }),
  })[status.next];
}
