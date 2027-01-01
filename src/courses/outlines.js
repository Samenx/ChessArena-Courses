/**
 * Ready outlines for a new book: chapter and lesson titles the author fills in. Titles only, so nothing
 * of ours can be published by mistake: an empty lesson keeps the book from being sent for review.
 */
const OUTLINES = {
  blank: { en: [['Chapter 1', ['Untitled lesson']]], ar: [['الفصل 1', ['درس بلا عنوان']]] },
  opening: {
    en: [['The main idea', ['Why play this opening', 'The first moves', 'Where the pieces go']], ['The main line', ['The main line, move by move', 'The plan after the opening']], ['When they play something else', ['Their most common reply', 'Traps to know']], ['Model games', ['A model game', 'Test yourself']]],
    ar: [['الفكرة الأساسية', ['لماذا نلعب هذا الافتتاح', 'النقلات الأولى', 'أين نضع القطع']], ['الخط الرئيسي', ['الخط الرئيسي نقلة بنقلة', 'الخطة بعد الافتتاح']], ['إذا لعب الخصم شيئًا آخر', ['الرد الأكثر شيوعًا', 'فخاخ يجب أن تعرفها']], ['مباريات نموذجية', ['مباراة نموذجية', 'اختبر نفسك']]],
  },
  tactics: {
    en: [['The idea', ['How to spot it', 'Three easy examples']], ['Practice', ['Warm-up', 'Medium', 'Hard']], ['In real games', ['From a real game', 'Final test']]],
    ar: [['الفكرة', ['كيف تلاحظها', 'ثلاثة أمثلة سهلة']], ['التدريب', ['تمارين سهلة', 'تمارين متوسطة', 'تمارين صعبة']], ['في المباريات', ['من مباراة حقيقية', 'الاختبار الأخير']]],
  },
  endgame: {
    en: [['What you must know', ['The winning position', 'The drawing position']], ['The method', ['Step by step', 'The usual mistakes']], ['Practice', ['Win this position', 'Save this position', 'From a real game']]],
    ar: [['ما يجب أن تعرفه', ['الوضعية الرابحة', 'وضعية التعادل']], ['الطريقة', ['خطوة بخطوة', 'الأخطاء الشائعة']], ['التدريب', ['اربح هذه الوضعية', 'أنقذ هذه الوضعية', 'من مباراة حقيقية']]],
  },
};

export const OUTLINE_KEYS = Object.keys(OUTLINES);

/** The chapters of an outline as the importer inserts them, or null for an unknown name. */
export function outlineChapters(key, language = 'en') {
  if (!Object.hasOwn(OUTLINES, key)) return null;
  return OUTLINES[key][language === 'ar' ? 'ar' : 'en'].map(([title, lessons]) => ({ title, lessons: lessons.map(name => ({ title: name, intro: '', pages: [], content: [] })) }));
}
