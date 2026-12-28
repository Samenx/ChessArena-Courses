import { useEffect, useRef, useState } from 'react';

const SHOW_REPLY = 120; // ms the opponent's move is visible before the premove answers it

/**
 * Holds one premove for a game and plays it when the player's turn comes.
 * - `gameId`: the running game, or null when there is none (a premove never outlives its game).
 * - `color`: the player's side.
 * - `ply`: how many moves the game will have when the player moves next. A take-back or a refused move
 *   changes it, which drops the premove.
 * - `ready`: true when `play(from, to)` may be called. An illegal premove is refused there and forgotten.
 * Returns the `premove` prop for <Board>.
 */
export function usePremove({ gameId, color, ply, ready, play }) {
  const [held, setHeld] = useState(null); // { gameId, ply, from, to }
  const playRef = useRef(play);
  playRef.current = play;
  const valid = Boolean(held) && gameId != null && held.gameId === gameId && held.ply === ply;
  useEffect(() => {
    if (!held) return undefined;
    if (!valid) { setHeld(null); return undefined; }
    if (!ready) return undefined;
    const id = setTimeout(() => { setHeld(null); playRef.current(held.from, held.to); }, SHOW_REPLY);
    return () => clearTimeout(id);
  }, [held, valid, ready]);
  if (gameId == null) return null;
  return {
    color,
    move: valid ? held : null,
    onSet: (from, to) => setHeld({ gameId, ply, from, to }),
    onCancel: () => setHeld(null),
  };
}
