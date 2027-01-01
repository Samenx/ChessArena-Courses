import React from 'react';
import Avatar from '../ui/Avatar.jsx';
import { DEFAULT_AVATAR } from '../ui/avatar.js';

/*
 * The button of each home picture shows what the feature does: a pawn climbs to queen, two people play and you
 * guess how strong they are, a knight hops to its outpost, a real player gets a double, a book opens, a ticket is torn, a class of pawns jumps up in front of its queen. Everything but the label
 * is decoration (home.css, "go-") and hidden from screen readers. Each makes one move when its picture arrives,
 * and again under the mouse.
 */
const Pawn = () => <svg viewBox="0 0 20 24" className="go-pawn"><circle cx="10" cy="6" r="4.4" /><path d="M6.4 10.6h7.2v1.7h-1.7c.2 3.400 1.300 5.200 3 6.700v1.500H5.100V19c1.700-1.500 2.800-3.300 3-6.700H6.400zM3.600 21.300h12.800V24H3.600z" /></svg>;
const Queen = () => <svg viewBox="0 0 20 24" className="go-queen"><path d="M10 1.200a1.700 1.700 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400zM2.600 5.400l3.500 3 1.500-3.700L10 7.600l2.400-2.900 1.500 3.700 3.500-3-2.600 7.700H5.200zM5.800 14h8.400v1.500h-1.300c.2 1.800.8 2.900 2 4v1H5.100v-1c1.200-1.100 1.800-2.200 2-4H5.800zM3.400 21.300h13.200V24H3.400z" /></svg>;

const Knight = () => <svg viewBox="0 0 20 24" className="go-knight"><path d="M4.2 21.2h12.6V24H4.2zM5.6 20c.4-2.900 1.900-4.600 3.700-6.100-1.500-.1-2.900.4-4 1.200L3.600 13.300c1.400-2.600 3.300-4.700 4.200-7.200L7.400 3.400l2.100 1 1.200-2.300 1.400 2.500c3.200 1.500 4.900 4.600 4.900 8.400 0 2.800-.5 5-1.100 7z" /></svg>;

const WHITE = { ...DEFAULT_AVATAR, face: 'square', skin: 3, hair: 'short', hairColor: 1, beard: 'short', brows: 'thick', mouth: 'neutral', shirt: 5 };
const BLACK = { ...DEFAULT_AVATAR, face: 'oval', skin: 1, hair: 'bun', hairColor: 3, eyes: 'round', mouth: 'smirk', shirt: 3 };
const PLAYER = { ...DEFAULT_AVATAR, face: 'oval', skin: 2, hair: 'curly', hairColor: 3, glasses: 'round', mouth: 'smile', shirt: 6 };
const Person = ({ who, name, children }) => <span className={`go-person ${name}`}><Avatar avatar={who} size="100%" />{children}</span>;

const ART = {
  puzzleHome: () => <span className="go-climb"><Pawn /><Queen /></span>,
  // two people at the board; nobody has told you their rating
  guess: () => <><Person who={WHITE} name="go-left"><b>?</b></Person><Person who={BLACK} name="go-right"><b>?</b></Person><span className="go-game"><Pawn /><Pawn /></span><span className="go-table" /></>,
  // a bot here is a person's double: the same face, the same chess
  // the quiet move: a knight hops along a brass arc onto its outpost, and the verdict appears
  evaluate: () => <><span className="go-slab" /><svg className="go-route" viewBox="0 0 70 30" preserveAspectRatio="none"><path d="M2 29 Q34 -12 66 27" pathLength="1" /></svg><span className="go-hop"><Knight /></span><b className="go-verdict" dir="ltr">±</b></>,
  bots: () => <><Person who={PLAYER} name="go-double" /><Person who={PLAYER} name="go-real" /><span className="go-table" /></>,
  store: () => <><span className="go-page" /><span className="go-cover" /><span className="go-ribbon" /></>,
  events: () => <><span className="go-ticket" /><span className="go-stub"><b>e4</b></span></>,
  teach: () => <><span className="go-class"><Queen /><Pawn /><Pawn /><Pawn /></span><span className="go-table" /></>,
};

export default function HeroAction({ view, label, href, onClick }) {
  return (
    <a className={`go go-${view}`} href={href} onClick={onClick}>
      <span className="go-art" aria-hidden="true">{ART[view]()}</span>
      <span className="go-label">{label}</span>
    </a>
  );
}
