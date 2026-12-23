/*
 * Builds the puzzle packs that come with the site, in the puzzle template's own format, from the public-domain
 * (CC0) Lichess puzzle collection: https://database.lichess.org/#puzzles
 *
 *   node scripts/starter-puzzles.mjs puzzles.csv        server/data/starter-puzzles.txt
 *   node scripts/starter-puzzles.mjs puzzles.csv sets   server/data/sets/*.txt, one set per category, 360 puzzles each,
 *                                                       spread over the six ranks, none of them in the starter pack
 *   node scripts/starter-puzzles.mjs puzzles.csv more   server/data/sets/*-2.txt, a second set per category, 600 each,
 *                                                       none of them in the starter pack or the first sets
 *
 * What each explanation says is worked out from the position (which pieces are forked, pinned or won).
 * A puzzle whose idea cannot be shown on the board is left out.
 */
import fs from 'node:fs';
import readline from 'node:readline';
import { Chess } from 'chess.js';
import { parsePuzzleText } from '../src/import/puzzleText.js';
import { PUZZLE_TEMPLATE_HEADER } from '../src/import/puzzleTemplate.js';
import { RANKS } from '../src/puzzles/ranks.js';
import { DEFAULT_CATALOG } from '../src/puzzles/themes.js';
import { MORE_NOTES } from './puzzle-notes.mjs';

const THEMES = DEFAULT_CATALOG.themes;

const PER_THEME = 46;
/** Every learner starts at the bottom, so there are more puzzles below 600, on top of the rest. */
const PER_EASY_BAND = 24;
const TAGS = {
  mate1: ['mateIn1'], mate2: ['mateIn2'], mate3: ['mateIn3', 'mateIn4'], backrank: ['backRankMate'], fork: ['fork'], pin: ['pin'], skewer: ['skewer'],
  discovered: ['discoveredAttack', 'discoveredCheck'], doublecheck: ['doubleCheck'], hanging: ['hangingPiece'], trapped: ['trappedPiece'], defender: ['capturingDefender'],
  decoy: ['deflection', 'attraction'], sacrifice: ['sacrifice'], inbetween: ['intermezzo'], quiet: ['quietMove'], defence: ['defensiveMove'], counter: ['defensiveMove'],
  // also from puzzles without the tag: being in check, or about to be mated, can be seen on the board
  stopmate: ['crushing', 'advantage', 'defensiveMove'], defcheck: ['crushing', 'advantage', 'defensiveMove'], opening: ['opening'],
  promotion: ['promotion'], endgame: ['endgame'],
};
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const EN = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const AR = { p: 'البيدق', n: 'الحصان', b: 'الفيل', r: 'الرخ', q: 'الوزير', k: 'الملك' };
const SIDE = { w: ['White', 'الأبيض'], b: ['Black', 'الأسود'] };
const other = c => (c === 'w' ? 'b' : 'w');
const en = p => `the ${EN[p.type]} on ${p.square}`, ar = p => `${AR[p.type]} في ${p.square}`;
const both = (a, b) => `${a} || ${b}`;
const cap = s => s[0].toUpperCase() + s.slice(1);
const pieces = g => g.board().flat().filter(Boolean);
const FILES = 'abcdefgh';

/** Enemy pieces worth attacking that the piece on `from` hits. */
function targets(g, from, me) {
  const mover = g.get(from);
  return pieces(g).filter(p => p.color !== me && p.type !== 'p' && g.attackers(p.square, me).includes(from)
    && (p.type === 'k' || VALUE[p.type] > VALUE[mover.type] || !g.attackers(p.square, p.color).length));
}
/** Lines through two enemy pieces: [{ slider, front, back }]. */
function rays(g, me) {
  const out = [];
  for (const s of pieces(g)) {
    if (s.color !== me || !'brq'.includes(s.type)) continue;
    const dirs = [...(s.type !== 'b' ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : []), ...(s.type !== 'r' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [])];
    for (const [df, dr] of dirs) {
      let f = FILES.indexOf(s.square[0]) + df, r = Number(s.square[1]) + dr; const hit = [];
      while (f >= 0 && f < 8 && r >= 1 && r <= 8 && hit.length < 2) { const square = FILES[f] + r; const p = g.get(square); if (p) { if (p.color === me) break; hit.push({ ...p, square }); } f += df; r += dr; }
      if (hit.length === 2) out.push({ slider: s, front: hit[0], back: hit[1] });
    }
  }
  return out;
}
const points = (g, me) => pieces(g).reduce((sum, p) => sum + (p.type === 'k' ? 0 : (p.color === me ? 1 : -1) * VALUE[p.type]), 0);

/** The mate the other side would give if it were their turn: { san, from, to }, or null. */
function threat(fen) {
  const f = fen.split(' ');
  f[1] = other(f[1]); f[3] = '-';
  try { return new Chess(f.join(' ')).moves({ verbose: true }).find(m => m.san.includes('#')) || null; } catch { return null; }
}
/** For a theme, the moment in the line where its idea shows: { ply, en, ar, draw: [[colour, from, to]] } or null. */
function evidence(theme, moves, me) {
  const mine = moves.filter(m => m.color === me);
  const at = fn => { for (const m of mine) { const found = fn(m, moves[m.i + 1], moves[m.i + 2]); if (found) return { ply: m.i, ...found }; } return null; };
  const last = moves.at(-1), end = new Chess(last.after);
  const king = pieces(end).find(p => p.type === 'k' && p.color !== me);
  if (['mate1', 'mate2', 'mate3', 'backrank'].includes(theme)) {
    if (!end.isCheckmate()) return null;
    const from = end.attackers(king.square, me);
    const guards = from.length === 1 ? end.attackers(from[0], me).filter(sq => sq !== from[0]) : [];
    const near = from.length === 1 && Math.abs(from[0].charCodeAt(0) - king.square.charCodeAt(0)) <= 1 && Math.abs(from[0][1] - king.square[1]) <= 1;
    const own = pieces(end).filter(p => p.color !== me && p.type !== 'k' && Math.abs(p.square.charCodeAt(0) - king.square.charCodeAt(0)) <= 1 && Math.abs(p.square[1] - king.square[1]) <= 1);
    const draw = [...from.map(sq => ['R', sq, king.square]), ...(near ? guards.slice(0, 1).map(sq => ['B', sq, from[0]]) : [])];
    const helper = near && guards[0] ? { ...end.get(guards[0]), square: guards[0] } : null;
    if (theme === 'backrank') { if (own.length < 2 || !'18'.includes(king.square[1])) return null; return { ply: last.i, en: `The king on ${king.square} is locked in by its own pieces, so a check along the last rank is mate.`, ar: `الملك في ${king.square} محبوس خلف قطعه، لذلك فالكش على الصف الأخير كش مات.`, draw }; }
    if (helper) return { ply: last.i, en: `The king cannot take on ${from[0]}, because ${en(helper)} protects that square.`, ar: `لا يستطيع الملك الأخذ في ${from[0]} لأن ${ar(helper)} يحمي المربع.`, draw };
    if (from.length > 1) return { ply: last.i, en: 'Two pieces check at once, and the king has nowhere to go.', ar: 'قطعتان تعطيان الكش معًا، ولا مكان يذهب إليه الملك.', draw };
    if (own.length) return { ply: last.i, en: `The king on ${king.square} is short of air: ${own.length === 1 ? 'one of its own pieces blocks' : `${own.length} of its own pieces block`} the way out.`, ar: `الملك في ${king.square} بلا متنفس: قطعه نفسها تسد طريق الهروب.`, draw };
    return { ply: last.i, en: `Every square around the king on ${king.square} is covered.`, ar: `كل المربعات حول الملك في ${king.square} مغطاة.`, draw };
  }
  if (theme === 'fork') return at(m => { const hit = targets(new Chess(m.after), m.to, me); if (hit.length < 2) return null; hit.sort((a, b) => VALUE[b.type] - VALUE[a.type]); const p = { type: m.promotion || m.piece, square: m.to }; return { en: `${cap(en(p))} attacks ${en(hit[0])} and ${en(hit[1])} at the same time.`, ar: `${ar(p)} يهاجم ${ar(hit[0])} و${ar(hit[1])} في الوقت نفسه.`, draw: hit.slice(0, 3).map(t => ['R', m.to, t.square]) }; });
  if (theme === 'pin' || theme === 'skewer') return at(m => {
    const found = rays(new Chess(m.after), me).filter(r => (theme === 'pin' ? VALUE[r.back.type] > VALUE[r.front.type] && r.front.type !== 'p' && 'kqr'.includes(r.back.type) : r.slider.square === m.to && 'kqr'.includes(r.front.type) && VALUE[r.front.type] >= VALUE[r.back.type] && r.back.type !== 'p'))
      .sort((a, b) => VALUE[b.back.type] - VALUE[a.back.type])[0];
    if (!found) return null;
    const draw = [['G', found.slider.square, found.front.square], ['R', found.front.square, found.back.square]];
    return theme === 'pin'
      ? { en: `${cap(en(found.front))} is pinned: ${en(found.back)} stands right behind it, in the line of ${en(found.slider)}.`, ar: `${ar(found.front)} مثبّت: خلفه مباشرة ${ar(found.back)} على خط ${ar(found.slider)}.`, draw }
      : { en: `${cap(en(found.front))} is hit first. When it moves, ${en(found.back)} behind it is left alone.`, ar: `يُهاجَم ${ar(found.front)} أولًا، وحين يتحرك يبقى ${ar(found.back)} خلفه وحيدًا.`, draw };
  });
  if (theme === 'discovered') return at(m => {
    const g0 = new Chess(m.before), g1 = new Chess(m.after);
    for (const t of pieces(g1).filter(p => p.color !== me && p.type !== 'p').sort((a, b) => VALUE[b.type] - VALUE[a.type])) {
      const fresh = g1.attackers(t.square, me).filter(sq => sq !== m.to && !g0.attackers(t.square, me).includes(sq) && 'brq'.includes(g1.get(sq).type));
      if (fresh.length) { const s = { ...g1.get(fresh[0]), square: fresh[0] }; return { en: `When ${en({ type: m.piece, square: m.from })} moves away, ${en(s)} suddenly sees ${en(t)}.`, ar: `حين يبتعد ${ar({ type: m.piece, square: m.from })} ينكشف خط ${ar(s)} نحو ${ar(t)}.`, draw: [['B', m.from, m.to], ['R', s.square, t.square]] }; }
    }
    return null;
  });
  if (theme === 'doublecheck') return at(m => { const g = new Chess(m.after); const k = pieces(g).find(p => p.type === 'k' && p.color !== me); const from = g.attackers(k.square, me); return from.length > 1 ? { en: `Both ${en({ ...g.get(from[0]), square: from[0] })} and ${en({ ...g.get(from[1]), square: from[1] })} give check. No piece can block or take both, so the king must move.`, ar: `${ar({ ...g.get(from[0]), square: from[0] })} و${ar({ ...g.get(from[1]), square: from[1] })} يعطيان الكش معًا. لا يمكن صد الاثنين، فعلى الملك أن يتحرك.`, draw: from.map(sq => ['R', sq, k.square]) } : null; });
  if (theme === 'hanging') { const m = mine[0]; if (!m.captured || m.captured === 'p') return null; const guards = new Chess(m.before).attackers(m.to, other(me)).length; return { ply: 0, en: `${cap(en({ type: m.captured, square: m.to }))} ${guards ? 'was not protected well enough' : 'had no protection at all'}.`, ar: `${ar({ type: m.captured, square: m.to })} ${guards ? 'لم يكن محميًا بما يكفي' : 'كان بلا أي حماية'}.`, draw: [['G', m.from, m.to]] }; }
  if (theme === 'defender') return at((m, reply, next) => { if (!m.captured || !next?.captured) return null; const g = new Chess(m.before); if (!g.attackers(next.to, other(me)).includes(m.to) || m.to === next.to) return null; const guard = { type: m.captured, square: m.to }, prize = { type: next.captured, square: next.to }; if (!g.get(next.to) || g.get(next.to).color === me) return null; return { en: `${cap(en(guard))} was protecting ${en(prize)}. Without its guard, it falls.`, ar: `كان ${ar(guard)} يحمي ${ar(prize)}. وبدون حارسه يسقط.`, draw: [['G', m.from, m.to], ['B', m.to, next.to]] }; });
  if (theme === 'decoy') return at((m, reply, next) => (reply && next && reply.to === m.to && reply.captured ? { en: `${cap(en({ type: m.piece, square: m.to }))} is bait. Taking it pulls ${en({ type: reply.piece, square: reply.from })} to ${m.to}, exactly where you want it.`, ar: `${ar({ type: m.piece, square: m.to })} طُعم. أخذه يسحب ${ar({ type: reply.piece, square: reply.from })} إلى ${m.to}، وهو المكان الذي تريده.`, draw: [['B', reply.from, reply.to], ['G', next.from, next.to]] } : null));
  if (theme === 'sacrifice') return at((m, reply) => (reply && reply.to === m.to && reply.captured && VALUE[reply.captured] > (m.captured ? VALUE[m.captured] : 0) && VALUE[reply.captured] >= 3 ? { en: `You give up the ${EN[reply.captured]} on ${m.to} on purpose. What comes back is worth more.`, ar: `تضحي بـ${AR[reply.captured].slice(2)} في ${m.to} عن قصد. وما يعود إليك أثمن.`, draw: [['R', m.from, m.to]] } : null));
  if (theme === 'inbetween') { const m = mine[0]; const lead = moves.lead; if (!lead?.captured || m.to === lead.to) return null; return { ply: 0, en: `You could take back on ${lead.to} at once. Playing ${m.san} first is stronger, because it cannot be ignored.`, ar: `كان بإمكانك أن تأخذ في ${lead.to} فورًا. لكن ${m.san} أولًا أقوى، لأنها نقلة لا يمكن تجاهلها.`, draw: [['G', m.from, m.to]] }; }
  if (theme === 'quiet') return at((m, reply) => (reply && !m.captured && !/[+#]/.test(m.san) ? { en: `${m.san} gives no check and takes nothing. That is why it is hard to see, and why it is hard to stop.`, ar: `${m.san} لا تعطي كشًا ولا تأخذ شيئًا. لذلك يصعب رؤيتها، ويصعب إيقافها.`, draw: [['G', m.from, m.to]] } : null));
  if (['defcheck', 'stopmate', 'defence', 'counter'].includes(theme)) {
    const m = mine[0], g0 = new Chess(m.before), [them, themAr] = SIDE[other(me)];
    if (end.isCheckmate()) return null;
    const draw = [['G', m.from, m.to]];
    if (g0.inCheck()) {
      if (theme !== 'defcheck') return null;
      const k = pieces(g0).find(p => p.type === 'k' && p.color === me), from = g0.attackers(k.square, other(me)).map(square => ({ ...g0.get(square), square }));
      const [how, howAr] = m.piece === 'k' ? (m.captured ? ['the king takes back itself', 'الملك نفسه يأخذ'] : ['the king steps to the right square', 'الملك يخطو إلى المربع الصحيح']) : from.some(p => p.square === m.to) ? ['the checking piece is taken', 'القطعة التي تعطي الكش تؤخذ'] : ['the line of the check is closed', 'خط الكش يُغلق'];
      return { ply: 0, en: `${cap(from.map(en).join(' and '))} ${from.length > 1 ? 'give' : 'gives'} check. After ${m.san} ${how}, and the danger is over.`, ar: `${from.map(ar).join(' و')} ${from.length > 1 ? 'يعطيان' : 'يعطي'} الكش. بعد ${m.san} ${howAr} ويزول الخطر.`, draw };
    }
    const mate = threat(m.before);
    if (mate) {
      if (theme !== 'stopmate' || /[+]/.test(m.san)) return null;
      if (new Chess(m.after).moves().some(san => san.includes('#'))) return null;
      return { ply: 0, en: `${them} was threatening ${mate.san.replace('#', '')}, checkmate. ${m.san} stops it.`, ar: `كان ${themAr} يهدد بـ ${mate.san.replace('#', '')} كش مات. ${m.san} توقف ذلك.`, draw: [...draw, ['R', mate.from, mate.to]] };
    }
    const strikes = m.captured || /[+]/.test(m.san);
    if (theme === 'counter' && strikes) return { ply: 0, en: `${m.san} does not wait: it ${m.captured ? `takes the ${EN[m.captured]}` : 'gives check'} and ends the attack at the same time.`, ar: `${m.san} لا تنتظر: ${m.captured ? `تأخذ ${AR[m.captured]}` : 'تعطي كشًا'} وتنهي الهجوم في الوقت نفسه.`, draw };
    if (theme === 'defence' && !strikes) return { ply: 0, en: `${m.san} is the move that holds. Anything slower and the attack breaks through.`, ar: `${m.san} هي النقلة التي تصمد. أي نقلة أبطأ تسمح للهجوم بالاختراق.`, draw };
    return null;
  }
  if (theme === 'promotion') return at(m => (m.promotion ? { en: `The pawn arrives on ${m.to} and becomes a ${EN[m.promotion]}.`, ar: `يصل البيدق إلى ${m.to} ويصبح ${AR[m.promotion].slice(2)}${'qrbn'.includes(m.promotion) ? 'ًا' : ''}.`, draw: [['G', m.from, m.to]] } : null));
  if (theme === 'trapped') { const m = last.color === me ? last : mine.at(-1); if (!m.captured || m.captured === 'p') return null; const t = { type: m.captured, square: m.to }; return { ply: m.i, en: `${cap(en(t))} ran out of safe squares.`, ar: `لم يبقَ أمام ${ar(t)} أي مربع آمن.`, draw: [['G', m.from, m.to]] }; }
  if (theme === 'opening') { const m = mine[0]; return { ply: 0, en: `Only ${moves.number} moves into the game, ${m.san} already decides it.`, ar: `بعد ${moves.number} ${moves.number <= 10 ? 'نقلات' : 'نقلة'} فقط، ${m.san} تحسم الأمر.`, draw: [['G', m.from, m.to]] }; }
  if (theme === 'endgame') { const m = mine[0]; return { ply: 0, en: `With so few pieces left, every move counts. ${m.san} is the accurate one.`, ar: `مع بقاء قطع قليلة، كل نقلة مهمة. و${m.san} هي النقلة الدقيقة.`, draw: [['G', m.from, m.to]] }; }
  return null;
}

const NOTES = {
  mate1: [['Look at every check before anything else. There are never many.', 'انظر إلى كل كش قبل أي شيء آخر. عددها قليل دائمًا.'], ['Ask of every check: where can the king go?', 'اسأل عند كل كش: أين يستطيع الملك أن يذهب؟']],
  mate2: [['Find the final picture first, then the move that forces it.', 'تخيّل الصورة الأخيرة أولًا، ثم ابحث عن النقلة التي تفرضها.'], ['A first move that leaves only one answer is easy to calculate.', 'النقلة الأولى التي تترك جوابًا واحدًا سهلة الحساب.']],
  mate3: [['Checks first, then captures, then threats.', 'الكش أولًا، ثم الأخذ، ثم التهديد.'], ['Chase a king toward your pieces, not away from them.', 'ادفع الملك نحو قطعك، لا بعيدًا عنها.']],
  backrank: [['One small pawn move gives your own king a window.', 'نقلة بيدق صغيرة تفتح لملكك نافذة.'], ['Count who guards the last rank. If it is one piece, distract it.', 'احسب من يحرس الصف الأخير. إن كانت قطعة واحدة فاشغلها.']],
  fork: [['Two loose pieces on the board? Look for one move that hits both.', 'قطعتان بلا حماية؟ ابحث عن نقلة تهاجمهما معًا.'], ['A fork with check is the strongest kind: the king must answer first.', 'الشوكة مع كش هي الأقوى: على الملك أن يرد أولًا.']],
  pin: [['A pinned piece does not really protect anything.', 'القطعة المثبتة لا تحمي شيئًا في الحقيقة.'], ['Pinned? Attack it again, with a pawn if you can.', 'قطعة مثبتة؟ هاجمها مرة أخرى، ببيدق إن استطعت.']],
  skewer: [['King and queen on one line is an invitation.', 'الملك والوزير على خط واحد دعوة لك.'], ['After every king move, look at what now stands behind it.', 'بعد كل نقلة ملك، انظر ما الذي يقف خلفه الآن.']],
  discovered: [['The piece that moves away does its own damage for free.', 'القطعة التي تبتعد تُحدث ضررها مجانًا.'], ['Line up your rook or bishop with a target, even through your own piece.', 'صفّ رخك أو فيلك مع الهدف، حتى من خلف قطعتك.']],
  doublecheck: [['In double check, forget about blocking and taking. Only the king moves.', 'في الكش المزدوج انسَ الصد والأخذ. الملك وحده يتحرك.'], ['Even a piece that can be taken may give double check safely.', 'حتى القطعة المعرضة للأخذ تستطيع إعطاء كش مزدوج بأمان.']],
  hanging: [['Before every move, ask: what did their last move leave behind?', 'قبل كل نقلة اسأل: ماذا تركت نقلتهم الأخيرة خلفها؟'], ['Count attackers and defenders. More attackers wins.', 'احسب المهاجمين والمدافعين. الأكثر هجومًا يكسب.']],
  trapped: [['A piece deep in enemy land needs a way back.', 'القطعة في عمق أرض الخصم تحتاج إلى طريق عودة.'], ['Do not rush to take it. First close the door.', 'لا تتعجل الأخذ. أغلق الباب أولًا.']],
  defender: [['Do not ask “can I take it?” Ask “who protects it?”', 'لا تسأل: هل أستطيع أخذها؟ اسأل: من يحميها؟'], ['One guard with two jobs is one guard too few.', 'حارس واحد بمهمتين لا يكفي.']],
  decoy: [['If a piece stands in your way, give it a reason to leave.', 'إن وقفت قطعة في طريقك فأعطها سببًا للرحيل.'], ['Overworked pieces cannot say no twice.', 'القطعة المثقلة بالمهام لا تستطيع الرفض مرتين.']],
  sacrifice: [['Before you reject a move because it loses a piece, look one move further.', 'قبل أن ترفض نقلة لأنها تخسر قطعة، انظر نقلة أبعد.'], ['An open king is worth more than a piece.', 'الملك المكشوف أثمن من قطعة.']],
  inbetween: [['Taking back can wait. Check first whether something is more urgent.', 'الأخذ بالمقابل يمكنه الانتظار. ابحث أولًا عمّا هو أهم.'], ['When moves feel automatic, stop. That is where the surprise hides.', 'حين تبدو النقلات تلقائية توقف. هناك تختبئ المفاجأة.']],
  quiet: [['No good checks? Look for the move that takes away the last escape.', 'لا كش جيد؟ ابحث عن النقلة التي تسلب المهرب الأخير.'], ['Ask: if it were my turn twice, what would I play? Then prepare it.', 'اسأل: لو لعبت مرتين متتاليتين فماذا ألعب؟ ثم مهّد لذلك.']],
  defence: [['Find their threat before you look for yours.', 'اعثر على تهديدهم قبل أن تبحث عن تهديدك.'], ['The best defence often attacks something too.', 'أفضل دفاع كثيرًا ما يهاجم شيئًا أيضًا.']],
  stopmate: [['Before your own plan, ask: what would they play if it were their turn?', 'قبل خطتك اسأل: ماذا سيلعبون لو كان الدور لهم؟'], ['A threat of mate beats every other plan on the board.', 'التهديد بكش مات أهم من أي خطة أخرى على الرقعة.']],
  defcheck: [['In check there are three answers: move, block, take. Look at all three.', 'عند الكش ثلاثة أجوبة: التحرك أو الصد أو الأخذ. انظر إليها كلها.'], ['The first safe square is not always the safest one.', 'أول مربع آمن ليس دائمًا الأكثر أمانًا.']],
  counter: [['A check of your own buys you a move.', 'كش من عندك يكسبك نقلة.'], ['Can you take the attacker? Look there first.', 'هل تستطيع أخذ القطعة المهاجمة؟ انظر هناك أولًا.']],
  opening: [['Early on, f2 and f7 are guarded only by the king.', 'في البداية لا يحرس f2 وf7 إلا الملك.'], ['Every pawn move leaves squares behind that it no longer guards.', 'كل نقلة بيدق تترك خلفها مربعات لم تعد محمية.']],
  promotion: [['A pawn two steps from the end is worth a piece.', 'البيدق على بعد خطوتين من النهاية يساوي قطعة.'], ['Pieces win games by making way for a pawn.', 'القطع تفوز بالمباريات حين تفسح الطريق لبيدق.']],
  endgame: [['In the endgame the king is a fighting piece. Use it.', 'في النهايات الملك قطعة مقاتلة. استخدمه.'], ['Count moves before you run. One tempo is the whole game.', 'احسب النقلات قبل أن تركض. نقلة واحدة هي المباراة كلها.']],
};

function ending(line, me, tags) {
  const end = new Chess(line.at(-1).after);
  const [side, sideAr] = SIDE[me];
  if (end.isCheckmate()) return line.length > 1 ? ['It ends in checkmate.', 'وتنتهي بكش مات.'] : null;
  const won = points(end, me) - points(new Chess(line[0].before), me);
  if (won >= 2) return [`In the end ${side} has won ${won} points of material.`, `في النهاية كسب ${sideAr} مادة قيمتها ${won === 2 ? 'نقطتان' : `${won} ${won <= 10 ? 'نقاط' : 'نقطة'}`}.`];
  if (tags.includes('equality')) return [`${side} saves the game.`, `${sideAr} ينقذ المباراة.`];
  return tags.includes('crushing') ? [`${side} is winning.`, `${sideAr} في وضع فائز.`] : [`${side} comes out better.`, `${sideAr} يخرج بوضع أفضل.`];
}

const ASK = {
  took: [['Your answer?', 'ما ردك؟'], ['What now?', 'ماذا الآن؟'], ['Was that wise?', 'هل كان ذلك حكيمًا؟']],
  check: [['Your answer?', 'ما ردك؟'], ['How do you get out?', 'كيف تخرج منه؟'], ['What is the right reply?', 'ما الرد الصحيح؟']],
  quiet: [['What did it allow?', 'ماذا سمحت به هذه النقلة؟'], ['Find the best move.', 'جد أفضل نقلة.'], ['What did it miss?', 'ما الذي فاته؟'], ['How do you punish it?', 'كيف تعاقبه عليها؟']],
};
function question(lead, i = 0) {
  const [side, sideAr] = SIDE[lead.color];
  const ask = new Chess(lead.before).inCheck() && i ? [['Find the best move.', 'جد أفضل نقلة.']] : ASK.quiet; // a forced move missed nothing
  if (lead.captured) return both(`${side} just took the ${EN[lead.captured]} on ${lead.to}. ${ASK.took[i % 3][0]}`, `أخذ ${sideAr} للتو ${AR[lead.captured]} في ${lead.to}. ${ASK.took[i % 3][1]}`);
  if (/\+/.test(lead.san)) return both(`${side} gives check with ${lead.san}. ${ASK.check[i % 3][0]}`, `أعطى ${sideAr} كشًا بـ ${lead.san}. ${ASK.check[i % 3][1]}`);
  return both(`${side} just played ${lead.san}. ${ask[i % ask.length][0]}`, `لعب ${sideAr} للتو ${lead.san}. ${ask[i % ask.length][1]}`);
}
/** Online puzzle ratings run high at the bottom; this brings beginners' puzzles down to game ratings. */
const elo = r => (r < 1500 ? Math.round(r - (1500 - r) * 0.35) : r);

/** One puzzle of the collection in the template's format, or null when its idea cannot be shown on the board. */
function write(c, theme, { i, rating, range, notes, vary = false }) {
  const g = new Chess(c[1]);
  const ucis = c[2].split(' ');
  const play = u => { const before = g.fen(); const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return { ...m, before, after: g.fen() }; };
  const lead = play(ucis[0]);
  const me = g.turn(), start = g.fen().split(' ');
  const line = ucis.slice(1).map((u, n) => ({ ...play(u), i: n }));
  line.lead = lead; line.number = Number(start[5]);
  if (boards.has(start[0])) return null;
  if (theme.key === 'opening' && line.number > 14) return null;
  if (theme.key === 'endgame' && pieces(g).length > 12) return null;
  // defending means an attack to defend against: not a plain recapture, nor a bare endgame
  if (vary && ['defence', 'counter'].includes(theme.key) && (pieces(g).length < 16 || (lead.captured && line[0].to === lead.to))) return null;
  const proof = evidence(theme.key, line, me);
  if (!proof) return null;
  const tags = c[7].split(' ');
  const extra = THEMES.filter(t => t.key !== theme.key && !['endgame', 'opening', 'decoy', 'sacrifice', 'defence', 'counter', 'stopmate', 'defcheck'].includes(t.key) && TAGS[t.key].some(tag => tags.includes(tag)) && evidence(t.key, line, me)).map(t => t.key).slice(0, 2);
  const done = ending(line, me, tags);
  const draw = `[%cal ${proof.draw.map(d => d.join('')).join(',')}]`;
  const moves = line.map((m, n) => `${m.san}${n === proof.ply ? ` {${draw}}` : ''}`).join(' ');
  used.add(c[0]); boards.add(start[0]);
  return ['', '## PUZZLE:', `CATEGORY: ${[theme.key, ...extra].map(k => THEMES.find(t => t.key === k).name).join(', ')}`, `ELO: ${range[0]}-${range[1]}`, `POSITION: ${c[1]}`, `OPPONENT PLAYS: ${lead.san}`, `QUESTION: ${question(lead, vary ? i : 0)}`, `LINE: ${moves}`,
    `EXPLANATION: ${both([proof.en, done?.[0]].filter(Boolean).join(' '), [proof.ar, done?.[1]].filter(Boolean).join(' '))}`, `NOTE: ${both(...notes[i % notes.length])}`, `SOURCE: Lichess puzzle ${c[0]}`].join('\n');
}
const used = new Set(), boards = new Set();
const loved = (a, b) => Number(b[5]) - Number(a[5]) || Number(b[6]) - Number(a[6]);

/** Checks a finished pack with the site's own reader and saves it. */
function save(file, title, description, out) {
  const text = `${PUZZLE_TEMPLATE_HEADER}\n# PACK: ${title}\nAUTHOR: Chess Arena\nDESCRIPTION: ${description} Puzzles from the public-domain Lichess collection; explanations by Chess Arena.\nLANGUAGE: English\n${out.join('\n')}\n`;
  const parsed = parsePuzzleText(text);
  console.log(title, parsed.puzzles.length, 'errors', parsed.errors.length, parsed.errors.slice(0, 8), 'warnings', parsed.warnings.length, `${Math.round(text.length / 1024)} KB`);
  if (parsed.errors.length) process.exit(1);
  fs.writeFileSync(new URL(`../server/data/${file}`, import.meta.url), text);
}

function starter() {
  const rows = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(l => l.split(',')).filter(c => c[7]);
  const out = [];
  for (const theme of THEMES) {
    const pool = rows.filter(c => !used.has(c[0]) && TAGS[theme.key].some(tag => c[7].split(' ').includes(tag)) && c[2].split(' ').length <= 10).sort(loved);
    const bands = new Map();
    let kept = 0, counted = 0;
    // twelve bands from 300 to 2500, filled evenly, best-loved puzzles first
    const want = Math.ceil(PER_THEME / 11);
    for (const c of pool) {
      const rating = elo(Number(c[3])), band = Math.floor(rating / 200);
      const easy = rating < 600;
      if (rating < 200 || rating > 2500 || (easy ? (bands.get(band) || 0) >= PER_EASY_BAND : counted >= PER_THEME || (bands.get(band) || 0) >= want)) continue;
      const low = Math.floor(rating / 100) * 100;
      const text = write(c, theme, { i: kept, rating, range: [low, low + 100], notes: NOTES[theme.key] });
      if (!text) continue;
      out.push(text); bands.set(band, (bands.get(band) || 0) + 1); kept += 1; counted += easy ? 0 : 1;
    }
    console.log(theme.key.padEnd(12), kept, [...bands].sort((a, b) => a[0] - b[0]).map(([b, n]) => `${b * 200}:${n}`).join(' '));
  }
  save('starter-puzzles.txt', 'Starter pack', 'Positions from real games, in every category and for every level.', out);
}

const SET_SIZE = 360, LOWEST = 250, HIGHEST = 2600, TRIES = 5000;
/** How much of a set each rank gets, pawn to king: most learners are on the lower ranks. */
const SHARE = [0.2, 0.2, 0.2, 0.17, 0.13, 0.1];
/** How many puzzles of `n` each band of 100 Elo should hold. */
function plan(n) {
  const want = new Map();
  RANKS.forEach((rank, i) => {
    const low = Math.max(LOWEST, rank.from), high = Math.min(HIGHEST, RANKS[i + 1]?.from || HIGHEST);
    const bands = []; for (let b = Math.floor(low / 100); b * 100 < high; b++) bands.push(b);
    bands.forEach(b => want.set(b, n * SHARE[i] / bands.length));
  });
  let carry = 0; // whole puzzles, the same total
  for (const [b, x] of want) { const whole = Math.round(x + carry); carry += x - whole; want.set(b, whole); }
  return want;
}

async function sets({ size = SET_SIZE, suffix = '', part = '' } = {}) {
  // nothing that is already in a pack of the site, nor two puzzles from one game
  const shipped = ['starter-puzzles.txt', ...(suffix ? SET_FILES : [])];
  for (const file of shipped) {
    const text = fs.readFileSync(new URL(`../server/data/${file}`, import.meta.url), 'utf8');
    for (const puzzle of parsePuzzleText(text).puzzles) boards.add(puzzle.signature.split(' ')[0]);
    for (const [, id] of text.matchAll(/Lichess puzzle (\w+)/g)) used.add(id);
  }
  console.log('already on the site:', used.size, 'puzzles');
  const games = new Set();
  const pools = new Map(THEMES.map(theme => [theme.key, new Map()]));
  const byTag = new Map();
  for (const theme of THEMES) for (const tag of TAGS[theme.key]) byTag.set(tag, [...(byTag.get(tag) || []), theme.key]);
  for await (const l of readline.createInterface({ input: fs.createReadStream(process.argv[2]) })) {
    const c = l.split(',');
    const rating = elo(Number(c[3]));
    if (!c[7] || used.has(c[0]) || rating < LOWEST || rating > HIGHEST || c[2].split(' ').length > 10) continue;
    const band = Math.floor(rating / 100);
    for (const key of new Set(c[7].split(' ').flatMap(tag => byTag.get(tag) || []))) { const pool = pools.get(key); if (!pool.has(band)) pool.set(band, []); pool.get(band).push(l); }
  }
  fs.mkdirSync(new URL('../server/data/sets/', import.meta.url), { recursive: true });
  for (const group of DEFAULT_CATALOG.categories) {
    const themes = THEMES.filter(theme => theme.category === group.key);
    const out = [], totals = RANKS.map(() => 0);
    for (const theme of themes) {
      const notes = [...NOTES[theme.key], ...MORE_NOTES[theme.key]];
      const want = plan(size / themes.length), found = [], ready = new Map();
      const take = band => { // the next good puzzle of this band, best loved first
        if (!ready.has(band)) ready.set(band, { rows: (pools.get(theme.key).get(band) || []).map(l => l.split(',')).sort(loved).slice(0, TRIES), at: 0 });
        const pool = ready.get(band);
        while (pool.at < pool.rows.length) {
          const c = pool.rows[pool.at++], game = c[8]?.match(/org\/(?:game\/)?(\w{8})/)?.[1];
          if (used.has(c[0]) || games.has(game)) continue;
          const rating = elo(Number(c[3]));
          const text = write(c, theme, { i: found.length, rating, range: [rating - 50, rating + 50], notes, vary: true });
          if (text) { games.add(game); found.push({ rating, text }); return true; }
        }
        return false;
      };
      const bands = [...want.keys()];
      let short = 0;
      for (const band of bands) for (let n = want.get(band); n > 0; n--) if (!take(band)) { short += n; break; }
      // an idea that hardly exists at some level: its share goes to the nearest levels that have it
      for (let i = 0, idle = 0; short && idle < bands.length; i = (i + 1) % bands.length) { if (take(bands[i])) { short -= 1; idle = 0; } else idle += 1; }
      found.sort((a, b) => a.rating - b.rating);
      out.push(...found.map(p => p.text));
      const ranks = RANKS.map((rank, i) => found.filter(p => p.rating >= rank.from && p.rating < (RANKS[i + 1]?.from || 9999)).length);
      ranks.forEach((n, i) => { totals[i] += n; });
      console.log(theme.key.padEnd(12), found.length, ranks.join(' '), `(${found[0]?.rating}-${found.at(-1)?.rating})`);
    }
    console.log(group.name, 'by rank', totals.join(' '));
    save(`sets/${group.key}${suffix}.txt`, `${group.name}${part}: ${out.length} puzzles`, `${themes.map(theme => theme.name).join(', ')}. Positions from real games, each with the rating it earned from the players who tried it, from beginner to expert.`, out);
  }
}

const SET_FILES = DEFAULT_CATALOG.categories.map(group => `sets/${group.key}.txt`);
if (process.argv[3] === 'sets') await sets();
else if (process.argv[3] === 'more') await sets({ size: 600, suffix: '-2', part: ', part 2' });
else starter();
