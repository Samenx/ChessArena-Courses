/**
 * Terms of Service, Privacy Policy and Refund Policy, in English and Arabic.
 * Plain data so it is testable and the server can use the titles. Each document is a list of
 * sections: { heading, paragraphs: [string] }. `{brand}` and `{contact}` are filled in when shown.
 *
 * These texts are a starting point written for this site's real behaviour (card payments through
 * Polar, CliQ arranged on WhatsApp, Google Play in the Android app, Google sign-in, bots built from public games). Have them reviewed by a lawyer in Jordan
 * before relying on them, and update LEGAL_UPDATED whenever the wording changes.
 */

export const LEGAL_UPDATED = '2027-01-01';
export const LEGAL_VIEWS = ['terms', 'privacy', 'refunds'];

const en = {
  terms: {
    title: 'Terms of Service',
    intro: 'These terms apply when you use {brand}: its website, courses, practice tools and chess bots. By creating an account or buying anything, you agree to them. If you do not agree, please do not use the site.',
    sections: [
      { heading: 'Your account', paragraphs: [
        'You must give a real email address and keep your password private. You are responsible for what happens under your account. Tell us at {contact} straight away if you think someone else is using it.',
        'You must be at least 13 years old to create an account. If you are under 18, a parent or guardian must agree to these terms and handle any payment.',
      ] },
      { heading: 'Courses and subscriptions', paragraphs: [
        'When you buy a course you get a personal, non-transferable licence to use it on {brand} for as long as the site operates. You do not buy the content itself.',
        'A chess bot subscription gives access to the bot features for the period of the plan you chose (for example one month, three months or a year). It does not renew by itself: you pay again when you want to continue.',
        'You may not copy, download in bulk, resell, share your account, or publish course content elsewhere.',
      ] },
      { heading: 'Payment', paragraphs: [
        'Prices are shown in Jordanian dinars (JOD) unless stated otherwise. On the website, cards are charged in US dollars, and the amount is shown before you pay. For card payments, our order process is conducted by our online reseller Polar. Polar is the Merchant of Record for all our card orders: it takes the payment and handles payment questions and refunds. In the Android app, Google Play takes the payment. Where we also offer CliQ, you pay us directly in Jordanian dinars: you send your order on WhatsApp, pay by CliQ, and we check the transfer. The item unlocks once the payment is confirmed.',
        'Nothing is unlocked until the payment is confirmed. Orders waiting for a CliQ transfer expire after 7 days. A promo code counts as used once the payment is confirmed.',
      ] },
      { heading: 'Chess bots', paragraphs: [
        'Bots imitate the style shown in a player’s public games on Lichess or Chess.com, or in games you upload. They are computer programs, not the real player, and {brand} is not affiliated with or endorsed by those players, Lichess or Chess.com.',
        'Only upload games you have the right to use. If you are a player and want a bot built from your games removed, write to {contact} and we will remove it.',
      ] },
      { heading: 'Acceptable use', paragraphs: [
        'Do not attack, overload or try to break into the site; do not use bots or scripts to scrape it; do not post anything unlawful, abusive or that infringes someone else’s rights in reviews, notes or messages.',
        'We may suspend or close accounts that break these terms. If we close your account without a fault on your part, we refund the unused part of any active subscription.',
      ] },
      { heading: 'Content and copyright', paragraphs: [
        'Courses, text, diagrams and software on {brand} belong to us or to their authors. If you believe something on the site infringes your copyright, write to {contact} with the address of the page and proof of ownership, and we will review it and remove it where appropriate.',
        'The site uses open-source software, including Stockfish (GPL-3.0), which runs in your browser to analyse games and play the bots, and chess.js (BSD-2-Clause). Their licences apply to that software. Stockfish’s licence is at /engine/sf19/COPYING.txt and its source code at https://github.com/nmrugg/stockfish.js (version 19.0.1) and https://github.com/official-stockfish/Stockfish.',
      ] },
      { heading: 'If you teach on {brand}', paragraphs: [
        'You keep the rights to the books you write. You allow us to show them on {brand} and to keep them open for the students who already have them. Publish only work that is yours or that you have permission to use; we remove copied work and may take away the right to teach.',
        'We read each book before it is published and may refuse it or ask for changes. A free book costs nothing to publish. A paid book has one publishing fee, shown before you send it. Students pay you directly, so you are responsible for the price, for giving them the book, and for refunds.',
      ] },
      { heading: 'Availability and liability', paragraphs: [
        'We work to keep the site available and correct, but it is provided “as is”. We may change or stop features, and occasional interruptions happen.',
        'As far as the law allows, our total liability to you for any claim is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits rights you have under Jordanian consumer law.',
      ] },
      { heading: 'Changes and law', paragraphs: [
        'We may update these terms. The date at the top shows the latest version; important changes will be announced on the site or by email. These terms are governed by the laws of the Hashemite Kingdom of Jordan, and disputes go to the courts of Amman.',
        'Questions: {contact}.',
      ] },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    intro: 'This policy explains what personal data {brand} collects, why, who receives it, and the choices you have. We follow the Jordanian Personal Data Protection Law (No. 24 of 2023), and give the same rights to visitors from other countries.',
    sections: [
      { heading: 'What we collect', paragraphs: [
        'Account details: your name, email address, password (stored only as a one-way hash), avatar choice, and, if you sign in with Google, your Google account ID, name and email.',
        'Learning activity: courses you own, lessons and exercises completed, practice history, notes, bookmarks, reviews, bot games and the chess usernames you enter to build bots.',
        'Orders: what you bought, the price, the order reference, promo codes and the order status. Payment itself happens with Polar for cards, Google Play in the Android app, and your bank for CliQ; we never see your card number or banking login.',
        'Messages: what you send through the help form or the report-a-problem form, and messages you send us directly, including on WhatsApp about a CliQ payment.',
        'Usage: pages and lessons opened and steps such as “added to cart”, linked to your account or to a random browser ID, so we can see which parts of the site work. Our server also handles your IP address to block abuse; it is not stored with your account.',
        'Notifications: if you allow notifications, we keep the address your browser or phone gives us for sending them, with your time zone and language, so the daily reminder arrives in your evening. Turn notifications off in Account settings or in your phone settings; signing out removes the device.',
        'Reports: when you report a course review, we keep which review, the reason you chose and your account, so we can check it.',
        'Classes: if you join a class with a coach’s link, that coach sees your name, your progress in the books of the class, your homework and the exercises you got wrong in them. They do not see your email. Leave the class in your library at any time and they stop seeing it.',
        'Elodle (Guess the Elo): we keep the ratings you guess, your score and the date, with your account (or a random number stored in your browser if you are not signed in). The games shown are public games from Chess.com; we keep only their moves, clock, result and ratings, never the players’ names or links to the games.',
      ] },
      { heading: 'Cookies and browser storage', paragraphs: [
        'We use one sign-in cookie that keeps you signed in (for up to 30 days) and, during Google sign-in, a short-lived security cookie. Your browser also stores preferences such as theme, language and clock settings. We do not use advertising cookies or sell data to advertisers.',
      ] },
      { heading: 'Why we use it', paragraphs: [
        'To run your account and give you what you bought; to confirm payments; to send account emails (address confirmation, password reset); to answer support requests; to keep the site secure; and to improve the courses and site. We do not sell your personal data.',
      ] },
      { heading: 'Who receives it', paragraphs: [
        'Our hosting provider, which stores the site and database; our email provider, to send account emails; Polar, which takes card payments and receives your email address, what you buy and your payment details; Google, if you use Google sign-in, and because the site loads fonts from Google Fonts; WhatsApp (Meta), when you contact us there; YouTube and Lichess, when a lesson shows a video or study from them; Lichess and Chess.com, which we ask for public games when you build a bot.',
        'We share data with authorities only when the law requires it.',
      ] },
      { heading: 'How long we keep it', paragraphs: [
        'Account and learning data: while your account is open. Order records: as long as tax and accounting rules require. Usage events: up to 2 years. Support messages: up to 2 years after the request is closed.',
      ] },
      { heading: 'Your rights', paragraphs: [
        'You can ask to see the data we hold about you, correct it, receive a copy, or have your account and personal data deleted. Write to {contact} from the email address on your account; we answer within 30 days. Order records we must keep for the law are kept but separated from your profile.',
        'You can also complain to the data protection authority in Jordan.',
      ] },
      { heading: 'Security and children', paragraphs: [
        'Passwords are hashed, sign-in sessions are stored as hashes, and the site is served over HTTPS. No system is perfectly secure; if a breach affects your data we will tell you and the authorities as the law requires.',
        'The site is not meant for children under 13. If you believe a child under 13 has given us data, write to {contact} and we will delete it.',
      ] },
      { heading: 'Browser add-on', paragraphs: [
        'The Chess Arena Opening Guide add-on for Chrome and Edge runs only on lichess.org and chess.com. It reads the moves of the finished game or analysis board on the page and names the opening inside your browser. The moves are never sent to us or anyone else.',
        'Its only own request is to fetch the list of course links from chessarenas.games about once a day; that request carries no account, game or personal data. On a Lichess game page it asks Lichess itself whether the game is finished, so that it stays hidden during a game in progress. Your settings for the add-on are kept in your browser. When you follow its link, the address tells us that the visit came from the add-on.',
      ] },
      { heading: 'Changes', paragraphs: [
        'We may update this policy. The date at the top shows the latest version, and important changes will be announced on the site or by email. Questions: {contact}.',
      ] },
    ],
  },
  refunds: {
    title: 'Refund Policy',
    intro: 'We want you to be happy with what you buy on {brand}. This policy explains when you can get your money back.',
    sections: [
      { heading: 'Courses', paragraphs: [
        'You can ask for a full refund within 7 days of your order, as long as you have completed less than 20% of the course. Where a course has free lessons, try them before buying.',
      ] },
      { heading: 'Chess bot subscriptions', paragraphs: [
        'You can ask for a full refund within 3 days of the subscription starting. After that, subscriptions are not refunded, but you keep access until the end of the period you paid for.',
      ] },
      { heading: 'Payments that went wrong', paragraphs: [
        'If you paid twice, paid the wrong amount, or paid for something that did not unlock, we return the difference in full, whatever the date.',
        'If a technical problem on our side stops you from using what you bought and we cannot fix it, we refund you.',
      ] },
      { heading: 'How to ask', paragraphs: [
        'Send your order reference (for example CA-7K3QX) to {contact}. Approved refunds go back the way you paid, through Polar to your card or by CliQ to your account, and access to the refunded item ends. For something bought in the Android app, ask for the refund through Google Play.',
      ] },
    ],
  },
};

const ar = {
  terms: {
    title: 'شروط الاستخدام',
    intro: 'تنطبق هذه الشروط عند استخدامك {brand}: الموقع والدورات وأدوات التمرين وروبوتات الشطرنج. بإنشاء حساب أو بشراء أي شيء فإنك توافق عليها. إن لم توافق، يُرجى عدم استخدام الموقع.',
    sections: [
      { heading: 'حسابك', paragraphs: [
        'يجب أن تستخدم بريدًا إلكترونيًا حقيقيًا وأن تحافظ على سرية كلمة المرور. أنت مسؤول عمّا يحدث في حسابك. أخبرنا فورًا على {contact} إن ظننت أن شخصًا آخر يستخدمه.',
        'يجب ألا يقل عمرك عن 13 عامًا لإنشاء حساب. إن كان عمرك أقل من 18 عامًا فيجب أن يوافق أحد والديك أو وليّ أمرك على هذه الشروط وأن يتولى الدفع.',
      ] },
      { heading: 'الدورات والاشتراكات', paragraphs: [
        'عند شراء دورة تحصل على ترخيص شخصي غير قابل للتحويل لاستخدامها على {brand} ما دام الموقع يعمل، ولا تشتري المحتوى نفسه.',
        'يتيح لك اشتراك روبوتات الشطرنج استخدام ميزات الروبوتات طوال مدة الخطة التي اخترتها (مثل شهر أو ثلاثة أشهر أو سنة). لا يتجدد الاشتراك تلقائيًا، بل تدفع مجددًا متى أردت المتابعة.',
        'لا يجوز نسخ المحتوى أو تنزيله بكميات كبيرة أو إعادة بيعه أو مشاركة حسابك أو نشر محتوى الدورات في مكان آخر.',
      ] },
      { heading: 'الدفع', paragraphs: [
        'الأسعار بالدينار الأردني ما لم يُذكر غير ذلك. على الموقع تُحصَّل مدفوعات البطاقات بالدولار الأمريكي، ويظهر لك المبلغ قبل الدفع. عند الدفع بالبطاقة تتم عملية الطلب عبر الموزّع الإلكتروني Polar، وهو البائع المسجّل (Merchant of Record) لجميع طلبات البطاقات: يستلم الدفعة ويتولى استفسارات الدفع والاسترداد. وفي تطبيق أندرويد يستلم Google Play الدفعة. وحيث نوفّر الدفع عبر كليك (CliQ) أيضًا، تدفع لنا مباشرة بالدينار الأردني: ترسل طلبك على واتساب وتدفع عبر كليك ثم نتحقق من التحويل. يُفتح العنصر بعد تأكيد الدفع.',
        'لا يُفتح أي شيء قبل تأكيد الدفع. تنتهي صلاحية الطلبات التي تنتظر تحويل كليك بعد 7 أيام، ويُحتسب رمز الخصم مستخدمًا عند تأكيد الدفع.',
      ] },
      { heading: 'روبوتات الشطرنج', paragraphs: [
        'تحاكي الروبوتات الأسلوب الظاهر في المباريات العامة للاعب على Lichess أو Chess.com، أو في مباريات ترفعها أنت. إنها برامج حاسوبية وليست اللاعب الحقيقي، و{brand} غير تابع لهؤلاء اللاعبين ولا لـ Lichess أو Chess.com ولا يحظى بتأييدهم.',
        'لا ترفع إلا مباريات يحق لك استخدامها. إن كنت لاعبًا وتريد حذف روبوت بُني من مبارياتك، فراسلنا على {contact} وسنحذفه.',
      ] },
      { heading: 'الاستخدام المقبول', paragraphs: [
        'لا تهاجم الموقع أو تُثقل عليه أو تحاول اختراقه، ولا تستخدم برامج آلية لسحب محتواه، ولا تنشر في التقييمات أو الملاحظات أو الرسائل ما هو مخالف للقانون أو مسيء أو يعتدي على حقوق الآخرين.',
        'قد نعلّق أو نغلق الحسابات التي تخالف هذه الشروط. وإن أغلقنا حسابك دون خطأ منك، نردّ لك الجزء غير المستخدم من أي اشتراك فعّال.',
      ] },
      { heading: 'المحتوى وحقوق النشر', paragraphs: [
        'الدورات والنصوص والرسوم والبرمجيات على {brand} ملك لنا أو لمؤلفيها. إن رأيت أن شيئًا على الموقع يعتدي على حقوقك، فراسلنا على {contact} مع رابط الصفحة وإثبات الملكية، وسنراجعه ونحذفه عند الاقتضاء.',
        'يستخدم الموقع برمجيات مفتوحة المصدر منها Stockfish (رخصة GPL-3.0) الذي يعمل في متصفحك لتحليل المباريات وتشغيل الروبوتات، وchess.js (رخصة BSD-2-Clause)، وتسري تراخيصها على تلك البرمجيات. رخصة Stockfish متاحة على /engine/sf19/COPYING.txt وشيفرته المصدرية على https://github.com/nmrugg/stockfish.js (الإصدار 19.0.1) وhttps://github.com/official-stockfish/Stockfish.',
      ] },
      { heading: 'إذا كنت تدرّس على {brand}', paragraphs: [
        'تبقى حقوق الكتب التي تكتبها لك. وتسمح لنا بعرضها على {brand} وبإبقائها مفتوحة للطلاب الذين حصلوا عليها. انشر فقط ما هو من عملك أو ما لديك إذن باستخدامه، فنحن نحذف الأعمال المنسوخة وقد نوقف حق التدريس.',
        'نقرأ كل كتاب قبل نشره، وقد نرفضه أو نطلب تعديلات. نشر الكتاب المجاني لا يكلّف شيئًا، وللكتاب المدفوع رسوم نشر لمرة واحدة تظهر لك قبل إرساله. يدفع الطلاب لك مباشرة، لذلك أنت المسؤول عن السعر وعن تسليم الكتاب وعن إعادة المال.',
      ] },
      { heading: 'التوفر والمسؤولية', paragraphs: [
        'نعمل على إبقاء الموقع متاحًا وصحيحًا، لكنه يُقدَّم «كما هو». قد نغيّر الميزات أو نوقفها، وقد تحدث انقطاعات أحيانًا.',
        'في الحدود التي يسمح بها القانون، لا تتجاوز مسؤوليتنا الإجمالية تجاهك عن أي مطالبة المبلغ الذي دفعته لنا خلال الأشهر الاثني عشر السابقة لها. ولا يحدّ شيء في هذه الشروط من حقوقك بموجب قانون حماية المستهلك الأردني.',
      ] },
      { heading: 'التعديلات والقانون', paragraphs: [
        'قد نحدّث هذه الشروط. يبيّن التاريخ في الأعلى آخر نسخة، وسنعلن التغييرات المهمة على الموقع أو بالبريد. تخضع هذه الشروط لقوانين المملكة الأردنية الهاشمية، وتختص محاكم عمّان بأي نزاع.',
        'للاستفسار: {contact}.',
      ] },
    ],
  },
  privacy: {
    title: 'سياسة الخصوصية',
    intro: 'توضّح هذه السياسة البيانات الشخصية التي يجمعها {brand} وسبب جمعها ومن يتلقاها والخيارات المتاحة لك. نلتزم بقانون حماية البيانات الشخصية الأردني رقم 24 لسنة 2023، ونمنح الحقوق نفسها لزوارنا من الدول الأخرى.',
    sections: [
      { heading: 'ما نجمعه', paragraphs: [
        'بيانات الحساب: اسمك وبريدك الإلكتروني وكلمة المرور (تُحفظ بتجزئة أحادية الاتجاه فقط) والصورة الرمزية، وإن سجّلت الدخول عبر Google فمعرّف حسابك في Google واسمك وبريدك.',
        'نشاط التعلّم: الدورات التي تملكها والدروس والتمارين المكتملة وسجل التمرين والملاحظات والإشارات المرجعية والتقييمات ومباريات الروبوتات وأسماء المستخدمين في الشطرنج التي تدخلها لبناء الروبوتات.',
        'الطلبات: ما اشتريته والسعر والرقم المرجعي ورموز الخصم وحالة الطلب. يتم الدفع نفسه عبر Polar للبطاقات، وعبر Google Play في تطبيق أندرويد، وعبر مصرفك عند الدفع بكليك، ولا نرى رقم بطاقتك أو بيانات دخولك إلى المصرف أبدًا.',
        'الرسائل: ما ترسله عبر نموذج المساعدة أو نموذج الإبلاغ عن مشكلة، والرسائل التي ترسلها إلينا مباشرة، ومنها رسائل واتساب بخصوص الدفع عبر كليك.',
        'الصفوف: إذا انضممت إلى صف من رابط مدرّب، يرى هذا المدرّب اسمك وتقدّمك في كتب الصف وواجباتك والتمارين التي أخطأت فيها. لا يرى بريدك الإلكتروني. يمكنك مغادرة الصف من مكتبتك في أي وقت، فيتوقف عن رؤية ذلك.',
        'الاستخدام: الصفحات والدروس التي تفتحها وخطوات مثل «أُضيف إلى السلة»، مرتبطة بحسابك أو بمعرّف عشوائي للمتصفح، لنعرف أي أجزاء الموقع تعمل جيدًا. ويتعامل خادمنا أيضًا مع عنوان IP الخاص بك لمنع إساءة الاستخدام، دون أن يُحفظ مع حسابك.',
        'الإشعارات: إن سمحت بالإشعارات نحتفظ بالعنوان الذي يعطينا إياه متصفحك أو هاتفك لإرسالها، مع منطقتك الزمنية ولغتك، ليصلك التذكير اليومي في مسائك. يمكنك إيقاف الإشعارات من إعدادات الحساب أو من إعدادات هاتفك، وتسجيل الخروج يزيل الجهاز.',
        'البلاغات: عند الإبلاغ عن مراجعة دورة نحتفظ بالمراجعة والسبب الذي اخترته وحسابك لنتمكن من مراجعتها.',
        'إيلودل (خمّن التصنيف): نحتفظ بالتصنيفات التي تخمّنها ونقاطك والتاريخ مع حسابك (أو رقم عشوائي محفوظ في متصفحك إن لم تكن مسجّلًا). المباريات المعروضة مباريات عامة من Chess.com، ونحتفظ فقط بنقلاتها ووقتها ونتيجتها والتصنيفات، ولا نحتفظ أبدًا بأسماء اللاعبين أو روابط المباريات.',
      ] },
      { heading: 'ملفات تعريف الارتباط وتخزين المتصفح', paragraphs: [
        'نستخدم ملف تعريف ارتباط واحدًا لإبقائك مسجّل الدخول (حتى 30 يومًا)، وأثناء الدخول عبر Google ملفًا أمنيًا قصير العمر. ويحفظ متصفحك أيضًا تفضيلات مثل المظهر واللغة وإعدادات الساعة. لا نستخدم ملفات إعلانية ولا نبيع البيانات للمعلنين.',
      ] },
      { heading: 'لماذا نستخدمها', paragraphs: [
        'لتشغيل حسابك وتقديم ما اشتريته، وتأكيد المدفوعات، وإرسال رسائل الحساب (تأكيد البريد واستعادة كلمة المرور)، والرد على طلبات المساعدة، وحماية الموقع، وتحسين الدورات والموقع. لا نبيع بياناتك الشخصية.',
      ] },
      { heading: 'من يتلقاها', paragraphs: [
        'مزوّد الاستضافة الذي يخزّن الموقع وقاعدة البيانات؛ ومزوّد البريد لإرسال رسائل الحساب؛ وPolar التي يستلم مدفوعات البطاقات ويصله بريدك الإلكتروني وما تشتريه وبيانات الدفع؛ وGoogle إن استخدمت الدخول عبرها ولأن الموقع يحمّل الخطوط من Google Fonts؛ وواتساب (Meta) عند تواصلك معنا عبره؛ وYouTube وLichess عندما يعرض درس فيديو أو دراسة منهما؛ وLichess وChess.com اللذين نطلب منهما المباريات العامة عند بناء روبوت.',
        'لا نشارك البيانات مع الجهات الرسمية إلا عندما يلزمنا القانون بذلك.',
      ] },
      { heading: 'مدة الاحتفاظ', paragraphs: [
        'بيانات الحساب والتعلّم: ما دام حسابك مفتوحًا. سجلات الطلبات: المدة التي تفرضها قواعد الضرائب والمحاسبة. أحداث الاستخدام: حتى سنتين. رسائل المساعدة: حتى سنتين بعد إغلاق الطلب.',
      ] },
      { heading: 'حقوقك', paragraphs: [
        'يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو الحصول على نسخة منها أو حذف حسابك وبياناتك الشخصية. راسلنا على {contact} من البريد المسجّل في حسابك، وسنرد خلال 30 يومًا. سجلات الطلبات التي يلزمنا القانون بحفظها تبقى محفوظة لكن مفصولة عن ملفك الشخصي.',
        'ويمكنك أيضًا تقديم شكوى إلى الجهة المختصة بحماية البيانات في الأردن.',
      ] },
      { heading: 'الأمان والأطفال', paragraphs: [
        'كلمات المرور مجزّأة، وجلسات الدخول محفوظة بتجزئة، والموقع يعمل عبر HTTPS. لا يوجد نظام آمن تمامًا؛ وإن تعرّضت بياناتك لاختراق فسنبلغك ونبلغ الجهات المختصة كما يقتضي القانون.',
        'الموقع غير مخصص للأطفال دون 13 عامًا. إن اعتقدت أن طفلًا دون 13 عامًا أعطانا بيانات، فراسلنا على {contact} وسنحذفها.',
      ] },
      { heading: 'إضافة المتصفح', paragraphs: [
        'تعمل إضافة «دليل الافتتاحات من Chess Arena» لمتصفحي Chrome وEdge على موقعي lichess.org وchess.com فقط. تقرأ نقلات المباراة المنتهية أو لوحة التحليل المعروضة، وتحدد اسم الافتتاح داخل متصفحك. لا تُرسل النقلات إلينا ولا إلى أي جهة أخرى أبدًا.',
        'طلبها الوحيد الخاص بها هو جلب قائمة روابط الدورات من chessarenas.games مرة في اليوم تقريبًا، ولا يحمل هذا الطلب أي بيانات عن حسابك أو مبارياتك أو عنك. وفي صفحة مباراة على Lichess تسأل Lichess نفسه إن كانت المباراة قد انتهت، كي تبقى مخفية أثناء مباراة جارية. تُحفظ إعداداتك للإضافة في متصفحك. وعندما تتبع رابطها يخبرنا العنوان بأن الزيارة جاءت من الإضافة.',
      ] },
      { heading: 'التعديلات', paragraphs: [
        'قد نحدّث هذه السياسة. يبيّن التاريخ في الأعلى آخر نسخة، وسنعلن التغييرات المهمة على الموقع أو بالبريد. للاستفسار: {contact}.',
      ] },
    ],
  },
  refunds: {
    title: 'سياسة الاسترداد',
    intro: 'نريدك أن تكون راضيًا عمّا تشتريه على {brand}. توضّح هذه السياسة متى يمكنك استرداد أموالك.',
    sections: [
      { heading: 'الدورات', paragraphs: [
        'يمكنك طلب استرداد كامل خلال 7 أيام من طلبك، ما دمت أكملت أقل من 20% من الدورة. وإن كانت للدورة دروس مجانية فجرّبها قبل الشراء.',
      ] },
      { heading: 'اشتراكات روبوتات الشطرنج', paragraphs: [
        'يمكنك طلب استرداد كامل خلال 3 أيام من بدء الاشتراك. بعد ذلك لا تُسترد الاشتراكات، لكنك تحتفظ بالوصول حتى نهاية المدة المدفوعة.',
      ] },
      { heading: 'أخطاء الدفع', paragraphs: [
        'إن دفعت مرتين أو دفعت مبلغًا خاطئًا أو دفعت لشيء لم يُفتح لك، نردّ الفرق كاملًا مهما كان التاريخ.',
        'وإن منعك عطل تقني من جهتنا من استخدام ما اشتريته ولم نتمكن من إصلاحه، نردّ لك المبلغ.',
      ] },
      { heading: 'كيف تطلب الاسترداد', paragraphs: [
        'أرسل الرقم المرجعي لطلبك (مثل CA-7K3QX) إلى {contact}. تُعاد المبالغ الموافق عليها بالطريقة التي دفعت بها، عبر Polar إلى بطاقتك أو عبر كليك إلى حسابك، وينتهي الوصول إلى العنصر المسترد. أما ما اشتريته في تطبيق أندرويد فاطلب استرداده عبر Google Play.',
      ] },
    ],
  },
};

const fill = (text, values) => String(text).replace(/\{(brand|contact)\}/g, (_, key) => values[key]);

/** One legal document, ready to show. `contact` is the support email (or a fallback phrase). */
export function legalDocument(view, { language = 'en', brand = 'Chess Arena', contact = '' } = {}) {
  if (!LEGAL_VIEWS.includes(view)) return null;
  const source = (language === 'ar' ? ar : en)[view];
  const values = { brand, contact: contact || (language === 'ar' ? 'صفحة المساعدة' : 'the Help page') };
  return {
    title: source.title,
    updated: LEGAL_UPDATED,
    intro: fill(source.intro, values),
    sections: source.sections.map(section => ({ heading: fill(section.heading, values), paragraphs: section.paragraphs.map(p => fill(p, values)) })),
  };
}
