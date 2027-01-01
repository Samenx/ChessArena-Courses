import React from 'react';

/* The page's own graphics: one flat set of pieces and one poster per idea. Solid colours only, no light or shade.
 * Ivory is the learner, ink the opponent, brass the idea itself. */
const IVORY = '#efe8d8', INK = '#171613';
/** The colours a category can have: its field and a deeper tone of it. */
export const PALETTE = {
  red: ['#8f3a2b', '#742b1f'], green: ['#2f6149', '#244d39'], plum: ['#65435f', '#4e324a'], gold: ['#bd8a33', '#a07226'],
  blue: ['#4c6675', '#3b515e'], teal: ['#1f6a70', '#175258'], clay: ['#a9603a', '#8b4c2c'], stone: ['#77705f', '#5f594b'],
};
// posters are drawn in these; each one is given its category's colours where it is shown
const BRASS = 'var(--art-brass, #d9a441)', FIELD = 'var(--art-field)', DEEP = 'var(--art-deep)';
const paint = color => { const [field, deep] = PALETTE[color] || PALETTE.green; return { '--art-field': field, '--art-deep': deep, '--art-brass': color === 'gold' ? '#f3d88f' : '#d9a441', background: field }; };

/* Each piece stands on y 0, centred on x 0. The king is 107 tall. */
const FOOT = 'M-30 0V-6Q-30 -10 -26 -10H26Q30 -10 30 -6V0Z';
const stem = (neck, top) => `M-23 -13H23C21 -26 ${neck + 2} -30 ${neck} ${top}H${-neck}C${-neck - 2} -30 -21 -26 -23 -13Z`;
const ball = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SHAPES = {
  pawn: [FOOT, stem(7, -44), ball(0, -55, 15)],
  rook: [FOOT, stem(14, -51), 'M-21 -54H21V-82H11.5V-74H5V-82H-5V-74H-11.5V-82H-21Z'],
  knight: [FOOT, 'M23 -13C29 -42 27 -74 3 -85L-1 -96L-9 -84C-19 -79 -23 -70 -34 -57C-38 -51 -35 -43 -28 -42L-20 -44C-13 -51 -7 -50 -2 -52C0 -40 -21 -35 -22 -13ZM-14 -71a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z'],
  bishop: [FOOT, stem(7, -45), 'M0 -89C14 -78 19 -68 17 -58C15 -50 9 -48 0 -48C-9 -48 -15 -50 -17 -58C-19 -68 -14 -78 0 -89ZM1 -63L10 -77L6.5 -80L-2.5 -65Z', ball(0, -92, 4.5)],
  queen: [FOOT, stem(8, -57), 'M-13 -60H13L25 -88L12 -76L8.5 -95L0 -77L-8.5 -95L-12 -76L-25 -88Z', ball(-26, -90, 3.6), ball(-9, -97, 3.6), ball(9, -97, 3.6), ball(26, -90, 3.6)],
  king: [FOOT, stem(8, -57), 'M-13 -60H13L21 -87Q0 -97 -21 -87Z', ball(0, -100, 6.5)],
};

/** One piece, placed inside another drawing. */
export const P = ({ is, x = 200, y = 300, s = 2, turn = 0, flip = false, fill = INK, ...rest }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${flip ? -s : s} ${s})`} fill={fill} {...rest}>{SHAPES[is].map(d => <path key={d} d={d} fillRule="evenodd" />)}</g>
);

/** One piece on its own, in the colour of the text around it. */
export const Piece = ({ name, className = '' }) => (
  <svg className={`pz-piece ${className}`} viewBox="-34 -108 68 108" aria-hidden="true"><P is={name} x={0} y={0} s={1} fill="currentColor" /></svg>
);

/** A small piece in a line of text, in place of the chess letters of the device's font: those can have a cross. */
export const PieceSign = ({ name }) => <svg viewBox="-36 -110 72 112" aria-hidden="true" style={{ display: 'inline-block', height: '1em', width: 'auto', verticalAlign: '-0.12em' }}><P is={name} x={0} y={0} s={1} fill="currentColor" /></svg>;

const line = (d, width = 10, stroke = BRASS, rest) => <path d={d} fill="none" stroke={stroke} strokeWidth={width} {...rest} />;
/** Wedges opening from one point, in the field's deeper tone. */
const burst = (cx, cy, fill, n = 12, r = 480) => (
  <path fill={fill} d={Array.from({ length: n }, (_, i) => [i, i + 0.5].map(k => (k / n) * Math.PI * 2 + 0.13).map(k => `${(cx + r * Math.cos(k)).toFixed(1)} ${(cy + r * Math.sin(k)).toFixed(1)}`)).map(([from, to]) => `M${cx} ${cy}L${from}L${to}Z`).join('')} />
);
const CROWN = 'M-13 0H13L25 -28L12 -16L8.5 -35L0 -17L-8.5 -35L-12 -16L-25 -28Z';
/** A piece with a thin edge in the field's colour, so that it reads in front of another one. */
const Front = ({ edge, ...rest }) => <P {...rest} stroke={edge} strokeWidth="3.4" paintOrder="stroke" />;

/** The queen given away: cut through, the halves apart. */
function Sliced() {
  const id = React.useId();
  return (
    <>
      {burst(200, 214, DEEP)}
      <clipPath id={`${id}a`}><path d="M0 0H400V172L0 252Z" /></clipPath><clipPath id={`${id}b`}><path d="M0 252L400 172V320H0Z" /></clipPath>
      <g transform="translate(40 -14)"><g clipPath={`url(#${id}a)`}><P is="queen" s={2.75} y={306} fill={IVORY} /></g></g>
      <g transform="translate(-18 4)"><g clipPath={`url(#${id}b)`}><P is="queen" s={2.75} y={306} fill={IVORY} /></g></g>
    </>
  );
}

const STRIPS = [['pawn', 'blue', IVORY], ['knight', 'red', IVORY], ['queen', 'green', INK], ['bishop', 'gold', IVORY], ['rook', 'red', INK], ['king', 'blue', BRASS]];
const strips = (list, width) => list.map(([is, color, fill], i) => (
  <svg key={is} x={i * width} width={width} height="320" viewBox={`0 0 ${width} 320`}><path d={`M0 0H${width}V320H0Z`} fill={PALETTE[color][0]} /><circle cx={width / 2} cy="320" r={width * 0.86} fill={PALETTE[color][1]} /><P is={is} s={2.65} x={width / 2 + (is === 'knight' ? 8 : 0)} y={304} fill={fill} /></svg>
));

const POSTERS = {
  mate1: () => <>{burst(232, 160, DEEP)}<P is="king" s={3} x={40} y={200} turn={78} /></>,
  mate2: () => <><circle cx="200" cy="160" r="112" fill={DEEP} /><P is="king" s={1.75} y={254} /><P is="rook" s={3.1} x={-104} y={160} turn={90} fill={IVORY} /><P is="rook" s={3.1} x={504} y={160} turn={-90} fill={IVORY} /></>,
  mate3: () => <>{[[232, DEEP], [186, IVORY], [152, FIELD], [124, IVORY], [94, FIELD], [70, BRASS]].map(([r, fill]) => <circle key={r} cx="200" cy="160" r={r} fill={fill} />)}<P is="king" s={1.02} y={215} /></>,
  backrank: () => <><path d="M0 0H400V84H0Z" fill={DEEP} /><path d="M0 84H400V120H0Z" fill={IVORY} /><svg width="400" height="171" viewBox="0 0 400 171"><P is="king" s={2.5} y={320} /></svg>{[66, 200, 334].map(x => <Front key={x} edge={FIELD} is="pawn" s={2.2} x={x} y={334} />)}</>,
  fork: () => <><path d="M206 190L-50 10V-40H156ZM206 190L244 -40H450V10Z" fill={BRASS} /><circle cx="183" cy="173" r="10" fill={FIELD} /><path d="M0 262H400V320H0Z" fill={DEEP} /><P is="king" s={1.1} x={78} y={128} /><P is="rook" s={1.2} x={326} y={118} /><Front edge={FIELD} is="knight" s={2.2} x={206} y={326} fill={IVORY} /></>,
  pin: () => <><path d="M0 262H400V320H0Z" fill={DEEP} /><P is="king" s={2.6} x={282} y={304} /><Front edge={FIELD} is="knight" s={2.45} x={150} y={304} />{line('M62 44L166 204', 9)}<circle cx="60" cy="42" r="34" fill={BRASS} /></>,
  skewer: () => <><path d="M0 262H400V320H0Z" fill={DEEP} />{line('M40 208H352', 12)}<P is="queen" s={2.35} x={124} y={290} /><P is="rook" s={2.35} x={262} y={290} />{line('M124 208H190M262 208H352', 12)}<path d="M4 208L48 190V226Z" fill={BRASS} /><circle cx="370" cy="208" r="17" fill="none" stroke={BRASS} strokeWidth="10" /></>,
  discovered: () => <><path d="M60 190L400 34V320H60Z" fill={BRASS} /><path d="M0 298H400V320H0Z" fill={DEEP} /><P is="queen" s={2.2} x={324} y={298} /><Front edge={FIELD} is="rook" s={2.2} x={72} y={298} fill={IVORY} /><Front edge={FIELD} is="knight" s={1.6} x={196} y={158} flip turn={10} fill={IVORY} /></>,
  doublecheck: () => <><path d="M14 -10H70L322 284H78ZM386 -10H330L78 284H322Z" fill={BRASS} /><ellipse cx="200" cy="286" rx="124" ry="24" fill={IVORY} /><P is="king" s={2.15} y={290} /></>,
  hanging: () => <><circle cx="168" cy="190" r="150" fill={DEEP} /><P is="rook" s={2.9} x={160} y={300} />{line('M198 150Q258 70 296 108', 4, IVORY)}<g transform="translate(296 108) rotate(12)"><path d="M0 -18L40 18V124H-40V18Z" fill={BRASS} /><circle cy="10" r="6.5" fill={DEEP} /><ellipse cy="72" rx="14" ry="23" fill="none" stroke={INK} strokeWidth="10" /></g></>,
  trapped: () => <><circle cx="200" cy="176" r="142" fill={DEEP} /><P is="bishop" s={1.72} y={276} />{line('M200 0V34M106 278V140a94 94 0 0 1 188 0V278M200 46Q142 86 142 150V278M200 46Q258 86 258 150V278M106 168H294', 7)}<path d="M92 276H308V296H92Z" fill={BRASS} /><circle cx="200" cy="38" r="12" fill={FIELD} stroke={BRASS} strokeWidth="7" /></>,
  defender: () => <><path d="M0 284H400V320H0Z" fill={DEEP} /><P is="queen" s={2.5} x={292} y={284} turn={-17} /><P is="rook" s={2} x={92} y={282} fill="none" stroke={IVORY} strokeWidth="2.2" strokeDasharray="6 4.5" /></>,
  decoy: () => <><path d="M0 92Q33 72 67 92T133 92T200 92T267 92T333 92T400 92V320H0Z" fill={DEEP} />{line('M134 0V232a36 36 0 0 1 -72 0v-12', 9)}<path d="M62 190L82 228L50 226Z" fill={BRASS} /><P is="pawn" s={1.5} x={134} y={208} fill={IVORY} /><P is="queen" s={2.3} x={292} y={304} turn={-12} /></>,
  mixed: () => strips(STRIPS.slice(1, 5), 100),
  sacrifice: Sliced,
  inbetween: () => <><path d="M136 0H264V320H136Z" fill={DEEP} /><P is="rook" s={3.5} x={34} y={320} fill={IVORY} /><P is="rook" s={3.5} x={366} y={320} /><P is="pawn" s={1.7} y={308} fill={IVORY} /><path d="M192 0H208V118H236L200 168L164 118H192Z" fill={IVORY} /></>,
  quiet: () => <><path d="M0 250H400V320H0Z" fill={DEEP} /><P is="king" s={5.6} x={326} y={588} /><P is="bishop" s={1.15} x={84} y={278} fill={IVORY} /></>,
  defence: () => <>{[-30, 40, 110, 180, 250, 320, 390].map((x, i) => <path key={x} d={`M${x} ${i % 2 ? -50 : -10}h16l52 150h-16z`} fill={INK} />)}<path d="M0 286H400V320H0Z" fill={DEEP} /><path d="M50 190a150 138 0 0 1 300 0q-25 -24 -50 0q-25 -24 -50 0q-25 -24 -50 0q-25 -24 -50 0q-25 -24 -50 0q-25 -24 -50 0Z" fill={IVORY} /><path d="M194 34h12v26h-12z" fill={IVORY} />{line('M200 160V258a17 17 0 0 0 34 0', 8, IVORY)}<P is="king" s={0.98} x={138} y={290} fill={IVORY} /></>,
  opening: () => <><path d="M0 170H126V320H0ZM274 170H400V320H274Z" fill={DEEP} /><path d="M126 170H274V320H126Z" fill={INK} /><path d="M126 170h12v84h-12zM262 170h12v84h-12z" fill={BRASS} /><P is="queen" s={1.55} x={188} y={112} turn={166} fill={BRASS} /><P is="pawn" s={1.75} x={62} y={170} fill={IVORY} /><P is="pawn" s={1.75} x={338} y={170} fill={IVORY} /></>,
  promotion: () => <>{burst(200, 150, DEEP, 14)}<P is="pawn" s={2.35} y={296} fill={IVORY} /><g transform="translate(200 130) scale(2.15)" fill={BRASS}><path d={CROWN} /><path d={[[-26, -30], [-9, -37], [9, -37], [26, -30]].map(([x, y]) => ball(x, y, 3.6)).join('')} /></g></>,
  endgame: () => <><circle cx="200" cy="240" r="112" fill={BRASS} /><path d="M0 240H400V320H0Z" fill={DEEP} /><path d="M110 254H290V261H110ZM140 271H260V278H140Z" fill={BRASS} /><P is="king" s={1.45} x={62} y={240} fill={IVORY} /><P is="king" s={1.45} x={338} y={240} /></>,
  stopmate: () => <><P is="queen" s={2.15} y={268} /><circle cx="200" cy="160" r="128" fill="none" stroke={BRASS} strokeWidth="24" />{line('M110 70L290 250', 24)}</>,
  defcheck: () => <><path d="M200 34L344 284H56Z" fill={BRASS} stroke={BRASS} strokeWidth="26" strokeLinejoin="round" /><path d="M200 58L321 271H79Z" fill={IVORY} stroke={INK} strokeWidth="9" strokeLinejoin="round" /><P is="king" s={1.36} y={258} /></>,
  counter: () => <><path d="M0 284H400V320H0Z" fill={DEEP} />{line('M420 74H176A66 66 0 0 0 176 206H262', 30)}<path d="M250 158L318 206L250 254Z" fill={BRASS} /><P is="knight" s={1.75} x={64} y={284} flip fill={IVORY} /><P is="rook" s={1.5} x={350} y={284} turn={12} /></>,
  rematch: () => <><path d="M0 0H400L0 320Z" fill={IVORY} /><P is="knight" s={1.75} x={120} y={176} /><P is="knight" s={1.75} x={280} y={144} turn={180} fill={IVORY} /></>,
  ...Object.fromEntries(Object.keys(SHAPES).map(is => [`one-${is}`, () => <><circle cx="200" cy="320" r="236" fill={DEEP} /><P is={is} s={2.55} y={306} fill={IVORY} /></>])),
};
/** Every drawing a sub-category can use. */
export const ART_KEYS = Object.keys(POSTERS).filter(key => !['mixed', 'rematch'].includes(key));

/** A poster in a category's colour. */
export default function Art({ name, color = 'green', className = '' }) {
  const Draw = POSTERS[name] || POSTERS['one-pawn'];
  return <svg className={`pz-art ${className}`} viewBox="0 0 400 320" preserveAspectRatio="xMidYMid slice" style={paint(color)} aria-hidden="true"><Draw /></svg>;
}

/** All six pieces side by side: the wide poster of the mixed puzzles. */
export const Lineup = () => <svg className="pz-lineup" viewBox="0 0 720 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">{strips(STRIPS, 120)}</svg>;

const ORDER = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const SIZE = { knight: 3.05, bishop: 3.35, rook: 3.9, queen: 3.75, king: 3.95 };
/** The learner's piece before the sun, and the ranks still ahead rising behind it like a range of hills. */
export function Summit({ rank }) {
  const at = ORDER.indexOf(rank), ahead = ORDER.slice(at + 1);
  const here = [215, 235, 270, 330, 400, 560][at], step = ahead.length ? (825 - here) / ahead.length : 0;
  return (
    <svg className="pz-summit" viewBox="0 0 900 440" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <circle cx={here + 70} cy="262" r={at === 5 ? 250 : 206} fill={BRASS} />
      {ahead.map((is, i) => <Front key={is} edge="#1e4636" is={is} x={here + step * (i + 1)} y={440} s={SIZE[is]} fill={i % 2 ? '#1a3d2e' : '#122d22'} />).reverse()}
      <Front edge="#1e4636" is={rank} x={here + (at === 5 ? 70 : 0)} y={440} s={at === 5 ? 3.6 : 2.75} fill={IVORY} />
    </svg>
  );
}
