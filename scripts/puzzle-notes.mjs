/**
 * The closing tip under each puzzle (English, Arabic), by idea. Most tips fit any puzzle of their idea. A tip
 * that names a piece, or something that happens on the board, is only used where it is true: see NEEDS.
 */
import { Chess } from 'chess.js';

export const NOTES = {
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

/** More closing notes for each idea (English, Arabic), so that a set of many puzzles does not repeat itself. */
export const MORE_NOTES = {
  mate1: [['Check the squares around the king, one by one. The mate is the move that leaves none.', 'افحص المربعات حول الملك واحدًا واحدًا. الكش مات هي النقلة التي لا تترك أي مربع.'], ['A protected queen next to the king is nearly always mate.', 'وزير محمي بجانب الملك يكون كش مات في أغلب الأحيان.'], ['Can it be blocked? Can it be taken? Can the king run? Three times no means mate.', 'هل يمكن صده؟ هل يمكن أخذه؟ هل يستطيع الملك الهرب؟ إن كان الجواب «لا» ثلاث مرات فهو كش مات.']],
  mate2: [['Ask what stops mate right now. Your first move removes it.', 'اسأل ما الذي يمنع كش مات الآن. نقلتك الأولى تزيله.'], ['Work out their best reply, not the one you hope for.', 'احسب أفضل رد لديهم، لا الرد الذي تتمناه.'], ['Sometimes the first move gives something away. The king pays for it.', 'أحيانًا تتنازل النقلة الأولى عن شيء، والملك يدفع الثمن.']],
  mate3: [['Each move should leave the king fewer squares than before.', 'كل نقلة يجب أن تترك للملك مربعات أقل من قبل.'], ['Calculate to the very end before you touch a piece.', 'احسب حتى النهاية قبل أن تلمس أي قطعة.'], ['Count your attackers near the king. Three are usually enough.', 'عُدّ قطعك المهاجمة قرب الملك. ثلاث تكفي عادة.']],
  backrank: [['Three pawns in front of a castled king are a wall on both sides.', 'ثلاثة بيادق أمام الملك المبيّت جدار من الجهتين.'], ['Look along every open file to the last rank.', 'انظر على طول كل عمود مفتوح حتى الصف الأخير.'], ['A rook that leaves its first rank leaves the king alone.', 'الرخ الذي يترك صفه الأول يترك الملك وحيدًا.']],
  fork: [['Knights fork best, but queens, pawns and even kings can do it too.', 'الحصان أفضل من يصنع الشوكة، لكن الوزير والبيدق وحتى الملك يستطيعون ذلك.'], ['A knight always attacks squares of the other colour. Two targets on one colour are in danger.', 'الحصان يهاجم دائمًا مربعات من اللون الآخر. هدفان على لون واحد في خطر.'], ['Before you fork, check that the forking piece cannot simply be taken.', 'قبل الشوكة تأكد أن القطعة التي تصنعها لا يمكن أخذها ببساطة.']],
  pin: [['Pieces in front of their own king are the first place to look.', 'القطع الواقفة أمام ملكها أول مكان تنظر إليه.'], ['A pin is worth little until you use it. Add one more attacker.', 'التثبيت لا يساوي الكثير حتى تستغله. أضف مهاجمًا آخر.'], ['Bishops, rooks and queens can pin. Follow their lines past the first piece.', 'الفيل والرخ والوزير تستطيع التثبيت. تتبع خطوطها إلى ما بعد القطعة الأولى.']],
  skewer: [['A skewer is a pin turned around: the bigger piece stands in front.', 'السيخ تثبيت معكوس: القطعة الأكبر تقف في الأمام.'], ['Rooks skewer along ranks and files, bishops along diagonals. Scan both.', 'الرخ يصنع السيخ على الصفوف والأعمدة، والفيل على الأقطار. افحصها كلها.'], ['In the endgame, checks from far away often win the piece behind the king.', 'في النهايات كثيرًا ما يكسب الكش من بعيد القطعة التي خلف الملك.']],
  discovered: [['Move the front piece with the biggest threat you can find. They can stop only one.', 'حرّك القطعة الأمامية بأكبر تهديد تجده. لن يستطيعوا إيقاف إلا واحد.'], ['A discovered check lets the moving piece take almost anything.', 'الكش المكشوف يسمح للقطعة المتحركة أن تأخذ أي شيء تقريبًا.'], ['See your own piece in the way? Ask where it could go with force.', 'ترى قطعتك تسد الطريق؟ اسأل إلى أين تستطيع الذهاب بقوة.']],
  doublecheck: [['Double check turns the strongest defender into a spectator.', 'الكش المزدوج يحوّل أقوى مدافع إلى متفرج.'], ['When the king must move, count the squares it has. Often there is only one.', 'حين يُجبر الملك على التحرك عُدّ مربعاته. غالبًا لا يوجد إلا واحد.'], ['Look for a check hiding behind a piece that can give check itself.', 'ابحث عن كش مختبئ خلف قطعة تستطيع هي نفسها أن تعطي كشًا.']],
  hanging: [['Most games are won by taking what was left unguarded.', 'أكثر المباريات تُكسب بأخذ ما تُرك بلا حراسة.'], ['Free is free, but look once for the trap before you take.', 'المجاني مجاني، لكن انظر مرة واحدة بحثًا عن الفخ قبل أن تأخذ.'], ['When a piece moves, it stops guarding something. Find out what.', 'حين تتحرك قطعة تتوقف عن حراسة شيء ما. اكتشف ما هو.']],
  trapped: [['Count the squares a piece can go to. When the answer is zero, attack it.', 'عُدّ المربعات التي تستطيع القطعة الذهاب إليها. حين يكون الجواب صفرًا هاجمها.'], ['A queen far from home can be caught by the smallest pieces.', 'الوزير البعيد عن بيته قد تصطاده أصغر القطع.'], ['Pawns build the best cages.', 'البيادق تبني أفضل الأقفاص.']],
  defender: [['Draw a line from each enemy piece to what it protects. Cut the most important one.', 'ارسم خطًا من كل قطعة للخصم إلى ما تحميه. اقطع أهم خط.'], ['An exchange is strong when the piece you take was holding something else.', 'التبادل قوي حين تكون القطعة التي تأخذها حامية لشيء آخر.'], ['If taking does not work at once, take the guard and try again.', 'إن لم ينجح الأخذ فورًا فخذ الحارس وحاول مرة أخرى.']],
  decoy: [['Which enemy piece holds everything together? Make it move.', 'أي قطعة للخصم تمسك كل شيء معًا؟ اجعلها تتحرك.'], ['The king can be lured too. A check it must capture is a leash.', 'الملك أيضًا يمكن استدراجه. كش يُجبر على أخذه كالحبل في عنقه.'], ['A good bait comes with a threat, so it cannot be ignored.', 'الطعم الجيد يأتي مع تهديد فلا يمكن تجاهله.']],
  sacrifice: [['A sacrifice is a calculation, not a gift. Know what you get back.', 'التضحية حساب وليست هدية. اعرف ما الذي سيعود إليك.'], ['If they can decline, check that line as well.', 'إن كان بإمكانهم الرفض فاحسب ذلك الخط أيضًا.'], ['Giving up the queen is easy when mate comes next.', 'التخلي عن الوزير سهل حين يأتي كش مات بعده.']],
  inbetween: [['Is there a check before you take back? Then the order matters.', 'هل هناك كش قبل أن تأخذ بالمقابل؟ إذن الترتيب مهم.'], ['What you can take back now, you can often still take back next move.', 'ما تستطيع أخذه الآن تستطيع غالبًا أخذه في النقلة التالية.'], ['In a long exchange, look for a better move at every step, not only the first.', 'في التبادل الطويل ابحث عن نقلة أفضل عند كل خطوة، لا الأولى فقط.']],
  quiet: [['The strongest threat is often the one that makes no noise.', 'أقوى تهديد هو غالبًا الذي لا يُحدث ضجيجًا.'], ['When they have no useful move, you have time. Use it.', 'حين لا يملك الخصم نقلة مفيدة فلديك وقت. استخدمه.'], ['Bring one more piece first. The attack will still be there.', 'أحضر قطعة أخرى أولًا. سيبقى الهجوم موجودًا.']],
  defence: [['Stay calm and list your moves. A hard position often has one good answer.', 'ابقَ هادئًا وعُدّ نقلاتك. للوضع الصعب غالبًا جواب جيد واحد.'], ['Cover the square they need most, and the attack has nowhere to land.', 'احمِ المربع الذي يحتاجونه أكثر، فلا يجد الهجوم مكانًا ينزل فيه.'], ['Giving back a little material can be the cheapest defence.', 'إرجاع بعض المادة قد يكون أرخص دفاع.']],
  stopmate: [['Guard the mating square, block the line, or give the king a way out.', 'احرس مربع الكش مات، أو سد الخط، أو افتح للملك مخرجًا.'], ['See a queen and a helper near your king? Stop and look for mate.', 'ترى وزيرًا ومساعدًا قرب ملكك؟ توقف وابحث عن كش مات.'], ['The best rescue stops the mate and attacks something at the same time.', 'أفضل إنقاذ يمنع الكش مات ويهاجم شيئًا في الوقت نفسه.']],
  defcheck: [['Taking the checking piece is the first answer to look at.', 'أخذ القطعة التي تعطي الكش هو أول جواب تنظر إليه.'], ['Before the king steps aside, see which check comes next.', 'قبل أن يبتعد الملك انظر أي كش سيأتي بعده.'], ['A block is good when the blocking piece is protected.', 'الصد جيد حين تكون القطعة التي تصد محمية.']],
  counter: [['Two kings are on the board. Is theirs safer than yours?', 'على الرقعة ملكان. هل ملكهم آمن أكثر من ملكك؟'], ['An attacker that is taken no longer attacks.', 'المهاجم الذي يؤخذ لا يهاجم بعد الآن.'], ['A pause in their attack is your chance. Use it with force.', 'أي توقف في هجومهم فرصتك. استغلها بقوة.']],
  opening: [['A king still in the middle is the best target in the opening.', 'الملك الباقي في الوسط أفضل هدف في الافتتاح.'], ['Greedy pawn hunting leaves pieces asleep at home.', 'الطمع في أكل البيادق يترك القطع نائمة في بيتها.'], ['Know why each opening move is played, and the traps explain themselves.', 'افهم لماذا تُلعب كل نقلة في الافتتاح، فتشرح الفخاخ نفسها.']],
  promotion: [['Before you push, see which square the pawn still has to cross.', 'قبل أن تدفع البيدق انظر أي مربع بقي عليه أن يعبره.'], ['Not every promotion needs a queen. Look at the knight as well.', 'ليست كل ترقية إلى وزير. انظر إلى الحصان أيضًا.'], ['A piece that blocks a pawn is busy. Attack it.', 'القطعة التي تسد طريق البيدق مشغولة. هاجمها.']],
  endgame: [['Passed pawns must be pushed, at the right moment.', 'البيادق السالكة يجب أن تتقدم، في اللحظة المناسبة.'], ['Put your rook behind the passed pawn, yours or theirs.', 'ضع رخك خلف البيدق السالك، لك كان أم للخصم.'], ['Ask which exchange you want. Some endings win themselves, some are drawn.', 'اسأل أي تبادل تريد. بعض النهايات تكسب نفسها، وبعضها تعادل.']],
};

/* ---------- Which tips need what on the board ---------- */

const SIDES = { w: 'b', b: 'w' };
const file = square => square.charCodeAt(0) - 97, rank = square => Number(square[1]);
const near = (a, b) => Math.max(Math.abs(file(a) - file(b)), Math.abs(rank(a) - rank(b))) === 1;
const men = (game, type, color) => game.board().flat().filter(p => p && p.type === type && (!color || p.color === color));
const kingOf = (game, color) => men(game, 'k', color)[0].square;
const check = move => /[+#]/.test(move.san);

/** What a tip may ask about: the learner's moves, the opponent's, and the boards before and after. */
function factsOf(line) {
  const me = line[0].color;
  const start = new Chess(line[0].before), end = new Chess(line.at(-1).after);
  return { me, foe: SIDES[me], start, end, first: line[0], last: line.at(-1), mine: line.filter(m => m.color === me), theirs: line.filter(m => m.color !== me) };
}

const NEEDS = {
  'A protected queen next to the king is nearly always mate.': ({ last, end, me, foe }) => (last.promotion || last.piece) === 'q' && near(last.to, kingOf(end, foe)) && end.attackers(last.to, me).length > 0,
  'Three pawns in front of a castled king are a wall on both sides.': ({ start, foe }) => {
    const king = kingOf(start, foe), up = foe === 'w' ? 1 : -1;
    return rank(king) === (foe === 'w' ? 1 : 8) && Math.abs(file(king) - 3.5) > 1 && men(start, 'p', foe).filter(p => near(p.square, king) && rank(p.square) === rank(king) + up).length >= (king[0] === 'a' || king[0] === 'h' ? 2 : 3);
  },
  'A rook that leaves its first rank leaves the king alone.': ({ start, foe }) => men(start, 'r', foe).some(r => rank(r.square) !== (foe === 'w' ? 1 : 8)),
  'No good checks? Look for the move that takes away the last escape.': ({ first }) => !check(first),
  'Giving up the queen is easy when mate comes next.': ({ mine, theirs, end }) => end.isCheckmate() && theirs.some(m => m.captured === 'q') && mine.length > 1,
  'A fork with check is the strongest kind: the king must answer first.': ({ mine }) => mine.some(check),
  'Knights fork best, but queens, pawns and even kings can do it too.': ({ mine }) => mine.some(m => 'nqpk'.includes(m.piece)),
  'A knight always attacks squares of the other colour. Two targets on one colour are in danger.': ({ mine }) => mine.some(m => m.piece === 'n'),
  'King and queen on one line is an invitation.': ({ start, foe }) => men(start, 'q', foe).length > 0,
  'In the endgame, checks from far away often win the piece behind the king.': ({ mine, foe }) => mine.some(m => 'rbq'.includes(m.piece) && check(m) && !near(m.to, kingOf(new Chess(m.after), foe))),
  'A queen far from home can be caught by the smallest pieces.': ({ mine }) => mine.some(m => m.captured === 'q'),
  'Pawns build the best cages.': ({ mine }) => mine.some(m => m.piece === 'p'),
  'The king can be lured too. A check it must capture is a leash.': ({ theirs }) => theirs.some(m => m.piece === 'k' && m.captured),
  'An exchange is strong when the piece you take was holding something else.': ({ mine }) => Boolean(mine[0].captured),
  'Is there a check before you take back? Then the order matters.': ({ first }) => check(first),
  'See a queen and a helper near your king? Stop and look for mate.': ({ start, foe }) => men(start, 'q', foe).length > 0,
  'A block is good when the blocking piece is protected.': ({ first }) => first.piece !== 'k' && !first.captured,
  'Before the king steps aside, see which check comes next.': ({ first }) => first.piece === 'k',
  'The first safe square is not always the safest one.': ({ first }) => first.piece === 'k',
  'An attacker that is taken no longer attacks.': ({ mine }) => mine.some(m => m.captured),
  'Can you take the attacker? Look there first.': ({ mine }) => mine.some(m => m.captured),
  'A check of your own buys you a move.': ({ mine }) => mine.some(check),
  'Early on, f2 and f7 are guarded only by the king.': ({ mine, foe }) => mine.some(m => m.to === (foe === 'w' ? 'f2' : 'f7')),
  'A king still in the middle is the best target in the opening.': ({ start, foe }) => 'de'.includes(kingOf(start, foe)[0]),
  'Not every promotion needs a queen. Look at the knight as well.': ({ mine }) => mine.some(m => m.promotion && m.promotion !== 'q'),
  'Passed pawns must be pushed, at the right moment.': ({ mine }) => mine.some(m => m.piece === 'p'),
  'Put your rook behind the passed pawn, yours or theirs.': ({ start }) => men(start, 'r').length > 0 && men(start, 'p').length > 0,
  'In the endgame the king is a fighting piece. Use it.': ({ mine }) => mine.some(m => m.piece === 'k'),
};
export const NOTE_NEEDS = NEEDS;

/** Does this tip (its English text) hold for the solution `line` (chess.js moves, the learner's first)? */
export const noteFits = (english, line) => !NEEDS[english] || Boolean(NEEDS[english](factsOf(line)));
/** Tip number `i` of the list, or the next one that holds for this puzzle. */
export function noteFor(notes, i, line) {
  for (let n = 0; n < notes.length; n++) { const note = notes[(i + n) % notes.length]; if (noteFits(note[0], line)) return note; }
  return notes[i % notes.length];
}
