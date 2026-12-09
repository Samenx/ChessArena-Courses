import React from 'react';

/*
 * Small cartoon stickers for chess events: one per kind of event, per format, per way of joining,
 * and for the moments of the process (registered, waitlist, sent for review, nothing found).
 * Thick ink outline, flat fills. They hold still until something calls them: hovering a card,
 * choosing them in the form, or a moment playing once (see events.css, "Stickers").
 */

const line = { fill: 'none' };

function Svg({ children, label, className = '' }) {
  return (
    <svg
      className={`ev-ill ${className}`} viewBox="0 0 64 64" width="64" height="64"
      stroke="var(--ill-line)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round"
      role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : 'true'}
    >
      {children}
    </svg>
  );
}

const Spark = ({ x, y, s = 1, className = 'a-twinkle' }) => (
  <path className={className} style={{ transformOrigin: `${x}px ${y}px` }} fill="var(--ill-gold)" strokeWidth="1.6"
    d={`M${x} ${y - 5 * s} Q${x + 1 * s} ${y - 1 * s} ${x + 5 * s} ${y} Q${x + 1 * s} ${y + 1 * s} ${x} ${y + 5 * s} Q${x - 1 * s} ${y + 1 * s} ${x - 5 * s} ${y} Q${x - 1 * s} ${y - 1 * s} ${x} ${y - 5 * s} Z`} />
);

const Face = ({ x, y, smile = true }) => (
  <g strokeWidth="1.8">
    <circle cx={x - 3} cy={y} r="0.9" fill="var(--ill-line)" />
    <circle cx={x + 3} cy={y} r="0.9" fill="var(--ill-line)" />
    {smile && <path {...line} d={`M${x - 2.2} ${y + 2.8} Q${x} ${y + 4.6} ${x + 2.2} ${y + 2.8}`} />}
  </g>
);

/** A pawn with a face: the cast of the stickers. */
const Pawn = ({ x, y, fill = 'var(--ill-green)', className = '' }) => (
  <g className={className} style={{ transformOrigin: `${x}px ${y + 16}px` }}>
    <path fill={fill} d={`M${x - 9} ${y + 16} C${x - 9} ${y + 8} ${x - 5} ${y + 4} ${x} ${y + 4} C${x + 5} ${y + 4} ${x + 9} ${y + 8} ${x + 9} ${y + 16} Z`} />
    <circle cx={x} cy={y} r="6.5" fill="var(--ill-cream)" />
    <Face x={x} y={y} />
  </g>
);

const Knight = ({ className = '', fill = 'var(--ill-gold)' }) => (
  <g className={className} style={{ transformOrigin: '32px 40px' }}>
    <path fill={fill} d="M25 40 H40 L39 35 C39 31 41 28 41 24 C41 18 37 14 32 14 L30 10 L28.5 14.5 C25.5 15.5 22.5 18.5 21.5 22.5 L20.5 26 C20.5 28.5 23 29.5 25 28 L28 26 C28 30 25 33.5 25 40 Z" />
    <circle cx="32.5" cy="19.5" r="1.1" fill="var(--ill-line)" stroke="none" />
  </g>
);

// ---------------------------------------------------------------- kinds of event

function Tournament() {
  return (
    <>
      <g className="a-bounce" style={{ transformOrigin: '32px 54px' }}>
        <path {...line} d="M20 17 C11 17 11 29 21 29" />
        <path {...line} d="M44 17 C53 17 53 29 43 29" />
        <path fill="var(--ill-gold)" d="M19 13 H45 V24 C45 32 39 38 32 38 C25 38 19 32 19 24 Z" />
        <path fill="none" stroke="#fff" strokeOpacity="0.7" d="M24 17 V24 C24 27 25.5 29.5 27.5 31" />
        <rect x="29" y="38" width="6" height="6" fill="var(--ill-gold)" />
        <rect x="22" y="44" width="20" height="8" rx="2" fill="var(--ill-wood)" />
        <path fill="var(--ill-cream)" strokeWidth="1.6" d="M32 18.5 L33.8 22.4 L38 22.8 L34.8 25.6 L35.8 29.8 L32 27.6 L28.2 29.8 L29.2 25.6 L26 22.8 L30.2 22.4 Z" />
      </g>
      <Spark x={10} y={11} />
      <Spark x={55} y={9} s={0.8} className="a-twinkle a-late" />
    </>
  );
}

function Simul() {
  const board = (x, y, r) => (
    <g transform={`rotate(${r} ${x + 6} ${y + 6})`}>
      <rect x={x} y={y} width="12" height="12" rx="1.5" fill="var(--ill-cream)" />
      <path fill="var(--ill-green)" strokeWidth="0" d={`M${x + 1.2} ${y + 1.2} h4.8 v4.8 h-4.8 Z M${x + 6} ${y + 6} h4.8 v4.8 h-4.8 Z`} />
    </g>
  );
  return (
    <>
      {board(5, 14, -10)}
      {board(26, 6, 0)}
      {board(47, 14, 10)}
      <g className="a-stroll"><Pawn x={32} y={38} fill="var(--ill-plum)" /></g>
      <path {...line} strokeWidth="2" d="M8 58 H56" />
    </>
  );
}

function Workshop() {
  return (
    <>
      <path {...line} d="M20 56 L26 36 M44 56 L38 36 M32 56 V40" />
      <rect x="10" y="7" width="44" height="31" rx="3" fill="var(--ill-green)" />
      <path fill="var(--ill-cream)" fillOpacity="0.35" strokeWidth="0" d="M14 11 h9 v8 h-9 Z M32 11 h9 v8 h-9 Z M23 19 h9 v8 h-9 Z M41 19 h9 v8 h-9 Z M14 27 h9 v8 h-9 Z M32 27 h9 v8 h-9 Z" />
      <path className="a-draw" fill="none" stroke="var(--ill-gold)" strokeWidth="3.2" pathLength="1" d="M17 31 Q26 13 45 15" />
      <path className="a-draw-head" fill="none" stroke="var(--ill-gold)" strokeWidth="3.2" d="M40 11.5 L45.5 15 L40.5 19.5" />
    </>
  );
}

function Camp() {
  return (
    <>
      <circle cx="12" cy="13" r="5" fill="var(--ill-gold)" className="a-twinkle a-slow" style={{ transformOrigin: '12px 13px' }} />
      <path {...line} d="M32 20 V5" />
      <path className="a-wave" fill="var(--ill-rose)" style={{ transformOrigin: '32px 8px' }} d="M32 5 C36 4 39 7 44 6 V12 C39 13 36 10 32 11 Z" />
      <path fill="var(--ill-sky)" d="M7 54 L32 18 L57 54 Z" />
      <path fill="#2f5d73" d="M25 54 L32 36 L39 54 Z" />
      <path {...line} strokeWidth="2" d="M4 56 H60" />
    </>
  );
}

function Meetup() {
  const steam = (x, delay) => <path className={`a-steam ${delay}`} {...line} strokeWidth="2" stroke="var(--ill-line)" strokeOpacity="0.55" d={`M${x} 26 C${x - 3} 22 ${x + 3} 19 ${x} 14`} />;
  return (
    <>
      {steam(16, '')}{steam(22, 'a-late')}{steam(42, 'a-late')}{steam(48, '')}
      <g className="a-clink-l" style={{ transformOrigin: '19px 52px' }}>
        <path {...line} d="M28 35 C34 35 34 43 28 43" />
        <path fill="var(--ill-cream)" d="M9 30 H29 V44 C29 50 25 53 19 53 C13 53 9 50 9 44 Z" />
        <Face x={19} y={39} />
      </g>
      <g className="a-clink-r" style={{ transformOrigin: '45px 52px' }}>
        <path {...line} d="M36 35 C30 35 30 43 36 43" />
        <path fill="var(--ill-rose)" d="M35 30 H55 V44 C55 50 51 53 45 53 C39 53 35 50 35 44 Z" />
        <Face x={45} y={39} />
      </g>
    </>
  );
}

function OnlineArena() {
  return (
    <>
      <path className="a-signal" {...line} strokeWidth="2" d="M48 9 Q53 12 53 18 M51 5 Q58 10 58 18" />
      <rect x="11" y="20" width="42" height="28" rx="3" fill="var(--ill-grey)" />
      <rect x="15" y="24" width="34" height="20" rx="1.5" fill="var(--ill-sky)" />
      <g transform="translate(0 2) scale(1)"><Knight className="a-hop" /></g>
      <path fill="var(--ill-grey)" d="M5 48 H59 L55 54 H9 Z" />
    </>
  );
}

// ---------------------------------------------------------------- formats and ways to join

function InPerson() {
  return (
    <>
      <rect x="10" y="30" width="44" height="6" rx="2" fill="var(--ill-wood)" />
      <path {...line} d="M15 36 V56 M49 36 V56" />
      <rect x="20" y="22" width="24" height="8" rx="1.5" fill="var(--ill-cream)" />
      <path fill="var(--ill-green)" strokeWidth="0" d="M21.2 23.2 h5.4 v5.6 h-5.4 Z M32 23.2 h5.4 v5.6 h-5.4 Z" />
      <g className="a-bounce" style={{ transformOrigin: '32px 22px' }}><path fill="var(--ill-gold)" d="M27 22 C27 17 29 15 32 15 C35 15 37 17 37 22 Z" /><circle cx="32" cy="12" r="3.6" fill="var(--ill-gold)" /></g>
    </>
  );
}

function Hybrid() {
  return (
    <>
      <rect x="4" y="36" width="26" height="5" rx="2" fill="var(--ill-wood)" />
      <path {...line} d="M8 41 V56 M26 41 V56" />
      <rect x="9" y="29" width="16" height="7" rx="1.5" fill="var(--ill-cream)" />
      <rect x="35" y="26" width="25" height="17" rx="2.5" fill="var(--ill-grey)" />
      <rect x="38" y="29" width="19" height="11" rx="1" fill="var(--ill-sky)" />
      <path fill="var(--ill-grey)" d="M32 43 H63 L60 47 H35 Z" />
      <path className="a-signal" {...line} strokeWidth="2" strokeDasharray="2 4" d="M24 22 Q32 10 44 20" />
    </>
  );
}

function Ticket({ check = true }) {
  return (
    <g className="a-pop" style={{ transformOrigin: '32px 34px' }}>
      <path fill="var(--ill-gold)" transform="rotate(-8 32 34)" d="M8 22 H56 V29 C53 29 51 31 51 34 C51 37 53 39 56 39 V46 H8 V39 C11 39 13 37 13 34 C13 31 11 29 8 29 Z" />
      <path {...line} transform="rotate(-8 32 34)" strokeDasharray="2 3" strokeWidth="1.6" d="M40 24 V44" />
      {check && <path className="a-draw" {...line} pathLength="1" transform="rotate(-8 32 34)" stroke="var(--ill-line)" strokeWidth="3" d="M19 34 L24 39 L33 28" />}
    </g>
  );
}

function ExternalLink() {
  return (
    <>
      <g className="a-tug-l" style={{ transformOrigin: '24px 38px' }}>
        <rect x="8" y="30" width="26" height="15" rx="7.5" fill="var(--ill-sky)" transform="rotate(-30 21 37)" />
      </g>
      <g className="a-tug-r" style={{ transformOrigin: '40px 26px' }}>
        <rect x="30" y="19" width="26" height="15" rx="7.5" fill="var(--ill-rose)" transform="rotate(-30 43 26)" />
      </g>
      <path {...line} strokeWidth="2.6" d="M25 39 L39 25" />
    </>
  );
}

/** Two speech bubbles: someone asks, the organizer is typing back. */
function Contact() {
  return (
    <>
      <g className="a-bounce" style={{ transformOrigin: '24px 40px' }}>
        <path fill="var(--ill-sky)" d="M8 14 H36 C39 14 41 16 41 19 V31 C41 34 39 36 36 36 H18 L11 42 V36 H8 C5 36 3 34 3 31 V19 C3 16 5 14 8 14 Z" />
        <Face x={22} y={24} />
      </g>
      <path fill="var(--ill-green)" d="M30 30 H56 C59 30 61 32 61 35 V47 C61 50 59 52 56 52 H54 V58 L47 52 H30 C27 52 25 50 25 47 V35 C25 32 27 30 30 30 Z" />
      <circle className="a-signal" cx="35" cy="41" r="2.2" fill="#fff" strokeWidth="1.4" />
      <circle className="a-signal a-late" cx="43" cy="41" r="2.2" fill="#fff" strokeWidth="1.4" />
      <circle className="a-signal a-slow" cx="51" cy="41" r="2.2" fill="#fff" strokeWidth="1.4" />
    </>
  );
}

function OpenDoor() {
  return (
    <>
      <rect x="16" y="8" width="32" height="48" rx="2" fill="#2f5d73" />
      <path className="a-door" fill="var(--ill-wood)" style={{ transformOrigin: '16px 32px' }} d="M16 8 L36 13 V51 L16 56 Z" />
      <circle cx="32" cy="33" r="1.6" fill="var(--ill-gold)" />
      <path {...line} strokeWidth="2" d="M6 56 H58" />
      <Spark x={54} y={14} s={0.8} />
    </>
  );
}

// ---------------------------------------------------------------- moments

function Registered() {
  return (
    <>
      {[[10, 10, 'var(--ill-rose)', 20], [54, 12, 'var(--ill-sky)', -25], [8, 46, 'var(--ill-green)', 40], [56, 50, 'var(--ill-plum)', -10], [32, 6, 'var(--ill-gold)', 15]].map(([x, y, fill, r], i) => (
        <rect key={i} className={`a-confetti a-c${i}`} x={x - 2.5} y={y - 1.5} width="5" height="3" rx="0.8" fill={fill} strokeWidth="1.2" transform={`rotate(${r} ${x} ${y})`} style={{ transformOrigin: `${x}px ${y}px` }} />
      ))}
      <Ticket />
    </>
  );
}

function Waitlist() {
  return (
    <>
      <g className="a-flip" style={{ transformOrigin: '32px 32px' }}>
        <path {...line} strokeWidth="3" d="M18 8 H46 M18 56 H46" />
        <path fill="var(--ill-cream)" d="M21 9 C21 22 30 26 30 32 C30 38 21 42 21 55 H43 C43 42 34 38 34 32 C34 26 43 22 43 9 Z" />
        <path fill="var(--ill-gold)" strokeWidth="0" d="M25 18 H39 C37 23 33 26 32 29 C31 26 27 23 25 18 Z M23.5 54 C24.5 47 28 44 32 43 C36 44 39.5 47 40.5 54 Z" />
        <path className="a-sand" {...line} stroke="var(--ill-gold)" strokeWidth="1.6" d="M32 31 V43" />
      </g>
    </>
  );
}

function Review() {
  return (
    <>
      <g className="a-fly" style={{ transformOrigin: '32px 36px' }}>
        <rect x="9" y="20" width="46" height="32" rx="3" fill="var(--ill-cream)" />
        <path {...line} d="M10 22 L32 39 L54 22" />
        <circle cx="32" cy="39" r="6" fill="var(--ill-rose)" />
        <path {...line} strokeWidth="2" stroke="#fff" d="M29.4 39 L31.4 41 L34.8 37.2" />
      </g>
      <path className="a-speed" {...line} strokeWidth="2" strokeOpacity="0.5" d="M3 28 H8 M1 36 H6 M4 44 H8" />
      <Spark x={57} y={12} s={0.8} />
    </>
  );
}

function NothingFound() {
  return (
    <>
      <Pawn x={26} y={34} fill="var(--ill-sky)" />
      <path {...line} strokeWidth="2" d="M10 52 H44" />
      <g className="a-search" style={{ transformOrigin: '44px 26px' }}>
        <path {...line} strokeWidth="5" stroke="var(--ill-wood)" d="M51 33 L58 40" />
        <circle cx="44" cy="26" r="10" fill="#fff" fillOpacity="0.6" />
        <path fill="none" stroke="#fff" strokeWidth="2" d="M39 22 Q41 19 44.5 19" />
      </g>
    </>
  );
}

const ART = {
  tournament: Tournament, simul: Simul, workshop: Workshop, camp: Camp, meetup: Meetup, 'online-arena': OnlineArena,
  in_person: InPerson, online: OnlineArena, hybrid: Hybrid,
  register: () => <Ticket check={false} />, external: ExternalLink, contact: Contact, none: OpenDoor,
  registered: Registered, waitlisted: Waitlist, review: Review, empty: NothingFound,
};

/**
 * A sticker. `name`: a kind of event, a format (in_person, online, hybrid), a way of joining
 * (register, external, contact, none) or a moment (registered, waitlisted, review, empty).
 * `play`: 'hover' (moves while its card is hovered or chosen), 'once' (plays when it appears) or 'loop'.
 */
export default function Sticker({ name, size = 56, play = 'hover', label, className = '', tilt = true }) {
  const Art = ART[name] || Tournament;
  return (
    <span className={`ev-sticker is-${play} ${tilt ? 'is-tilted' : ''} ${className}`} style={{ '--sticker': `${size}px` }}>
      <Svg label={label} className={`ev-ill-${name}`}><Art /></Svg>
    </span>
  );
}
