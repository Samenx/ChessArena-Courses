/* Help page settings edited by admins: how learners reach support, and frequently asked questions. */
export const DEFAULT_FAQ = [
  { q: 'I lost my progress. What can I do?', a: 'Progress is saved to your account, not to the browser. Sign in with the same account and open the course again. If something still looks wrong, report a problem from the lesson and we will check it.' },
  { q: 'I forgot my password.', a: 'Use “Forgot your password?” on the sign-in page. We will send you a link to choose a new one.' },
  { q: 'How do I get a completion badge?', a: 'Courses marked “Badge” end with a completion badge. Finish every lesson and pass the quizzes the course asks for — the course page shows exactly what is left. The badge then appears in your library with your name and the course title.' },
];

function text(value, label, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new Error(`${label} must be at most ${max} characters.`);
  return trimmed;
}

export function normalizeSupport(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Support settings must be an object.');
  const email = text(input.email, 'Support email', 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid support email address.');
  const faq = input.faq === undefined ? DEFAULT_FAQ : input.faq;
  if (!Array.isArray(faq) || faq.length > 30) throw new Error('The help page can list at most 30 questions.');
  return {
    email,
    whatsapp: text(input.whatsapp, 'WhatsApp number', 40),
    hours: text(input.hours, 'Support hours', 160),
    intro: text(input.intro, 'Help page introduction', 1000),
    faq: faq.map((item, i) => ({ q: text(item?.q, `Question ${i + 1}`, 300), a: text(item?.a, `Answer ${i + 1}`, 3000) })).filter(item => item.q),
  };
}
