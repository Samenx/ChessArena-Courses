/**
 * Emails about chess events. Each is a short notice with one button. Sent fire-and-forget: a mail
 * problem never fails the request, and without SMTP nothing is sent at all.
 */
import { appUrl, mailEnabled, sendMail } from './mail.js';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Wording of each email. `{title}`, `{note}`, `{position}`, `{count}` and `{when}` are filled in. */
export const EVENT_COPY = {
  approved: {
    en: { subject: 'Your event is live: {title}', lead: 'Good news! "{title}" was approved and is now listed on the events page.', button: 'Open the event' },
    ar: { subject: 'فعاليتك منشورة: {title}', lead: 'خبر سار! تمت الموافقة على "{title}" وأصبحت الآن ظاهرة في صفحة الفعاليات.', button: 'افتح الفعالية' },
  },
  rejected: {
    en: { subject: 'Changes needed: {title}', lead: '"{title}" was not approved yet. The reviewer wrote: {note}\nEdit the event and send it again whenever you are ready.', button: 'Edit the event' },
    ar: { subject: 'مطلوب تعديلات: {title}', lead: 'لم تتم الموافقة على "{title}" بعد. كتب المراجع: {note}\nعدّل الفعالية وأرسلها مجددًا متى كنت جاهزًا.', button: 'عدّل الفعالية' },
  },
  review: {
    en: { subject: 'Event waiting for review: {title}', lead: '"{title}" was submitted and is waiting for your approval.', button: 'Review events' },
    ar: { subject: 'فعالية بانتظار المراجعة: {title}', lead: 'أُرسلت "{title}" وهي بانتظار موافقتك.', button: 'راجع الفعاليات' },
  },
  registered: {
    en: { subject: 'You are registered: {title}', lead: 'Your place at "{title}" is confirmed. It starts {when}.', button: 'See the event' },
    ar: { subject: 'تم تسجيلك: {title}', lead: 'تم تأكيد مكانك في "{title}". تبدأ {when}.', button: 'اعرض الفعالية' },
  },
  waitlisted: {
    en: { subject: 'You are on the waitlist: {title}', lead: '"{title}" is full, so you are number {position} on the waitlist. We will email you if a place opens up.', button: 'See the event' },
    ar: { subject: 'أنت على قائمة الانتظار: {title}', lead: 'اكتمل العدد في "{title}"، لذا أنت رقم {position} على قائمة الانتظار. سنراسلك إن توفر مكان.', button: 'اعرض الفعالية' },
  },
  promoted: {
    en: { subject: 'A place opened up: {title}', lead: 'Good news! A place opened up at "{title}" and it is yours. It starts {when}.', button: 'See the event' },
    ar: { subject: 'توفر مكان لك: {title}', lead: 'خبر سار! توفر مكان في "{title}" وأصبح لك. تبدأ {when}.', button: 'اعرض الفعالية' },
  },
  newRegistrations: {
    en: { subject: 'New registrations: {title}', lead: '{count} people are now registered for "{title}".', button: 'Manage registrations' },
    ar: { subject: 'تسجيلات جديدة: {title}', lead: 'عدد المسجلين في "{title}" الآن {count}.', button: 'أدِر التسجيلات' },
  },
  cancelled: {
    en: { subject: 'Cancelled: {title}', lead: 'The organizer cancelled "{title}". Sorry about that. If you paid an entry fee, contact the organizer.', button: 'See the event' },
    ar: { subject: 'أُلغيت: {title}', lead: 'ألغى المنظم "{title}". نعتذر عن ذلك. إن كنت دفعت رسوم اشتراك فتواصل مع المنظم.', button: 'اعرض الفعالية' },
  },
  postponed: {
    en: { subject: 'Postponed: {title}', lead: 'The organizer postponed "{title}". The new date will be on the event page.', button: 'See the event' },
    ar: { subject: 'تأجلت: {title}', lead: 'أجّل المنظم "{title}". سيظهر الموعد الجديد في صفحة الفعالية.', button: 'اعرض الفعالية' },
  },
  reminder: {
    en: { subject: 'Tomorrow: {title}', lead: 'A reminder: "{title}" starts {when}. Good luck!', button: 'See the event' },
    ar: { subject: 'غدًا: {title}', lead: 'تذكير: تبدأ "{title}" {when}. بالتوفيق!', button: 'اعرض الفعالية' },
  },
};

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (m, key) => (values[key] ?? m));

/** "Sat, 20 Dec 2026, 10:00 (Asia/Amman)" in the event's own time zone. */
export function whenText(event, language = 'en') {
  try {
    const date = new Intl.DateTimeFormat(language === 'ar' ? 'ar' : 'en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: event.timeZone || 'UTC',
    }).format(new Date(event.startsAt));
    return `${date} (${event.timeZone || 'UTC'})`;
  } catch { return new Date(event.startsAt).toUTCString(); }
}

/** Subject, text and HTML of one event email. Pure, so it can be tested. */
export function composeEventEmail(kind, { event, name = '', language = 'en', brand = 'Chess Arena', link, note = '', position = '', count = '' }) {
  const lang = language === 'ar' ? 'ar' : 'en';
  const copy = EVENT_COPY[kind][lang];
  const values = { title: event.title, note: note || '—', position, count, when: event.startsAt ? whenText(event, lang) : '' };
  const subject = fill(copy.subject, values);
  const lead = fill(copy.lead, values);
  const hello = lang === 'ar' ? `مرحبًا ${name}،` : `Hello ${name},`;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const text = `${hello}\n\n${lead}\n\n${copy.button}: ${link}\n\n${brand}`;
  const html = `<div dir="${dir}" style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#26231e;line-height:1.5">
<p>${escapeHtml(hello)}</p>${lead.split('\n').map(line => `<p>${escapeHtml(line)}</p>`).join('')}
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#1e4636;color:#fff;padding:10px 18px;border-radius:4px;text-decoration:none">${escapeHtml(copy.button)}</a></p>
<p style="color:#736c60;font-size:14px">${escapeHtml(brand)}</p></div>`;
  return { subject: `${subject} · ${brand}`, text, html };
}

/** Sends one event email, quietly. `to` is { email, name, language }. */
export async function sendEventEmail(kind, to, options) {
  if (!mailEnabled() || !to?.email) return;
  try {
    const mail = composeEventEmail(kind, { ...options, name: to.name || '', language: to.language || options.event?.language || 'en' });
    await sendMail({ to: to.email, ...mail });
  } catch (error) {
    console.error(`Event email (${kind}) failed:`, error.message);
  }
}

export const eventLink = (event, suffix = '') => `${appUrl()}/events/${encodeURIComponent(event.slug)}${suffix}`;
