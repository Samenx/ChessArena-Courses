import React, { useId } from 'react';
import { BACKGROUNDS, EYE_COLORS, HAIR_COLORS, HEADWEAR_COLORS, SHIRT_COLORS, SKIN, avatarFor, shade } from './avatar.js';

/* Geometry: a 120×120 canvas, head centred on x = 60. Eyes at y 60, brows 50, nose 70, mouth 81. */
const FACES = {
  oval: { rx: 26, d: 'M60,28 C76,28 86,40 86,58 C86,78 75,94 60,94 C45,94 34,78 34,58 C34,40 44,28 60,28 Z' },
  round: { rx: 28, d: 'M60,29 C78,29 88,42 88,61 C88,80 76,93 60,93 C44,93 32,80 32,61 C32,42 42,29 60,29 Z' },
  square: { rx: 27, d: 'M60,28 C78,28 87,36 87,52 L87,70 C87,86 76,93 60,93 C44,93 33,86 33,70 L33,52 C33,36 42,28 60,28 Z' },
  long: { rx: 24, d: 'M60,26 C75,26 84,38 84,58 C84,82 73,96 60,96 C47,96 36,82 36,58 C36,38 45,26 60,26 Z' },
  heart: { rx: 27, d: 'M60,28 C78,28 87,38 87,54 C87,74 72,90 60,94 C48,90 33,74 33,54 C33,38 42,28 60,28 Z' },
};

const CURLS = [[36, 47], [39, 37], [47, 30], [57, 26], [67, 27], [76, 31], [82, 38], [85, 48]];
const HAIR = {
  short: { front: 'M33,58 C30,34 42,23 60,23 C78,23 90,34 87,58 C86,46 82,40 76,37 C68,42 54,42 44,37 C38,41 34,48 33,58 Z' },
  side: { front: 'M33,60 C29,30 46,20 63,21 C80,22 91,34 87,58 C84,44 78,37 70,36 C60,40 48,44 40,48 C37,52 35,56 33,60 Z' },
  buzz: { front: 'M33,54 C33,34 45,25 60,25 C75,25 87,34 87,54 C85,42 75,35 60,35 C45,35 35,42 33,54 Z', opacity: 0.8 },
  curly: { front: 'M34,56 C32,38 44,30 60,30 C76,30 88,38 86,56 C84,46 76,40 60,40 C44,40 36,46 34,56 Z', curls: CURLS },
  wavy: {
    front: 'M32,62 C28,32 44,20 60,20 C78,20 92,32 88,62 C86,52 84,46 80,42 C76,46 70,42 66,38 C62,43 55,43 50,38 C46,43 40,44 37,42 C34,48 33,55 32,62 Z',
    back: 'M30,58 C29,80 33,92 40,97 L80,97 C87,92 91,80 90,58 Z',
  },
  afro: { front: 'M33,56 C33,38 44,32 60,32 C76,32 87,38 87,56 C88,30 76,22 60,22 C44,22 32,30 33,56 Z', backCircle: [60, 47, 38] },
  long: {
    front: 'M33,62 C30,32 44,21 60,21 C76,21 90,32 87,62 C85,48 80,38 62,33 L60,30 L58,33 C40,38 35,48 33,62 Z',
    back: 'M28,56 C26,26 42,17 60,17 C78,17 94,26 92,56 L95,106 C86,110 78,108 74,102 L74,62 L46,62 L46,102 C42,108 34,110 25,106 Z',
  },
  bob: {
    front: 'M33,58 C31,32 44,22 60,22 C76,22 89,32 87,58 C86,50 85,46 84,44 L36,44 C35,48 34,52 33,58 Z',
    back: 'M29,58 C27,28 43,19 60,19 C77,19 93,28 91,58 L92,84 C88,88 82,88 80,84 L80,62 L40,62 L40,84 C38,88 32,88 28,84 Z',
  },
  bun: { front: 'M33,56 C31,34 44,25 60,25 C76,25 89,34 87,56 C84,42 74,36 60,36 C46,36 36,42 33,56 Z', backCircle: [60, 19, 10] },
  ponytail: { front: 'M33,56 C31,34 44,25 60,25 C76,25 89,34 87,56 C84,42 74,36 60,36 C46,36 36,42 33,56 Z', back: 'M78,32 C98,38 101,70 93,92 C88,80 86,60 79,46 Z' },
  mohawk: { front: 'M55,40 C53,24 56,10 60,8 C64,10 67,24 65,40 Z', sides: 'M33,54 C33,34 45,25 60,25 C75,25 87,34 87,54 C85,42 75,35 60,35 C45,35 35,42 33,54 Z' },
  spiky: { front: 'M33,56 L31,40 L39,42 L38,28 L47,33 L50,20 L57,29 L62,17 L66,29 L74,21 L75,33 L84,29 L82,42 L89,41 L87,56 C84,44 74,37 60,37 C46,37 36,44 33,56 Z' },
  bald: {},
};

const INK = '#2a211c';

function Eye({ x, style, eyeColor, skin, right }) {
  const y = 60;
  if (style === 'dots') return <g><ellipse cx={x} cy={y} rx="2.4" ry="2.9" fill={INK} /><circle cx={x + 0.8} cy={y - 1} r="0.7" fill="#fff" /></g>;
  if (style === 'smile' || (style === 'wink' && right)) return <path d={`M${x - 4.5},${y + 1} Q${x},${y - 4} ${x + 4.5},${y + 1}`} stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />;
  const big = style === 'wide';
  const white = big ? 5.4 : 4.3, iris = big ? 3.2 : 2.6;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={white} ry={white + 0.4} fill="#fff" />
      <circle cx={x} cy={y + 0.3} r={iris} fill={eyeColor} />
      <circle cx={x} cy={y + 0.3} r={iris * 0.48} fill="#15110e" />
      <circle cx={x + 0.9} cy={y - 0.8} r="0.75" fill="#fff" />
      {style === 'sleepy' && <><path d={`M${x - 6},${y - 6} H${x + 6} V${y - 0.3} H${x - 6} Z`} fill={skin} /><path d={`M${x - 4.6},${y - 0.3} H${x + 4.6}`} stroke={INK} strokeWidth="1.6" strokeLinecap="round" /></>}
    </g>
  );
}

const BROWS = {
  natural: ['M43,51 Q49,47.5 55,50', 2.4], thick: ['M43,51 Q49,47 55,50', 4], thin: ['M43.5,51 Q49,48 54.5,50', 1.4],
  arched: ['M43,52 Q48,45.5 55,49.5', 2.4], flat: ['M43.5,50 L54.5,50', 2.6], angry: ['M43,48 L55,51.5', 2.8],
};

function Nose({ style, skin }) {
  const line = shade(skin, 0.3);
  const p = { stroke: line, strokeWidth: 1.7, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (style === 'button') return <ellipse cx="60" cy="71" rx="3" ry="2.2" fill={shade(skin, 0.14)} />;
  if (style === 'small') return <path d="M59,66 Q57.5,71 60,72 Q62,72 62.5,71" {...p} />;
  if (style === 'round') return <g><path d="M56.5,70.5 Q60,75 63.5,70.5" {...p} /><circle cx="60" cy="70" r="2.6" fill={shade(skin, 0.1)} /></g>;
  if (style === 'long') return <path d="M60,62 L57.5,71.5 Q60,73.5 62.5,72" {...p} />;
  return <g><path d="M55.5,71 Q57,73.8 60,73.2 Q63,73.8 64.5,71" {...p} /><circle cx="57.6" cy="71.6" r="0.9" fill={line} /><circle cx="62.4" cy="71.6" r="0.9" fill={line} /></g>;
}

function Mouth({ style, skin, clip }) {
  const lip = shade(skin, 0.55);
  const p = { stroke: lip, strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round' };
  if (style === 'grin') {
    const d = 'M52.5,79 Q60,90 67.5,79 Z';
    return <g><clipPath id={clip}><path d={d} /></clipPath><path d={d} fill="#5b2a22" /><rect x="50" y="77" width="20" height="4.2" fill="#fff" clipPath={`url(#${clip})`} /></g>;
  }
  if (style === 'open') return <ellipse cx="60" cy="82" rx="3.8" ry="3.1" fill="#5b2a22" />;
  if (style === 'neutral') return <path d="M55,81.5 L65,81.5" {...p} />;
  if (style === 'smirk') return <path d="M54,82 Q61,83.5 66.5,79" {...p} />;
  if (style === 'serious') return <path d="M54.5,82.5 Q60,80 65.5,82.5" {...p} />;
  return <path d="M53,80 Q60,86.5 67,80" {...p} />;
}

function Beard({ style, color, faceClip }) {
  if (style === 'stubble') return <g clipPath={`url(#${faceClip})`}><path d="M28,70 Q60,60 92,70 L92,104 L28,104 Z" fill={color} opacity="0.25" /></g>;
  // the moustache itself is drawn after the mouth, so it sits on top of it
  if (style === 'goatee') return <path d="M55,86.5 Q60,84.5 65,86.5 Q64,93.5 60,94.5 Q56,93.5 55,86.5 Z" fill={color} />;
  if (style === 'short') return <path d="M33,66 Q34,96 60,97.5 Q86,96 87,66 Q81,89 60,91 Q39,89 33,66 Z" fill={color} />;
  if (style === 'full') return <g fill={color}><path d="M32,60 Q32,101 60,102 Q88,101 88,60 Q86,75 76,77.5 Q68,74.5 60,75.5 Q52,74.5 44,77.5 Q34,75 32,60 Z" /></g>;
  return null;
}

function Glasses({ style }) {
  if (style === 'none') return null;
  const frame = { stroke: '#2a2420', strokeWidth: 1.8, strokeLinejoin: 'round' };
  const lens = style === 'sunglasses' ? { fill: '#1d1a17', fillOpacity: 0.9 } : { fill: '#ffffff', fillOpacity: 0.12 };
  const bridge = <path d="M55.6,59 Q60,56.8 64.4,59" fill="none" {...frame} />;
  if (style === 'round') return <g>{[49, 71].map(x => <circle key={x} cx={x} cy="60" r="6.8" {...frame} {...lens} />)}{bridge}</g>;
  if (style === 'aviator') return <g>{[0, 1].map(i => <path key={i} transform={i ? 'translate(120,0) scale(-1,1)' : undefined} d="M42,54.5 H55.5 C56.5,62 54,67.5 49,67.5 C44,67.5 41.5,62 42,54.5 Z" {...frame} {...lens} />)}{bridge}</g>;
  return <g>{[42, 64].map(x => <rect key={x} x={x} y="54" width="14" height="11.5" rx="2.6" {...frame} {...lens} />)}{bridge}</g>;
}

/**
 * An avatar: a profile photo when `avatar.photo` is set (a bot of a Chess.com player), otherwise a drawn
 * face. `avatar` is the saved config (or null); `seed` gives a stable face when there is none.
 */
export default function Avatar({ avatar, seed, size = 40, title, className = '' }) {
  if (avatar?.photo) {
    return <img className={`face-avatar is-photo ${className}`} src={avatar.photo} width={size} height={size} alt={title || ''} aria-hidden={title ? undefined : true} referrerPolicy="no-referrer" loading="lazy" style={{ borderRadius: '50%', objectFit: 'cover' }} />;
  }
  return <FaceAvatar avatar={avatar} seed={seed} size={size} title={title} className={className} />;
}

function FaceAvatar({ avatar, seed, size, title, className }) {
  const a = avatarFor(avatar, seed);
  const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = n => `av${raw}${n}`;
  const skin = SKIN[a.skin], hair = HAIR_COLORS[a.hairColor], hc = HEADWEAR_COLORS[a.headwearColor];
  const face = FACES[a.face];
  const covered = a.headwear === 'hijab' || a.headwear === 'shemagh';
  const hat = a.headwear === 'cap' || a.headwear === 'beanie';
  const h = HAIR[a.hair] || {};
  const sx = face.rx / 27;
  const hairTransform = `translate(60 0) scale(${sx} 1) translate(-60 0)`;
  const neck = shade(skin, 0.12);
  const cloth = covered ? (a.headwear === 'shemagh' ? '#f2eee6' : hc) : null;
  return (
    <svg className={`face-avatar ${className}`} viewBox="12 14 96 96" width={size} height={size} role="img" aria-label={title || undefined} aria-hidden={title ? undefined : true}>
      <defs>
        <clipPath id={id('c')}><circle cx="60" cy="62" r="48" /></clipPath>
        <clipPath id={id('f')}><path d={face.d} /></clipPath>
        <pattern id={id('p')} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" fill="#f2eee6" /><path d="M0,2.5 H5 M2.5,0 V5" stroke="#b5463f" strokeWidth="0.7" />
        </pattern>
      </defs>
      <g clipPath={`url(#${id('c')})`}>
        <rect width="120" height="120" fill={BACKGROUNDS[a.background]} />
        {/* shoulders and neck */}
        <path d="M12,124 C14,104 35,97 60,97 C85,97 106,104 108,124 Z" fill={SHIRT_COLORS[a.shirt]} />
        <path d="M51,82 L51,97 L60,106 L69,97 L69,82 Z" fill={neck} />
        {/* things behind the head */}
        {covered && <path d="M21,66 C19,26 38,13 60,13 C82,13 101,26 99,66 L106,124 L14,124 Z" fill={a.headwear === 'shemagh' ? `url(#${id('p')})` : cloth} />}
        {!covered && h.back && <path d={h.back} fill={hair} transform={hairTransform} />}
        {!covered && h.backCircle && !hat && <circle cx={h.backCircle[0]} cy={h.backCircle[1]} r={h.backCircle[2]} fill={hair} />}
        {!covered && h.curls && !hat && <g fill={hair} transform={hairTransform}><circle cx="32" cy="58" r="6.5" /><circle cx="88" cy="58" r="6.5" /></g>}
        {/* head */}
        {!covered && <g fill={skin}><ellipse cx={60 - face.rx} cy="62" rx="5" ry="7.5" /><ellipse cx={60 + face.rx} cy="62" rx="5" ry="7.5" /></g>}
        <path d={face.d} fill={skin} />
        {a.extras === 'blush' && <g fill="#e88a7a" opacity="0.35"><ellipse cx="45" cy="72" rx="5" ry="3" /><ellipse cx="75" cy="72" rx="5" ry="3" /></g>}
        {a.extras === 'freckles' && <g fill={shade(skin, 0.32)} opacity="0.7">{[[44, 70], [47.5, 72.5], [42.5, 73.5], [76, 70], [72.5, 72.5], [77.5, 73.5]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="0.9" />)}</g>}
        {a.extras === 'mole' && <circle cx="69" cy="77" r="1.1" fill={shade(skin, 0.5)} />}
        <Beard style={a.beard} color={hair} faceClip={id('f')} />
        <Eye x={49} style={a.eyes} eyeColor={EYE_COLORS[a.eyeColor]} skin={skin} />
        <Eye x={71} style={a.eyes} eyeColor={EYE_COLORS[a.eyeColor]} skin={skin} right />
        {(() => { const [d, w] = BROWS[a.brows]; const p = { d, stroke: covered ? shade(skin, 0.6) : hair, strokeWidth: w, fill: 'none', strokeLinecap: 'round' }; return <g><path {...p} /><path {...p} transform="translate(120,0) scale(-1,1)" /></g>; })()}
        <Nose style={a.nose} skin={skin} />
        <Mouth style={a.mouth} skin={skin} clip={id('m')} />
        {['mustache', 'goatee', 'short', 'full'].includes(a.beard) ? <path d="M51,77.6 Q55,74 60,76 Q65,74 69,77.6 Q65,79.6 60,78.2 Q55,79.6 51,77.6 Z" fill={hair} /> : null}
        {/* things in front of the head */}
        {!covered && !hat && h.sides && <path d={h.sides} fill={hair} opacity="0.35" transform={hairTransform} />}
        {!covered && !hat && h.front && <path d={h.front} fill={hair} opacity={h.opacity || 1} transform={hairTransform} />}
        {!covered && !hat && h.curls && <g fill={hair} transform={hairTransform}>{h.curls.map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="7.5" />)}</g>}
        {covered && <>
          <path d={face.d} fill="none" stroke={a.headwear === 'shemagh' ? '#e7e1d6' : shade(cloth, 0.08)} strokeWidth="5" />
          <path d="M33,54 C33,31 44,23 60,23 C76,23 87,31 87,54 C86,39 76,32 60,32 C44,32 34,39 33,54 Z" fill={a.headwear === 'shemagh' ? `url(#${id('p')})` : cloth} />
          {a.headwear === 'shemagh' && <g fill="none" stroke="#1d1a17" strokeWidth="3.6" strokeLinecap="round"><path d="M29,34 Q60,20 91,34" /><path d="M30,40 Q60,27 90,40" /></g>}
        </>}
        {a.headwear === 'cap' && <g><path d="M31,48 C31,26 44,16 60,16 C76,16 89,26 89,48 Z" fill={hc} /><path d="M27,48 C44,55 76,55 93,48 C88,43.5 32,43.5 27,48 Z" fill={shade(hc, 0.22)} /><circle cx="60" cy="16.5" r="2.4" fill={shade(hc, 0.22)} /></g>}
        {a.headwear === 'beanie' && <g><path d="M30,52 C30,24 44,13 60,13 C76,13 90,24 90,52 Z" fill={hc} /><rect x="28.5" y="43" width="63" height="11" rx="5.5" fill={shade(hc, 0.16)} /><circle cx="60" cy="12" r="6" fill={shade(hc, 0.1)} /></g>}
        <Glasses style={a.glasses} />
      </g>
    </svg>
  );
}
