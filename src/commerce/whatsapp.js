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

/** Characters that cannot be confused when read aloud or typed: no 0/O, 1/I/L. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newReference(random = Math.random) {
  let code = '';
  for (let i = 0; i < 5; i++) code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return `CA-${code}`;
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
  return `https://wa.me/${phone}?text=${encodeURIComponent(orderMessage(order, currency, language))}`;
}
