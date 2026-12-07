/*
 * Arabic wording for the learner-facing application, added to the base dictionary in i18n.js.
 * Keys are the exact English text passed to t(); {name} placeholders are filled at runtime.
 */
export const AR_EXTRA = {
  // ---- general / navigation
  'on time': 'بانتهاء الوقت', 'Time left': 'الوقت المتبقي', 'Clock': 'الساعة', 'No clock': 'بلا ساعة', 'Take-backs are off in games with a clock.': 'التراجع غير متاح في المباريات ذات الساعة.', 'Your time ran out.': 'انتهى وقتك.',
  'Puzzle of the day': 'لغز اليوم', 'From {course}': 'من {course}',
  'About {n} minute left.': 'بقيت دقيقة تقريبًا.', 'About {n} minutes left.': 'بقيت {n} دقائق تقريبًا.', 'Notify me when it is ready': 'نبّهني عندما يجهز', 'We will notify you when it is ready, if this tab is still open.': 'سننبّهك عندما يجهز، إن بقيت هذه الصفحة مفتوحة.', '{name} is ready to play.': '{name} جاهز للعب.',
  'Loading': 'جارٍ التحميل', 'You are offline. Your progress and edits will be saved when the connection returns.': 'أنت غير متصل. سيُحفظ تقدّمك وتعديلاتك عند عودة الاتصال.',
  'continue': 'متابعة', 'steps': 'الخطوات', 'flip board': 'اقلب الرقعة',
  'Mon': 'الإثنين', 'Tue': 'الثلاثاء', 'Wed': 'الأربعاء', 'Thu': 'الخميس', 'Fri': 'الجمعة', 'Sat': 'السبت', 'Sun': 'الأحد',
  'Your learning': 'تعلّمك', '{n}-day streak': 'سلسلة {n} أيام', 'No streak yet': 'لا سلسلة بعد', 'Study today to keep it going.': 'تعلّم اليوم لتستمر السلسلة.', 'You studied today.': 'تعلّمت اليوم.', 'Solve one exercise or step to start a streak.': 'حل تمرينًا أو خطوة لتبدأ سلسلة.',
  'Best: {n} days': 'الأفضل: {n} أيام', 'This week': 'هذا الأسبوع', 'studied': 'تعلّمت', 'not studied': 'لم تتعلّم', 'Weekly goal reached. Well done!': 'حققت هدف الأسبوع. أحسنت!', '{n} of {goal} days this week': '{n} من {goal} أيام هذا الأسبوع', 'Goal': 'الهدف',
  '{n} day a week': 'يوم واحد في الأسبوع', '{n} days a week': '{n} أيام في الأسبوع', 'Lessons completed': 'الدروس المكتملة', 'Line reviews': 'مراجعات الخطوط', 'Courses finished': 'الدورات المنجزة',
  'Suggested level: {level}': 'المستوى المقترح: {level}', 'You solved {n} of {total} puzzles on the first try.': 'حللت {n} من {total} ألغاز من المحاولة الأولى.', 'Use this level': 'استخدم هذا المستوى', 'Choose myself': 'سأختار بنفسي',
  'Puzzle {n} of {total}': 'اللغز {n} من {total}', 'Next puzzle': 'اللغز التالي', 'Skip this one': 'تخطَّ هذا اللغز', 'Stop the check': 'أوقف الاختبار', 'Not sure?': 'لست متأكدًا؟', 'Take a 2-minute level check (5 puzzles)': 'خذ اختبار مستوى من دقيقتين (5 ألغاز)',
  'Checkmate in one': 'كش مات في نقلة', 'Checkmate in two': 'كش مات في نقلتين', 'Win material': 'اكسب قطعة', 'Not this one. Look for something forcing.': 'ليست هذه. ابحث عن نقلة مُجبرة.',
  'The black king is boxed in by its own pawns.': 'الملك الأسود محاصر ببيادقه.', 'f7 is defended only by the king.': 'المربع f7 لا يحميه إلا الملك.', 'One knight move can attack two pieces at once.': 'نقلة حصان واحدة يمكنها مهاجمة قطعتين معًا.',
  'The king has no squares. Which piece can still reach it?': 'لا مربعات للملك. أي قطعة ما زالت تستطيع الوصول إليه؟', 'Give up the queen to make the black rook block its own king.': 'ضحِّ بالوزير لتجبر الرخ الأسود على سد طريق ملكه.',
  '{n} out of 5 stars': '{n} من 5 نجوم', 'Your rating': 'تقييمك', '{n} star': 'نجمة واحدة', '{n} stars': '{n} نجوم', 'Choose a rating from 1 to 5 stars.': 'اختر تقييمًا من نجمة إلى 5 نجوم.',
  'Thank you for your review.': 'شكرًا على مراجعتك.', 'Delete your review?': 'حذف مراجعتك؟', 'Learner reviews': 'مراجعات المتعلّمين', '{n} rating': 'تقييم واحد', '{n} ratings': '{n} تقييمات', 'Ratings by stars': 'التقييمات حسب النجوم',
  'Edit your review': 'عدّل مراجعتك', 'How was this course?': 'كيف كانت هذه الدورة؟', 'What helped you most? Who would you recommend it to? (optional)': 'ما الذي أفادك أكثر؟ لمن تنصح بها؟ (اختياري)', 'Publish review': 'انشر المراجعة', 'Cancel': 'إلغاء', 'Edit': 'تعديل', 'Your review': 'مراجعتك', 'About the instructor': 'عن المدرّب',
  '{n} due': '{n} مستحقة', 'Due for review': 'مستحق للمراجعة', 'Start review': 'ابدأ المراجعة', 'Next due line': 'الخط المستحق التالي', 'new': 'جديد', 'and {n} more': 'و{n} أخرى', 'next {date}': 'التالية {date}',
  'You will see this line again tomorrow.': 'سترى هذا الخط مجددًا غدًا.', 'Clean recall. Next review in {n} day.': 'تذكّر بلا أخطاء. المراجعة التالية بعد يوم واحد.', 'Clean recall. Next review in {n} days.': 'تذكّر بلا أخطاء. المراجعة التالية بعد {n} أيام.',
  'Move your pawn.': 'حرّك بيدقك.', 'Move your knight.': 'حرّك حصانك.', 'Move your bishop.': 'حرّك فيلك.', 'Move your rook.': 'حرّك رخّك.', 'Move your queen.': 'حرّك وزيرك.', 'Move your king.': 'حرّك ملكك.', 'Move your piece.': 'حرّك قطعتك.',
  'Take it to': 'انقلها إلى', 'The move is': 'النقلة هي', 'Show the move': 'أظهر النقلة', 'More help': 'مساعدة إضافية',
  'Your email address is confirmed.': 'تم تأكيد بريدك الإلكتروني.', 'We sent you a new confirmation email.': 'أرسلنا إليك رسالة تأكيد جديدة.', 'Email sent': 'أُرسلت الرسالة', 'Send the email again': 'أعد إرسال الرسالة',
  'Confirm your email address so you can always recover your account. Open the link we emailed to {email}.': 'أكّد بريدك الإلكتروني لتتمكن دائمًا من استعادة حسابك. افتح الرابط الذي أرسلناه إلى {email}.',
  'If an account uses this address, we have emailed it a link to choose a new password. The link works for one hour. Check your spam folder too.': 'إن كان هناك حساب بهذا العنوان فقد أرسلنا إليه رابطًا لاختيار كلمة مرور جديدة. يعمل الرابط لمدة ساعة. تحقّق من مجلد الرسائل غير المرغوب فيها أيضًا.',
  'Cart': 'السلة', 'Account': 'الحساب', 'Page not found': 'الصفحة غير موجودة', 'Browse courses': 'تصفّح الدورات', 'Go to the home page': 'اذهب إلى الصفحة الرئيسية',
  'This address does not match any page. The course may have been moved or unpublished.': 'هذا العنوان لا يطابق أي صفحة. ربما نُقلت الدورة أو أُلغي نشرها.',
  'Close': 'إغلاق', 'Dismiss': 'إخفاء', 'Menu': 'القائمة', 'Main': 'الرئيسية', 'Get started': 'ابدأ هنا', 'Cart, {n} items': 'السلة، {n} عناصر',
  'Light theme': 'الوضع الفاتح', 'Dark theme': 'الوضع الداكن', 'Toggle theme': 'تبديل المظهر', 'Language': 'اللغة', 'Cart and orders': 'السلة والطلبات',
  'Help and support': 'المساعدة والدعم', 'Footer': 'تذييل الصفحة', 'Skip to content': 'انتقل إلى المحتوى', 'Getting started': 'البداية',
  'Delete': 'حذف', 'Remove': 'إزالة', 'Change': 'تغيير', 'Apply': 'تطبيق', 'Send': 'إرسال', 'Sending…': 'جارٍ الإرسال…', 'optional': 'اختياري', 'or': 'أو',
  'Try again': 'حاول مرة أخرى', 'Again': 'مرة أخرى', 'Stop': 'إيقاف', 'Undo': 'تراجع', 'Clear': 'مسح', 'Progress': 'التقدم', 'Chessboard': 'رقعة الشطرنج',
  'The server could not be reached': 'تعذّر الاتصال بالخادم', 'Check your internet connection, then reload the page.': 'تحقّق من اتصالك بالإنترنت، ثم أعد تحميل الصفحة.',
  'Choose a file smaller than 25 MB.': 'اختر ملفًا أصغر من 25 ميغابايت.', 'Upload failed.': 'فشل الرفع.', 'The request failed. Please try again.': 'تعذّر تنفيذ الطلب. حاول مرة أخرى.',
  'Admin': 'مشرف', 'Student': 'طالب', 'Published': 'منشور', 'Archived': 'مؤرشف', 'Draft': 'مسودة',

  // ---- counts (singular / plural)
  '{n} lesson': 'درس واحد', '{n} lessons': '{n} دروس', '{n} chapter': 'فصل واحد', '{n} chapters': '{n} فصول',
  '{n} exercise': 'تمرين واحد', '{n} exercises': '{n} تمارين', '{n} step': 'خطوة واحدة', '{n} steps': '{n} خطوات',
  '{n} to solve': '{n} للحل', '{n} free sample lesson': 'درس تجريبي مجاني واحد', '{n} free sample lessons': '{n} دروس تجريبية مجانية',
  '{n} badge': 'شارة واحدة', '{n} badges': '{n} شارات', '{n} hour': 'ساعة واحدة', '{n} hours': '{n} ساعات', '{n} min': '{n} دقيقة',
  'No lessons yet': 'لا توجد دروس بعد',

  // ---- categories, levels, statuses
  'All': 'الكل', 'Openings': 'الافتتاحيات', 'Middlegame': 'وسط اللعب', 'Tactics': 'التكتيك', 'Strategy': 'الاستراتيجية', 'Endgames': 'النهايات',
  'Beginner': 'مبتدئ', 'Intermediate': 'متوسط', 'Advanced': 'متقدم', 'All levels': 'كل المستويات', 'Category': 'الفئة', 'Level': 'المستوى',
  'paid': 'مدفوع', 'test': 'تجريبي', 'pending': 'قيد الانتظار', 'pending payment': 'بانتظار الدفع', 'refunded': 'مُسترد', 'failed': 'فشل', 'cancelled': 'ملغى',

  // ---- toasts and app messages
  'Progress could not be saved: {reason}': 'تعذّر حفظ التقدم: {reason}', 'Bookmarked.': 'تمت إضافة الإشارة المرجعية.',
  'Added to your library. Enjoy the course!': 'أُضيفت إلى مكتبتك. استمتع بالدورة!', 'The courses are in your library.': 'الدورات الآن في مكتبتك.',
  'Your account is ready.': 'حسابك جاهز.', 'Welcome back.': 'مرحبًا بعودتك.', 'You are signed out.': 'تم تسجيل خروجك.', 'Admin access required.': 'هذه الصفحة للمشرفين فقط.',
  'This book has no lessons yet.': 'لا يحتوي هذا الكتاب على دروس بعد.', 'Add this book to your library to start reading.': 'أضف هذا الكتاب إلى مكتبتك لتبدأ القراءة.',
  'Add this book to your library to open this lesson.': 'أضف هذا الكتاب إلى مكتبتك لفتح هذا الدرس.', 'Sign in to add this free course to your library.': 'سجّل الدخول لإضافة هذه الدورة المجانية إلى مكتبتك.',
  'Added to your cart.': 'أُضيفت إلى سلتك.', 'Your new password is saved. Welcome back.': 'تم حفظ كلمة المرور الجديدة. مرحبًا بعودتك.',
  'Add the course to my cart': 'أضف الدورة إلى سلتي', 'Add the full course to my library — free': 'أضف الدورة كاملة إلى مكتبتي — مجانًا',
  'You earned a badge!': 'حصلت على شارة!', 'See all my badges': 'عرض كل شاراتي', 'Congratulations — you finished the course and passed its quizzes.': 'تهانينا — أنهيت الدورة واجتزت اختباراتها.',
  'Book deleted.': 'تم حذف الكتاب.', 'Home page image saved.': 'تم حفظ صورة الصفحة الرئيسية.', 'Brand saved.': 'تم حفظ الهوية.', 'Home page saved.': 'تم حفظ الصفحة الرئيسية.',
  'Help page saved.': 'تم حفظ صفحة المساعدة.', 'Backgrounds saved.': 'تم حفظ الخلفيات.', 'Footer saved.': 'تم حفظ التذييل.', 'Currency saved.': 'تم حفظ العملة.', 'Role updated.': 'تم تحديث الدور.',

  // ---- course cards, catalogue, course page
  'Free sample': 'عينة مجانية', 'Badge': 'شارة', 'Interactive books on every phase of the game.': 'كتب تفاعلية تغطي كل مراحل اللعبة.', 'Help me choose': 'ساعدني في الاختيار',
  'No courses match': 'لا توجد دورات مطابقة', 'Clear filters': 'مسح عوامل التصفية', 'Nothing found for “{query}”.': 'لا توجد نتائج لـ «{query}».', 'Try another category or level.': 'جرّب فئة أو مستوى آخر.',
  'You are an author of this book.': 'أنت مؤلف هذا الكتاب.', 'Edit in Studio': 'تحرير في الاستوديو', 'Read as a student': 'اقرأ كطالب', 'This course is being prepared.': 'يجري إعداد هذه الدورة.',
  'Add to my library — free': 'أضف إلى مكتبتي — مجانًا', 'In your cart': 'في سلتك', 'Add to cart': 'أضف إلى السلة', 'Promo codes can be applied in the cart.': 'يمكن استخدام رموز الخصم في السلة.',
  'Draft.': 'مسودة.', 'Only you can see this page.': 'أنت وحدك ترى هذه الصفحة.', 'Back to Studio': 'العودة إلى الاستوديو', 'by {author}': 'تأليف {author}',
  'About {hours} to finish': 'نحو {hours} لإنهائها', 'Completion badge': 'شارة الإتمام', 'Also in': 'متوفرة أيضًا بـ', 'included with your course': 'مشمولة مع دورتك',
  'Your notes and bookmarks': 'ملاحظاتك وإشاراتك المرجعية', 'The author is preparing the contents.': 'يُعدّ المؤلف المحتوى.', 'Free preview': 'معاينة مجانية', 'Try a free lesson': 'جرّب درسًا مجانيًا',

  // ---- progress & badge goals
  'topics completed': 'مواضيع مكتملة', 'lessons completed': 'دروس مكتملة', 'exercises and quizzes solved': 'تمارين واختبارات محلولة', 'quiz score': 'نتيجة الاختبارات',
  'Topics': 'المواضيع', 'Skills this course builds': 'المهارات التي تبنيها هذه الدورة', 'Badge earned': 'تم الحصول على الشارة', 'Earn the badge': 'احصل على الشارة',
  'Finish every lesson': 'أنهِ كل الدروس', 'Answer at least {pct}% of the quizzes': 'أجب عن {pct}% من الاختبارات على الأقل', 'Pass the final quiz': 'اجتز الاختبار النهائي',
  'The badge shows your name and the course title, and you can save it as an image.': 'تحمل الشارة اسمك وعنوان الدورة، ويمكنك حفظها كصورة.',

  // ---- library & account
  'last opened {date}': 'آخر فتح {date}', '{done} of {total} lessons': '{done} من {total} دروس', 'topics': 'مواضيع', 'solved': 'محلولة', 'quizzes': 'الاختبارات',
  'Your library is empty': 'مكتبتك فارغة', 'Free courses you add and books you buy appear here, with your progress.': 'تظهر هنا الدورات المجانية التي تضيفها والكتب التي تشتريها، مع تقدّمك.',
  'Your skills': 'مهاراتك', 'Your badges': 'شاراتك', 'Order history': 'سجل الطلبات', 'Your books and progress': 'كتبك وتقدّمك', 'Lines you saved to drill': 'الخطوط التي حفظتها للتدريب',
  'Your basket and past orders': 'سلتك وطلباتك السابقة', 'Questions, problems and account recovery': 'أسئلة ومشكلات واستعادة الحساب',

  // ---- cart
  'Promo code': 'رمز الخصم', 'Subtotal': 'المجموع الفرعي', 'Total': 'الإجمالي', 'Get these courses for free': 'احصل على هذه الدورات مجانًا', 'Sign in to use the code': 'سجّل الدخول لاستخدام الرمز',

  // ---- auth & recovery
  'Keep your books, progress and saved lines in one place.': 'احفظ كتبك وتقدّمك وخطوطك في مكان واحد.', 'Sign up with Google': 'أنشئ حسابًا عبر Google', 'Continue with Google': 'المتابعة عبر Google',
  'Forgot your password?': 'نسيت كلمة المرور؟', 'Need help?': 'تحتاج مساعدة؟', 'Recover your account': 'استعادة حسابك', 'Back to sign in': 'العودة لتسجيل الدخول',
  'Enter the email address of your account. Your books and progress stay safe while you recover it.': 'أدخل البريد الإلكتروني لحسابك. تبقى كتبك وتقدّمك محفوظة أثناء الاستعادة.',
  'Anything we should know?': 'هل هناك ما يجب أن نعرفه؟', 'Request a reset link': 'اطلب رابط إعادة التعيين',
  'If an account uses this address, our team has your request. We will send you a link to choose a new password.': 'إذا كان هناك حساب بهذا البريد، فقد وصل طلبك إلى فريقنا. سنرسل لك رابطًا لاختيار كلمة مرور جديدة.',
  'Urgent? Contact us': 'أمر عاجل؟ تواصل معنا', 'The two passwords do not match.': 'كلمتا المرور غير متطابقتين.', 'Choose a new password': 'اختر كلمة مرور جديدة',
  'New password': 'كلمة المرور الجديدة', 'Repeat the new password': 'أعد كتابة كلمة المرور الجديدة', 'Save and sign in': 'احفظ وسجّل الدخول', 'Your password was changed.': 'تم تغيير كلمة المرور.',
  'Change password': 'تغيير كلمة المرور', 'Current password': 'كلمة المرور الحالية',
  'Your name was saved.': 'تم حفظ اسمك.', 'Save': 'حفظ',
  'Manage your profile, how you sign in and your learning goal.': 'أدِر ملفك الشخصي وطريقة تسجيل دخولك وهدفك في التعلّم.',
  'Sign-in and security': 'تسجيل الدخول والأمان', 'Learning': 'التعلّم', 'How you appear on Chess Arena.': 'كيف تظهر في Chess Arena.',
  'Avatar': 'الصورة الرمزية', 'Shown in the top bar and next to your name.': 'تظهر في الشريط العلوي وبجانب اسمك.', 'Change avatar': 'تغيير الصورة الرمزية',
  'You sign in with this address.': 'تسجّل الدخول بهذا العنوان.', 'Not confirmed': 'غير مؤكَّد', 'Confirmed': 'مؤكَّد', 'Account type': 'نوع الحساب',
  'Keep your account safe.': 'حافظ على أمان حسابك.', 'Sign out of Chess Arena on this device.': 'سجّل الخروج من Chess Arena على هذا الجهاز.',
  'Your streak, your weekly goal and everything you have done so far.': 'سلسلة أيامك وهدفك الأسبوعي وكل ما أنجزته حتى الآن.',
  'Shown on your account and on the completion badges you earn from now on.': 'يظهر في حسابك وفي شارات الإتمام التي تحصل عليها من الآن فصاعدًا.',
  'Your name must be 2 to 100 characters.': 'يجب أن يتكون اسمك من 2 إلى 100 حرف.',

  // ---- help & reports
  'Thank you — your message was sent. We will answer you by email.': 'شكرًا لك — تم إرسال رسالتك. سنرد عليك عبر البريد الإلكتروني.', 'Your email address': 'بريدك الإلكتروني',
  'Subject': 'الموضوع', 'What went wrong?': 'ما المشكلة؟', 'How can we help?': 'كيف يمكننا مساعدتك؟',
  'For example: the exercise does not accept the correct move, or my progress disappeared.': 'مثال: التمرين لا يقبل النقلة الصحيحة، أو اختفى تقدّمي.',
  'We will include where you were': 'سنرفق مكانك في الدورة', 'Something broken or confusing? Tell us and we will look at it. Your progress is saved to your account.': 'هل هناك شيء معطّل أو غير واضح؟ أخبرنا وسنراجعه. تقدّمك محفوظ في حسابك.',
  'Answers to common questions, and a direct line to us when you need it.': 'إجابات عن الأسئلة الشائعة، وطريق مباشر للتواصل معنا عند الحاجة.', 'WhatsApp': 'واتساب',
  'When we answer': 'أوقات الرد', 'Locked out?': 'لا تستطيع الدخول؟', 'Frequently asked questions': 'الأسئلة الشائعة', 'Send us a message': 'أرسل لنا رسالة',

  // ---- getting started
  'What you get': 'ما ستحصل عليه', 'Your level': 'مستواك', 'Your first course': 'دورتك الأولى', 'Welcome. Here is how it works.': 'أهلًا بك. إليك طريقة العمل.',
  'Interactive books': 'كتب تفاعلية', 'Each lesson explains an idea next to a live board, one step at a time.': 'يشرح كل درس فكرة بجانب رقعة حية، خطوة بخطوة.',
  'You make the moves': 'أنت من يلعب النقلات', 'Exercises and quizzes answer every move — right or wrong — like a coach would.': 'تردّ التمارين والاختبارات على كل نقلة — صحيحة أو خاطئة — كما يفعل المدرّب.',
  'Try before you commit': 'جرّب قبل أن تلتزم', 'Many courses have free sample lessons you can open without paying.': 'في كثير من الدورات دروس تجريبية مجانية يمكنك فتحها دون دفع.',
  'Progress that counts': 'تقدّم له قيمة', 'Track topics completed and earn a badge with your name when you finish a course.': 'تابع المواضيع التي أنهيتها واحصل على شارة باسمك عند إتمام الدورة.',
  'Find my course': 'جد دورتي', 'Just browse': 'أريد التصفح فقط', 'Where are you in chess?': 'ما مستواك في الشطرنج؟',
  'I know how the pieces move': 'أعرف كيف تتحرك القطع', 'You are learning the rules, basic tactics and simple checkmates.': 'تتعلم القواعد والتكتيكات الأساسية والكش مات البسيط.',
  'I play regularly': 'ألعب بانتظام', 'You know opening principles and want to plan and calculate better.': 'تعرف مبادئ الافتتاح وتريد أن تخطط وتحسب بشكل أفضل.',
  'I play tournaments': 'أشارك في البطولات', 'You want deep opening work, complex middlegames and technical endgames.': 'تريد دراسة عميقة للافتتاحيات ووسط لعب معقد ونهايات فنية.',
  'What do you want to get better at?': 'في أي جانب تريد أن تتحسن؟', 'choose any': 'اختر ما تشاء', 'Show my courses': 'اعرض دوراتي', 'Courses that fit you': 'دورات تناسبك',
  'Best match': 'الأنسب لك', 'See the course': 'عرض الدورة', 'No courses yet': 'لا توجد دورات بعد', 'New courses will appear here soon.': 'ستظهر دورات جديدة هنا قريبًا.', 'Next step': 'الخطوة التالية',
  'open the free lesson. When you finish it, you can add the course to your library in one click.': 'افتح الدرس المجاني. عندما تنهيه يمكنك إضافة الدورة إلى مكتبتك بنقرة واحدة.',
  'open a course page, check its contents, then add it to your library.': 'افتح صفحة دورة، واطّلع على محتواها، ثم أضفها إلى مكتبتك.',
  'Create a free account so your progress is saved.': 'أنشئ حسابًا مجانيًا ليُحفظ تقدّمك.',

  // ---- home page
  'Previous slide': 'الشريحة السابقة', 'Next slide': 'الشريحة التالية', 'Slide {n}': 'الشريحة {n}', 'The shelves are being stocked': 'نجهّز الرفوف الآن',
  '“Continue studying” appears here for signed-in learners with a course in progress.': 'يظهر «تابع التعلّم» هنا للمتعلمين المسجّلين الذين لديهم دورة قيد الدراسة.',
  'Upload an image for this section.': 'ارفع صورة لهذا القسم.',
  'Chess books you can *play*.': 'كتب شطرنج يمكنك *أن تلعبها*.',
  'Read the explanation, then make the move yourself. Every lesson answers your moves, right and wrong, the way a good coach would.': 'اقرأ الشرح، ثم العب النقلة بنفسك. يردّ كل درس على نقلاتك، الصحيحة والخاطئة، كما يفعل المدرّب الجيد.',
  'Browse the courses': 'تصفّح الدورات', 'Create a free account': 'أنشئ حسابًا مجانيًا', 'Try it: White to play': 'جرّب: الأبيض يلعب',
  'Every book here is interactive. Find the strongest move for White.': 'كل كتاب هنا تفاعلي. ابحث عن أقوى نقلة للأبيض.',
  'Not quite. Look at the squares around Black’s king.': 'ليس تمامًا. انظر إلى المربعات حول ملك الأسود.', 'Black’s own pawns are boxing the king in.': 'بيادق الأسود نفسها تحاصر ملكه.',
  'Checkmate. The pawns on f7, g7 and h7 take away every escape square: the classic **back-rank mate**.': 'كش مات. البيادق على f7 وg7 وh7 تسد كل مربعات الهروب: إنه **مات الصف الأخير** الشهير.',
  'Good instinct to use the open file — but the rook can go one square further.': 'إحساس جيد باستخدام العمود المفتوح — لكن الرخ يستطيع التقدم مربعًا آخر.',
  'Read': 'اقرأ', 'Short explanations next to the board, written by the author.': 'شروح قصيرة بجانب الرقعة، كتبها المؤلف.', 'Keep': 'احتفظ',
  'Find the move yourself. Wrong tries get feedback, not just a red cross.': 'جد النقلة بنفسك. المحاولات الخاطئة تحصل على شرح، لا مجرد علامة حمراء.',
  'Your library remembers where you stopped and what you have solved.': 'تتذكر مكتبتك أين توقفت وما الذي حللته.', 'Recommended for you': 'مقترحة لك',
  'Ready to start?': 'مستعد للبدء؟', 'First slide': 'الشريحة الأولى', 'A new headline': 'عنوان جديد', 'A heading': 'عنوان', 'Write something here.': 'اكتب شيئًا هنا.', 'Feature': 'ميزة',

  // ---- footer defaults
  'Interactive chess courses: read the idea, then play the move yourself. Every lesson answers your moves the way a good coach would.': 'دورات شطرنج تفاعلية: اقرأ الفكرة، ثم العب النقلة بنفسك. يردّ كل درس على نقلاتك كما يفعل المدرّب الجيد.',

  // ---- help page defaults (FAQ)
  'I lost my progress. What can I do?': 'فقدت تقدّمي. ماذا أفعل؟',
  'Progress is saved to your account, not to the browser. Sign in with the same account and open the course again. If something still looks wrong, report a problem from the lesson and we will check it.': 'يُحفظ التقدّم في حسابك وليس في المتصفح. سجّل الدخول بالحساب نفسه وافتح الدورة مجددًا. إذا بقي شيء غير صحيح، أبلغ عن مشكلة من داخل الدرس وسنراجعها.',
  'Courses marked “Badge” end with a completion badge. Finish every lesson and pass the quizzes the course asks for — the course page shows exactly what is left. The badge then appears in your library with your name and the course title.': 'الدورات التي تحمل علامة «شارة» تنتهي بشارة إتمام. أنهِ كل الدروس واجتز الاختبارات المطلوبة — تعرض صفحة الدورة ما تبقى بالضبط. بعدها تظهر الشارة في مكتبتك باسمك وعنوان الدورة.',
  'I forgot my password.': 'نسيت كلمة المرور.',
  'Use “Forgot your password?” on the sign-in page. We will send you a link to choose a new one.': 'استخدم «نسيت كلمة المرور؟» في صفحة تسجيل الدخول. سنرسل لك رابطًا لاختيار كلمة مرور جديدة.',
  'How do I get a completion badge?': 'كيف أحصل على شارة الإتمام؟',

  // ---- lesson reader
  'Notes and bookmarks': 'الملاحظات والإشارات المرجعية', 'Note on this step': 'ملاحظة على هذه الخطوة', 'Step {n}': 'الخطوة {n}', 'Step {n} of {total}': 'الخطوة {n} من {total}',
  'What do you want to remember here?': 'ما الذي تريد تذكّره هنا؟', 'Save note': 'احفظ الملاحظة', 'Removed lesson': 'درس محذوف', 'Bookmark': 'إشارة مرجعية',
  'Bookmark a step or write a note and it will be listed here.': 'ضع إشارة مرجعية على خطوة أو اكتب ملاحظة وستظهر هنا.', 'Lesson navigation': 'التنقل في الدرس',
  'Almost there': 'أوشكت على الانتهاء', 'One exercise in this lesson is still open. Solve it to complete the lesson.': 'لا يزال تمرين واحد في هذا الدرس دون حل. حلّه لإكمال الدرس.',
  '{n} exercises in this lesson are still open. Solve them to complete the lesson.': 'لا تزال {n} تمارين في هذا الدرس دون حل. حلّها لإكمال الدرس.',
  'Finish the lesson anyway': 'أنهِ الدرس على أي حال',
  'Open quizzes count against the badge “{name}”: you need {pct}% of the quizzes and the final quiz.': 'الاختبارات غير المحلولة تؤثر على شارة «{name}»: تحتاج إلى {pct}% من الاختبارات والاختبار النهائي.',
  'Open quizzes count against the badge “{name}”: you need {pct}% of the quizzes.': 'الاختبارات غير المحلولة تؤثر على شارة «{name}»: تحتاج إلى {pct}% من الاختبارات.',
  'That was a free sample': 'كان هذا درسًا تجريبيًا مجانيًا', 'Liked it? The whole course has {n} lesson.': 'أعجبك؟ تحتوي الدورة كاملة على درس واحد.', 'Liked it? The whole course has {n} lessons.': 'أعجبك؟ تحتوي الدورة كاملة على {n} دروس.',
  'Get the full course': 'احصل على الدورة كاملة', 'Next free lesson': 'الدرس المجاني التالي', 'You have finished every lesson in {title}.': 'أنهيت كل الدروس في «{title}».',
  'Steps': 'الخطوات', 'First try': 'من المحاولة الأولى', 'Course progress': 'تقدّم الدورة', 'Progress is not saved for this book.': 'لا يُحفظ التقدّم لهذا الكتاب.',
  'Free sample lesson': 'درس تجريبي مجاني', 'Chapter {n}': 'الفصل {n}', 'Remove bookmark': 'إزالة الإشارة المرجعية', 'Bookmark this step': 'ضع إشارة مرجعية على هذه الخطوة', 'Lesson steps': 'خطوات الدرس',
  'Quiz position': 'وضعية الاختبار', 'Lesson board': 'رقعة الدرس', 'First move': 'النقلة الأولى', 'Previous move': 'النقلة السابقة', 'Next move': 'النقلة التالية', 'Last move': 'النقلة الأخيرة', 'Moves': 'النقلات',
  'Tap': 'اضغط',
  'under the board to see the moves one by one.': 'أسفل الرقعة لترى النقلات واحدة تلو الأخرى.',
  'You can also play White’s moves on the board.': 'ويمكنك أيضًا أن تلعب نقلات الأبيض على الرقعة.',
  'You can also play Black’s moves on the board.': 'ويمكنك أيضًا أن تلعب نقلات الأسود على الرقعة.',
  'for the next move.': 'للنقلة التالية.',
  'That is the end of the line.': 'هذه نهاية الخط.',
  'Play White’s moves on the board — Black answers automatically. Or press → to watch.': 'العب نقلات الأبيض على الرقعة — يرد الأسود تلقائيًا. أو اضغط → للمشاهدة.',
  'Play Black’s moves on the board — White answers automatically. Or press → to watch.': 'العب نقلات الأسود على الرقعة — يرد الأبيض تلقائيًا. أو اضغط → للمشاهدة.',
  'This media is not available.': 'هذه الوسائط غير متاحة.', 'This exercise cannot be shown.': 'لا يمكن عرض هذا التمرين.', 'Exercise board': 'رقعة التمرين',
  'White to play': 'الأبيض يلعب', 'Black to play': 'الأسود يلعب', 'Find the best move for White.': 'ابحث عن أفضل نقلة للأبيض.', 'Find the best move for Black.': 'ابحث عن أفضل نقلة للأسود.',
  // default feedback written by the system (authors can replace it)
  'That is not the move we are looking for. Try again.': 'ليست هذه النقلة المطلوبة. حاول مرة أخرى.', 'That move is not part of this line. Try again.': 'هذه النقلة ليست جزءًا من هذا الخط. حاول مرة أخرى.',
  'This exercise is already complete.': 'اكتمل هذا التمرين بالفعل.', 'Wait for the position to return to your move.': 'انتظر حتى يعود الدور إليك.',
  'Play the correct move on the board.': 'العب النقلة الصحيحة على الرقعة.', 'Not quite. Look at the position again.': 'ليس تمامًا. انظر إلى الوضعية مرة أخرى.',

  // ---- practice
  'This line could not be read: {reason}': 'تعذّرت قراءة هذا الخط: {reason}', '{move} is not the move in your line. Try again.': '{move} ليست النقلة في خطك. حاول مرة أخرى.',
  'Create a folder first.': 'أنشئ مجلدًا أولًا.', 'Line saved.': 'تم حفظ الخط.', 'Delete the folder “{name}” and its {n} saved lines?': 'حذف المجلد «{name}» وخطوطه المحفوظة ({n})؟', 'Delete “{name}”?': 'حذف «{name}»؟',
  'Play a line once to save it. Then drill it from memory until it sticks.': 'العب الخط مرة واحدة لحفظه، ثم تدرّب عليه من الذاكرة حتى يرسخ.',
  'Practice board': 'رقعة التدريب', 'Line board': 'رقعة الخط', 'Drilling · you play Black': 'تدريب · تلعب بالأسود', 'Drilling · you play White': 'تدريب · تلعب بالأبيض',
  'Your review has been recorded.': 'تم تسجيل مراجعتك.', 'Play move {n} from memory.': 'العب النقلة {n} من الذاكرة.', 'The move is {move}.': 'النقلة هي {move}.', 'Show the move': 'أظهر النقلة',
  'Record a line': 'سجّل خطًا', 'Play the moves on the board for both sides.': 'العب النقلات على الرقعة للطرفين.', 'e.g. Vienna Gambit main line': 'مثال: الخط الرئيسي لغامبيت فيينا',
  'You practise as': 'تتدرب بـ', 'Folder': 'المجلد', 'No folders yet': 'لا توجد مجلدات بعد', 'Save line': 'احفظ الخط', 'Saved lines': 'الخطوط المحفوظة', 'Delete folder {name}': 'حذف المجلد {name}',
  'New folder': 'مجلد جديد', 'Create folder': 'إنشاء مجلد', 'reviewed {n}×': 'رُوجع {n} مرة', 'Drill': 'تدرّب', 'No lines in this folder': 'لا توجد خطوط في هذا المجلد',
  'No saved lines yet': 'لا توجد خطوط محفوظة بعد', 'Record a line above and save it here.': 'سجّل خطًا في الأعلى واحفظه هنا.', 'Create a folder, then record your first line above.': 'أنشئ مجلدًا، ثم سجّل خطك الأول في الأعلى.',

  // ---- badge
  'This badge is awarded to': 'تُمنح هذه الشارة إلى', 'for completing': 'لإتمام', 'Quizzes {pct}%': 'الاختبارات {pct}%', 'The image could not be created in this browser.': 'تعذّر إنشاء الصورة في هذا المتصفح.',
  'Save as image': 'احفظ كصورة', 'Course completed': 'أتمّ الدورة', 'Course Champion': 'بطل الدورة',

  // ---- promo codes
  'That promo code does not exist.': 'رمز الخصم هذا غير موجود.', 'That promo code is no longer active.': 'رمز الخصم هذا لم يعد فعّالًا.', 'That promo code has expired.': 'انتهت صلاحية رمز الخصم هذا.',
  'That promo code has been fully used.': 'استُخدم رمز الخصم هذا بالكامل.', 'A promo code is 3–40 letters, digits, - or _.': 'رمز الخصم من 3 إلى 40 حرفًا أو رقمًا أو - أو _.',

  // ---- checkout on WhatsApp (CliQ)
  'Pay by CliQ. We confirm your order on WhatsApp.': 'ادفع عبر كليك (CliQ). نؤكد طلبك على واتساب.',
  'Checkout on WhatsApp': 'إتمام الشراء عبر واتساب', 'Sign in to check out': 'سجّل الدخول لإتمام الشراء',
  'Pay by CliQ. WhatsApp opens with your order ready to send, and we reply with the payment details.': 'ادفع عبر كليك (CliQ). يُفتح واتساب ورسالة طلبك جاهزة للإرسال، ثم نرد عليك بتفاصيل الدفع.',
  'Order {ref}': 'الطلب {ref}', 'Waiting for payment': 'بانتظار الدفع',
  'Send the ready message on WhatsApp. It already holds your order number and total.': 'أرسل الرسالة الجاهزة على واتساب، فهي تتضمن رقم طلبك والمجموع.',
  'We reply with the CliQ alias. Transfer the total from your bank app.': 'نرد عليك باسم كليك (CliQ) المستعار. حوّل المجموع من تطبيق البنك.',
  'Send us the transfer confirmation in the same chat. Your courses unlock as soon as we confirm it.': 'أرسل لنا تأكيد التحويل في المحادثة نفسها. تُفتح دوراتك فور تأكيدنا له.',
  'Open WhatsApp': 'افتح واتساب', 'Go to my library': 'اذهب إلى مكتبتي',
  'You can find this order and reopen the chat from your library.': 'تجد هذا الطلب في مكتبتك ويمكنك فتح المحادثة من هناك.',
  'Order {ref} is waiting for payment': 'الطلب {ref} بانتظار الدفع',
  'Your courses unlock as soon as we confirm the CliQ transfer.': 'تُفتح دوراتك فور تأكيدنا لتحويل كليك (CliQ).',
  'Sign in to check out.': 'سجّل الدخول لإتمام الشراء.', 'Paid checkout is not available yet. Your cart is saved.': 'الدفع غير متاح بعد. ستبقى سلتك محفوظة.',

  // ---- messages from the server
  'An account with this email already exists. Sign in instead.': 'يوجد حساب بهذا البريد الإلكتروني. سجّل الدخول بدلًا من ذلك.', 'Email or password is incorrect.': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  'Enter a valid email address.': 'أدخل بريدًا إلكترونيًا صحيحًا.', 'Name must be between 2 and 100 characters.': 'يجب أن يكون الاسم بين 2 و100 حرف.', 'Password must be at least 8 characters.': 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.',
  'The new password must be at least 8 characters.': 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.', 'Your current password is not correct.': 'كلمة المرور الحالية غير صحيحة.',
  'This reset link has expired or was already used. Ask for a new one.': 'انتهت صلاحية رابط إعادة التعيين أو استُخدم من قبل. اطلب رابطًا جديدًا.', 'Enter the email address of your account.': 'أدخل البريد الإلكتروني لحسابك.',
  'Sign in required.': 'يجب تسجيل الدخول.', 'Google sign-in is not configured.': 'تسجيل الدخول عبر Google غير مفعّل.', 'A valid cart session is required.': 'جلسة السلة غير صالحة. أعد تحميل الصفحة.',
  'Your cart is empty.': 'سلتك فارغة.', 'Sign in to use a promo code.': 'سجّل الدخول لاستخدام رمز الخصم.', 'You have already used this promo code.': 'لقد استخدمت رمز الخصم هذا من قبل.',
  'This paid course is unavailable, incomplete, already owned, or free to enroll in.': 'هذه الدورة المدفوعة غير متاحة أو غير مكتملة أو تملكها بالفعل أو أنها مجانية.',
  'This course is still being prepared.': 'لا تزال هذه الدورة قيد الإعداد.', 'This course requires purchase before enrollment.': 'يجب شراء هذه الدورة قبل الالتحاق بها.', 'Course not found.': 'الدورة غير موجودة.', 'Book not found.': 'الكتاب غير موجود.',
  'Only enrolled courses with lessons can save study progress.': 'يُحفظ التقدّم فقط في الدورات التي التحقت بها.', 'That lesson is not part of an enrolled course.': 'هذا الدرس ليس جزءًا من دورة ملتحق بها.',
  'That exercise is not part of this lesson.': 'هذا التمرين ليس جزءًا من هذا الدرس.', 'That page is not part of this lesson.': 'هذه الصفحة ليست جزءًا من هذا الدرس.',
  'A note can be at most 5000 characters.': 'لا يمكن أن تتجاوز الملاحظة 5000 حرف.', 'A note needs text (at most 5000 characters).': 'الملاحظة تحتاج إلى نص (5000 حرف كحد أقصى).', 'Write the note first.': 'اكتب الملاحظة أولًا.',
  'Note not found.': 'الملاحظة غير موجودة.', 'Notes can be saved in your own courses.': 'يمكن حفظ الملاحظات في دوراتك فقط.', 'Choose a lesson step first.': 'اختر خطوة من الدرس أولًا.',
  'Enter a valid chess line.': 'أدخل خط شطرنج صحيحًا.', 'Folder name is required (max 100 characters).': 'اسم المجلد مطلوب (100 حرف كحد أقصى).', 'Folder not found.': 'المجلد غير موجود.',
  'Line not found.': 'الخط غير موجود.', 'Line title is required (max 180 characters).': 'عنوان الخط مطلوب (180 حرفًا كحد أقصى).', 'Badge not found.': 'الشارة غير موجودة.',
  'Enter an email address so we can answer you.': 'أدخل بريدًا إلكترونيًا لنتمكن من الرد عليك.', 'Tell us a little more about it.': 'أخبرنا بمزيد من التفاصيل.',
  'You have sent several messages in the last hour. Please wait before sending another.': 'أرسلت عدة رسائل خلال الساعة الماضية. انتظر قليلًا قبل إرسال رسالة أخرى.',
  'Paid checkout is unavailable until a payment provider is configured. Your cart is saved.': 'الدفع غير متاح حتى إعداد مزوّد دفع. ستبقى سلتك محفوظة.',
};

/** Server messages with a variable part, translated as a whole. */
export const AR_PATTERNS = [
  [/^This promo code only works for “(.+)”\. It cannot be used on the courses in your cart\.$/, 'رمز الخصم هذا يعمل فقط على «$1». لا يمكن استخدامه على الدورات الموجودة في سلتك.'],
  [/^With (\S+) the total is (.+)\. Paid checkout is unavailable until a payment provider is configured; the code will apply when it is\.$/, 'مع الرمز $1 يصبح الإجمالي $2. الدفع غير متاح حاليًا حتى إعداد مزوّد دفع، وسيُطبّق الرمز حينها.'],
  [/^(\d+(?:\.\d+)?) min$/, '$1 دقيقة'],
];
