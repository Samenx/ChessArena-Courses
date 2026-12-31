/**
 * Manual payment over WhatsApp: the customer opens a chat with the store's number through a
 * wa.me link that already holds the order. The owner replies by hand with the CliQ details.
 * Shared by the server (checkout response) and the app (reopening a pending order).
 */
import { formatMoney } from './money.js';

/** Digits only, without a leading + or 00, as wa.me expects. Empty when it is not a phone number. */
export function normalizeWhatsapp(value) {
  const digits = String(value ?? '').replace(/[^\d]/g, '').replace(/^00/, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : '';
}

/**
 * An instructor's own number. It must hold the country code: a local number (07…) opens no chat, so it is
 * refused instead of failing for every student.
 */
export function normalizeSellerWhatsapp(value) {
  const digits = normalizeWhatsapp(value);
  return digits.startsWith('0') ? '' : digits;
}

const TEXT = {
  en: {
    hello: 'Hello, I would like to pay for my order.',
    order: 'Order', items: 'Items', total: 'Total', account: 'Account',
    subscription: (days, plan) => `Bot subscription${plan ? ` · ${plan}` : ''} (${days} days)`,
    discount: 'Discount',
  },
  ar: {
    hello: 'مرحباً، أريد الدفع مقابل طلبي.',
    order: 'رقم الطلب', items: 'المحتوى', total: 'المجموع', account: 'الحساب',
    subscription: (days, plan) => `اشتراك البوتات${plan ? ` · ${plan}` : ''} (${days} يوماً)`,
    discount: 'الخصم',
  },
};

/**
 * The message the customer sends. `order`: { reference, items: [{ title, price }], total,
 * discount?, days? and plan? (bot subscription), name, email }.
 */
export function orderMessage(order, currency, language = 'en') {
  const t = TEXT[language] || TEXT.en;
  const money = value => formatMoney(value, currency);
  const lines = [t.hello, '', `${t.order}: ${order.reference}`];
  if (order.days) lines.push(`${t.items}: ${t.subscription(order.days, order.plan)}`);
  else {
    lines.push(`${t.items}:`);
    for (const item of order.items || []) lines.push(`- ${item.title} (${money(item.price)})`);
  }
  if (Number(order.discount) > 0) lines.push(`${t.discount}: -${money(order.discount)}`);
  lines.push(`${t.total}: ${money(order.total)}`);
  const who = [order.name, order.email].filter(Boolean).join(' · ');
  if (who) lines.push(`${t.account}: ${who}`);
  return lines.join('\n');
}

/** The wa.me link, or '' when the store has no WhatsApp number. */
export function whatsappLink(number, order, currency, language = 'en') {
  const phone = normalizeWhatsapp(number);
  if (!phone) return '';
  return chatLink(phone, orderMessage(order, currency, language));
}

/** A wa.me link with the message already written, or '' without a number. */
export function chatLink(number, message) {
  const phone = normalizeWhatsapp(number);
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : '';
}

/** What a student writes to the instructor whose book they want: { title, price, code?, url }. */
export function bookMessage({ title, price, code = '', url }, currency, language = 'en') {
  const amount = formatMoney(price, currency);
  const lines = language === 'ar'
    ? ['مرحبا، بدي أشتري كتابك.', '', `الكتاب: ${title}`, ...(code ? [`الكود: ${code}`, `السعر مع الكود: ${amount}`] : [`السعر: ${amount}`])]
    : ['Hello, I would like to buy your book.', '', `Book: ${title}`, ...(code ? [`Code: ${code}`, `Price with the code: ${amount}`] : [`Price: ${amount}`])];
  return [...lines, url].join('\n');
}

/** A wa.me link that lets the sender choose who gets the message. */
export const shareLink = message => `https://wa.me/?text=${encodeURIComponent(message)}`;

/** What an instructor sends a student who paid: one link that opens the book. */
export const giftMessage = ({ title, url }, language = 'en') => (language === 'ar'
  ? `مرحبا، هاد رابط كتابك «${title}».\nافتحه وسجّل دخولك، وبينضاف الكتاب لمكتبتك:\n${url}`
  : `Hello, here is your book “${title}”.\nOpen this link and sign in, and it goes into your library:\n${url}`);

/** What an instructor writes to the store to pay the one-time fee for a book. */
export const feeMessage = (title, fee, language = 'en') => (language === 'ar'
  ? `مرحبا، بدي أدفع رسوم نشر كتابي (${fee}).\nالكتاب: ${title}`
  : `Hello, I would like to pay the fee for my book (${fee}).\nBook: ${title}`);
