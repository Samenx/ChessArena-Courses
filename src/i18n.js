import { AR_EXTRA, AR_PATTERNS } from './i18n.ar.js';
import { AR_BOTS, AR_BOTS_PATTERNS } from './i18n.bots.ar.js';
import { AR_EVENTS, AR_EVENTS_PATTERNS } from './i18n.events.ar.js';

const ar = {
  'Course store':'متجر الدورات','Inside the course':'محتويات الدورة','Interactive lesson':'درس تفاعلي','Study at your pace':'تعلّم بإيقاعك','Chapter contents':'محتويات الفصل','This course has no lesson content yet.':'لا يحتوي هذا الدرس على محتوى بعد.','Position':'الموقف','White to move':'الأبيض يلعب','Black to move':'الأسود يلعب','Chess exercise':'تمرين شطرنج','Line complete':'اكتمل الخط','Play the move you think is best':'العب النقلة الأفضل في رأيك','Choose a move on the board.':'اختر نقلة على الرقعة.','Exercise complete.':'اكتمل التمرين.','Exercise completed earlier.':'أكملت التمرين سابقًا.','Completed':'مكتمل','move played':'نقلة لُعبت','moves played':'نقلات لُعبت','One correct move:':'إحدى النقلات الصحيحة:','COMPLETE':'مكتمل','YOUR TURN':'دورك','Previous decision':'القرار السابق','Restart exercise':'أعد التمرين','Try the position':'جرّب الوضعية','What you’ll learn':'ما ستتعلمه','Lifetime access · Digital course':'وصول دائم · دورة رقمية','Course overview':'نظرة عامة على الدورة','Study each page in order, or choose a page below.':'ادرس الصفحات بالترتيب أو اختر صفحة أدناه.','POSITION IDEA':'فكرة الوضعية','MAIN LINE':'الخط الرئيسي','Replay main line':'أعد تشغيل الخط الرئيسي','Recall this line':'تذكّر هذا الخط','Start line training':'ابدأ التدريب على الخط','Next lesson':'الدرس التالي','Finish course':'إنهاء الدورة','Previous':'السابق','Free':'مجانًا','Enroll free':'التحق مجانًا','New course':'دورة جديدة','Course contents':'محتويات الدورة','About this course':'عن هذه الدورة','Course language':'لغة الدورة','guided lessons':'دروس إرشادية','chapters':'فصول','level':'المستوى',
  'Courses':'الدورات','My Library':'مكتبتي','Study':'تعلّم','Practice':'تدريب','Admin studio':'استوديو الإدارة',
  'Search courses':'ابحث عن الدورات','Sign in':'تسجيل الدخول','Sign up':'إنشاء حساب','Explore the bookstore':'استكشف الدورات',
  'Go to my library':'انتقل إلى مكتبتي','Create a free account':'أنشئ حسابًا مجانيًا','Better chess starts':'تبدأ الشطرنج الأفضل',
  'with understanding.':'بالفهم.','Study ideas from great players, explore every move on the board, and build a chess library that stays with you.':'تعلّم أفكار كبار اللاعبين، واستكشف النقلات على الرقعة، وابنِ مكتبة شطرنج ترافقك.',
  'Books built to be studied':'كتب صُممت للتعلّم','Clear chapters and lessons, each paired with the position.':'فصول ودروس واضحة مرتبطة بالموقف على الرقعة.','Learn by doing':'تعلّم بالممارسة',
  'Play through lines, train your recall, and review what you’ve learned.':'تابع الخطوط، ودرّب ذاكرتك، وراجع ما تعلّمته.','Your personal library':'مكتبتك الشخصية','Keep the books you own together with your learning progress.':'اجمع كتبك وتقدّمك في مكان واحد.',
  'Choose your next study':'اختر درسك التالي','Browse all courses':'تصفّح جميع الدورات','Start building your chess library.':'ابدأ ببناء مكتبة الشطرنج الخاصة بك.','Open my library':'افتح مكتبتي',
  'Welcome back to the board.':'مرحبًا بعودتك إلى الرقعة.','Your books, your lines, your next idea.':'كتبك وخطوطك وفكرتك التالية.','Continue learning from your personal chess library.':'تابع التعلّم من مكتبة الشطرنج الخاصة بك.',
  'Email address':'البريد الإلكتروني','Password':'كلمة المرور','Your password':'كلمة المرور','New to Chess Arena?':'جديد في Chess Arena؟','Create an account':'إنشاء حساب','Back to home':'العودة للرئيسية',
  'Make room for a better move.':'افسح المجال لنقلة أفضل.','Sign up to keep your chess books and learning in one place.':'أنشئ حسابًا لتجمع كتب الشطرنج وتعلّمك في مكان واحد.','Your name':'اسمك','Name':'الاسم','At least 8 characters':'٨ أحرف على الأقل',
  'Already have an account?':'لديك حساب بالفعل؟','Account settings':'إعدادات الحساب','Sign out':'تسجيل الخروج','Shopping cart':'سلة التسوق','Your cart is empty':'سلتك فارغة','Order summary':'ملخص الطلب',
  'My library':'مكتبتي','Pick up where you left off, or review a line you have learned.':'تابع من حيث توقفت، أو راجع خطًا تعلّمته.','Practice saved lines':'تدرّب على الخطوط المحفوظة','Start learning':'ابدأ التعلّم','Continue learning':'تابع التعلّم',
  'Mark lesson complete':'أكمل الدرس','Lesson complete':'اكتمل الدرس','Previous':'السابق','Next lesson':'الدرس التالي','Finish course':'إنهاء الدورة','Previous sector':'القسم السابق','Next sector':'القسم التالي','Flip board':'اقلب الرقعة','Review line':'راجع الخط',
  'Start from beginning':'ابدأ من البداية','Browse the store':'تصفّح المتجر','Course at a glance':'لمحة عن الدورة','Course contents':'محتويات الدورة','About this course':'عن هذه الدورة','Course language':'لغة الدورة','English':'الإنجليزية','Arabic':'العربية','Your progress':'تقدّمك','Continue studying':'تابع التعلّم','Chapter':'الفصل','lessons':'دروس','Lesson':'الدرس',
  'Paid checkout is currently unavailable.':'الدفع للدورات المدفوعة غير متاح حاليًا.','Paid checkout is unavailable until a payment provider is configured. Your cart is saved.':'الدفع غير متاح حتى إعداد مزوّد دفع. ستبقى سلتك محفوظة.','No payment was taken and no courses were added to your library.':'لم يتم تحصيل أي مبلغ ولم تتم إضافة دورات إلى مكتبتك.','Checkout unavailable':'إتمام الشراء غير متاح','Back to cart':'العودة إلى السلة',
  'White':'الأبيض','Black':'الأسود','to play':'يلعب','Your move':'دورك','Find the best move':'ابحث عن أفضل نقلة','Find the best move for':'ابحث عن أفضل نقلة لـ','Moves played':'النقلات الملعوبة','Correct.':'صحيح.','not the move':'ليست النقلة المطلوبة','not this time':'ليس هذه المرة','The move here is':'النقلة هنا هي','Play it to continue.':'العبها للمتابعة.','Try again.':'حاول مرة أخرى.','Your move again.':'دورك مرة أخرى.','Solved on the first try':'حُلّ من المحاولة الأولى','Solved':'تم الحل','Continue when you are ready.':'تابع عندما تكون مستعدًا.','You solved this before. Play it again or continue.':'حللت هذا التمرين سابقًا. العبه مجددًا أو تابع.','Show a hint':'أظهر تلميحًا','Take back':'تراجع','Start again':'ابدأ من جديد','Play through the moves':'تابع النقلات','Study the position':'ادرس الوضعية','Press → or play the next move on the board.':'اضغط → أو العب النقلة التالية على الرقعة.','That is not the move in this line. Use the arrow to see it.':'هذه ليست النقلة في هذا الخط. استخدم السهم لرؤيتها.','Continue':'متابعة','Back':'رجوع','Skip for now':'تخطَّ الآن','Finish lesson':'إنهاء الدرس','Contents':'المحتويات','Step':'الخطوة','Lesson complete':'اكتمل الدرس','Course complete':'اكتملت الدورة','Exercises solved':'التمارين المحلولة','Back to the book':'العودة إلى الكتاب','Exercises to finish':'تمارين متبقية','This lesson has no content yet.':'لا يحتوي هذا الدرس على محتوى بعد.','Continue studying':'تابع التعلّم','Studio':'الاستوديو',
  'Play':'العب','’s moves on the board —':' على الرقعة —','answers automatically. Or press → to watch.':'يرد تلقائيًا. أو اضغط → للمشاهدة.','Sound on':'الصوت مفعّل','Sound off':'الصوت متوقف',
  'Regular price':'السعر الأصلي','Follow us':'تابعنا','Contact us':'تواصل معنا','Learn':'تعلّم','Help':'المساعدة','All courses':'جميع الدورات','All rights reserved.':'جميع الحقوق محفوظة.','Terms of Service':'شروط الاستخدام','Privacy Policy':'سياسة الخصوصية','Refund Policy':'سياسة الاسترداد','Legal':'الشؤون القانونية','Last updated':'آخر تحديث','By continuing you agree to our':'بالمتابعة فإنك توافق على',', ':'، ','and':'و','e.g. your own username':'مثل اسم المستخدم الخاص بك','Bots imitate the style in public games. They are not the real player, and we are not affiliated with the player, Lichess or Chess.com. A player who wants their bot removed can ask us through Help and support.':'تحاكي الروبوتات الأسلوب الظاهر في المباريات العامة. إنها ليست اللاعب الحقيقي، ولسنا تابعين للاعب ولا لـ Lichess أو Chess.com. يمكن لأي لاعب يريد حذف روبوته أن يطلب ذلك عبر صفحة المساعدة والدعم.','Phone':'الهاتف','Email':'البريد الإلكتروني','Address':'العنوان','Report a problem':'الإبلاغ عن مشكلة',
  'Quiz':'اختبار','choose all that apply':'اختر كل الإجابات الصحيحة','Answers':'الإجابات','Check answer':'تحقق من الإجابة','Not quite':'ليس تمامًا','Correct on the first try':'صحيح من المحاولة الأولى','Correct':'صحيح','You answered this before. Answer again or continue.':'أجبت عن هذا السؤال سابقًا. أجب مجددًا أو تابع.','This question is not ready yet.':'هذا السؤال غير جاهز بعد.',
  'Page':'الصفحة','of':'من','Lesson pages':'صفحات الدرس','Previous page':'الصفحة السابقة','Next page':'الصفحة التالية','Exercise completed':'اكتمل التمرين','Your cart':'سلة التسوق'
};

Object.assign(ar, AR_EXTRA);
// bot phrases never replace an existing translation used elsewhere
for (const [key, value] of Object.entries(AR_BOTS)) if (!(key in ar)) ar[key] = value;
for (const [key, value] of Object.entries(AR_EVENTS)) if (!(key in ar)) ar[key] = value;
const PATTERNS = [...AR_PATTERNS, ...AR_BOTS_PATTERNS, ...AR_EVENTS_PATTERNS];

/** Fill {name} placeholders. */
const fill = (text, params) => (params ? String(text).replace(/\{(\w+)\}/g, (m, key) => (params[key] ?? m)) : text);

/**
 * Translate a phrase. Unknown text (an author's own words) comes back unchanged.
 * Phrases with variable parts use placeholders: t('{n} lessons', { n: 4 }).
 * Messages that arrive whole from the server are matched against AR_PATTERNS.
 */
export function translate(value, language = 'en', params) {
  if (language !== 'ar' || typeof value !== 'string') return fill(value, params);
  if (ar[value]) return fill(ar[value], params);
  for (const [pattern, replacement] of PATTERNS) if (pattern.test(value)) return value.replace(pattern, replacement);
  return fill(value, params);
}

/** Translate using the document's current language; safe to call from any component. */
export function t(value, params) {
  const language = typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en';
  return translate(value, language, params);
}

/** Pick the singular or plural phrase, then translate it. Arabic uses its own wording for 1, 2 and many. */
export function tn(count, one, many, params = {}) {
  return t(Number(count) === 1 ? one : many, { n: count, ...params });
}

export function directionFor(language) {
  return language === 'ar' ? 'rtl' : 'ltr';
}

const AUTHORED_KEYS = new Set(['title', 'subtitle', 'text', 'body', 'label', 'caption', 'explanation', 'incorrectFeedback', 'hint', 'feedback', 'question', 'answer', 'about', 'prompt']);

/**
 * Translate the built-in default wording inside admin-editable content (home page, footer, FAQ).
 * Text the admin wrote themselves is not in the dictionary, so it is shown exactly as written.
 */
export function tDeep(value, key = '') {
  if (typeof value === 'string') return AUTHORED_KEYS.has(key) ? t(value) : value;
  if (Array.isArray(value)) return value.map(item => tDeep(item, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tDeep(v, k)]));
  return value;
}
