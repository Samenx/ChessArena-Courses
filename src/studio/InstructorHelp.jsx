import React from 'react';
import { MessageCircle } from 'lucide-react';
import { BOOK_FEE } from '../commerce/instructor.js';
import { usePlay } from '../commerce/playBilling.js';
import { chatLink } from '../commerce/whatsapp.js';
import { SupportForm } from '../store/support.jsx';
import { t } from '../i18n.js';

/** Short guides for instructors, in both languages. `sells`: about money, so not shown in the Android app. */
const GUIDES = {
  ar: [
    { title: 'كيف أبدأ بسرعة؟', steps: ['اضغط «كتاب جديد»، ثم اختر دراسة Lichess أو ملف PGN لديك.', 'كل مباراة أو فصل في الملف يصبح درسًا، وتعليقاتك تصبح الشرح.', 'اضغط «اقرأ كطالب» لترى الدرس كما سيراه طلابك.'] },
    { title: 'كيف أجعل الطالب يلعب النقلة بنفسه؟', steps: ['افتح الدرس وأضف خطوة جديدة من نوع «دورك».', 'ضع القطع على الرقعة، ثم العب النقلة الصحيحة.', 'اكتب تلميحًا، وماذا يقرأ الطالب عندما يخطئ.'] },
    { title: 'ماذا يحدث بعد إرسال الكتاب للمراجعة؟', steps: ['نقرأ الكتاب، ثم ننشره أو نكتب لك ما يحتاج إلى تعديل.', 'تجد ملاحظاتنا في أعلى الكتاب وفوق الدرس نفسه.', 'عدّل، ثم أرسل الكتاب مرة أخرى.'] },
    { title: 'كيف أبيع كتابي؟', sells: true, steps: ['اكتب السعر في صفحة الكتاب، وأضف رقم واتساب في صفحة «البيع».', `رسوم النشر ${BOOK_FEE} لمرة واحدة عن كل كتاب مدفوع. الكتب المجانية بلا رسوم.`, 'يراسلك الطالب على واتساب ويدفع لك مباشرة.', 'بعد الدفع، اضغط «دفع، أعطه الكتاب» في صفحة «البيع».'] },
    { title: 'كيف أتابع طلابي؟', steps: ['أنشئ صفًا في صفحة «الصفوف» وأرسل رابطه إلى مجموعتك.', 'أضف كتابًا منشورًا، ثم حدّد درسًا وموعدًا.', 'ترى من أنجز الواجب، وأين يتعثّر الطلاب.'] },
    { title: 'كيف أعدّل كتابًا منشورًا؟', steps: ['افتح الكتاب واضغط «عدّل الكتاب». تعمل على نسخة خاصة لا يراها أحد.', 'عندما تنتهي اضغط «حدّث الكتاب». يبقى تقدّم الطلاب محفوظًا.', 'العنوان أو السعر الجديد ينتظر موافقتنا.'] },
  ],
  en: [
    { title: 'How do I start quickly?', steps: ['Press “New book” and choose a Lichess study or a PGN file you have.', 'Each game or chapter becomes a lesson, and your comments become the text.', 'Press “Read as a student” to see the lesson as your students will.'] },
    { title: 'How do students play the move themselves?', steps: ['Open the lesson and add a step of the kind “Your move”.', 'Set up the position, then play the right move.', 'Write a hint, and what the student reads after a mistake.'] },
    { title: 'What happens after I send a book for review?', steps: ['We read it, then publish it or write what to change.', 'Our notes are at the top of the book and above the lesson itself.', 'Make the changes, then send the book again.'] },
    { title: 'How do I sell my book?', sells: true, steps: ['Set the price in the book, and add your WhatsApp number under “Selling”.', `The publishing fee is ${BOOK_FEE}, once for each paid book. Free books have no fee.`, 'The student writes to you on WhatsApp and pays you directly.', 'After the payment, press “Paid, give the book” under “Selling”.'] },
    { title: 'How do I follow my students?', steps: ['Make a class under “Classes” and send its link to your group.', 'Add a published book, then choose a lesson and a day.', 'You see who did the homework and where students get stuck.'] },
    { title: 'How do I change a published book?', steps: ['Open the book and press “Edit this book”. You work on a private copy.', 'When you are done, press “Update the book”. Students keep their progress.', 'A new title or price waits for our answer.'] },
  ],
};

/** Studio, Help: the questions instructors ask, and a way to write to us. */
export default function InstructorHelp({ user, sales }) {
  const { checked, inApp } = usePlay();
  const language = document.documentElement.lang === 'ar' ? 'ar' : 'en';
  const chat = chatLink(sales?.storeWhatsapp, language === 'ar' ? 'مرحبا، أنا مدرّب على Chess Arena وعندي سؤال:' : 'Hello, I teach on Chess Arena and I have a question:');
  return (
    <div className="stack">
      <section className="panel help-guides">
        <header className="panel-head"><h3>{t('Short guides')}</h3></header>
        {GUIDES[language].filter(guide => !guide.sells || (checked && !inApp)).map(guide => <details key={guide.title}><summary>{guide.title}</summary><ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol></details>)}
      </section>
      <section className="panel stack">
        <header><h3>{t('Message Chess Arena')}</h3><p className="muted small">{chat ? t('WhatsApp is the quickest. You can also write here, and we answer by email.') : t('Write here, and we answer by email.')}</p></header>
        {chat && <div><a className="btn btn-primary" href={chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} aria-hidden="true" /> {t('Open WhatsApp')}</a></div>}
        <SupportForm user={user} compact context={t('Instructor Studio')} />
      </section>
    </div>
  );
}
