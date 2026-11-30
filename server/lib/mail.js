/**
 * Outgoing email (password reset, address verification). Configured with SMTP_URL, MAIL_FROM and
 * APP_URL. Without SMTP_URL nothing is sent and callers fall back to the admin-handled flows.
 */
import nodemailer from 'nodemailer';

let transport = null;

export function mailEnabled() {
  return Boolean(process.env.SMTP_URL && process.env.MAIL_FROM);
}

/** The public address of the site, used to build links in emails. */
export function appUrl() {
  return String(process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const COPY = {
  reset: {
    en: {
      subject: 'Choose a new password',
      lead: 'Someone (hopefully you) asked to reset the password of your account.',
      button: 'Choose a new password',
      note: 'The link works once and expires in one hour. If you did not ask for it, ignore this email: your password stays the same.',
    },
    ar: {
      subject: 'اختر كلمة مرور جديدة',
      lead: 'طلب أحدهم (نأمل أنك أنت) إعادة تعيين كلمة مرور حسابك.',
      button: 'اختر كلمة مرور جديدة',
      note: 'يعمل الرابط مرة واحدة وتنتهي صلاحيته بعد ساعة. إن لم تطلبه فتجاهل هذه الرسالة وستبقى كلمة مرورك كما هي.',
    },
  },
  verify: {
    en: {
      subject: 'Confirm your email address',
      lead: 'Welcome! Confirm this address so you can always recover your account.',
      button: 'Confirm my email',
      note: 'The link expires in three days. If you did not create an account, ignore this email.',
    },
    ar: {
      subject: 'أكّد بريدك الإلكتروني',
      lead: 'مرحبًا بك! أكّد هذا العنوان لتتمكن دائمًا من استعادة حسابك.',
      button: 'أكّد بريدي',
      note: 'تنتهي صلاحية الرابط بعد ثلاثة أيام. إن لم تنشئ حسابًا فتجاهل هذه الرسالة.',
    },
  },
  paid: {
    en: {
      subject: 'Your payment is confirmed',
      lead: 'Thank you! We received your payment and your courses are now in your library.',
      button: 'Open my library',
      note: 'Questions about your order? Reply on WhatsApp or use the Help page.',
    },
    ar: {
      subject: 'تم تأكيد دفعتك',
      lead: 'شكرًا لك! وصلتنا دفعتك وأصبحت دوراتك الآن في مكتبتك.',
      button: 'افتح مكتبتي',
      note: 'لديك سؤال عن طلبك؟ راسلنا على واتساب أو استخدم صفحة المساعدة.',
    },
  },
};

/** Builds the subject, text and HTML of one email. Pure, so it can be tested. */
export function composeEmail(kind, { link, name = '', language = 'en', brand = 'Chess Arena' }) {
  const lang = language === 'ar' ? 'ar' : 'en';
  const copy = COPY[kind][lang];
  const hello = lang === 'ar' ? `مرحبًا ${name}،` : `Hello ${name},`;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const text = `${hello}\n\n${copy.lead}\n\n${copy.button}: ${link}\n\n${copy.note}\n\n${brand}`;
  const html = `<div dir="${dir}" style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#26231e;line-height:1.5">
<p>${escapeHtml(hello)}</p><p>${escapeHtml(copy.lead)}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#1e4636;color:#fff;padding:10px 18px;border-radius:4px;text-decoration:none">${escapeHtml(copy.button)}</a></p>
<p style="color:#736c60;font-size:14px">${escapeHtml(copy.note)}</p><p style="color:#736c60;font-size:14px">${escapeHtml(brand)}</p></div>`;
  return { subject: `${copy.subject} · ${brand}`, text, html };
}

export async function sendMail({ to, subject, text, html }) {
  if (!mailEnabled()) return false;
  transport ||= nodemailer.createTransport(process.env.SMTP_URL);
  await transport.sendMail({ from: process.env.MAIL_FROM, to, subject, text, html });
  return true;
}
