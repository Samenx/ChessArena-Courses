/** Classes: names, codes, homework dates, and the messages an instructor sends. Pure: used by the app and the server. */
export const MAX_CLASSES = 30;
export const MAX_MEMBERS = 300;
export const MAX_HOMEWORK = 200;
const CODE = /^[A-HJ-NP-Z2-9]{8}$/;

/** A class code as typed or from a link, or ''. */
export const normalizeClassCode = value => { const code = String(value ?? '').toUpperCase().replace(/[\s-]/g, ''); return CODE.test(code) ? code : ''; };

export function normalizeClassName(value) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 80) throw new Error('Give the class a name, up to 80 characters.');
  return name;
}

/** A real day as YYYY-MM-DD, at most a year ahead and not in the past (one day of slack for time zones). */
export function normalizeDue(value, now = Date.now()) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? new Date(`${value}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw new Error('Choose the day the homework is due.');
  const ahead = (day.getTime() - now) / 86_400_000;
  if (ahead < -2) throw new Error('This day has passed. Choose a later one.');
  if (ahead > 366) throw new Error('Choose a day within a year.');
  return value;
}

/** The day is over everywhere nearby: three hours before midnight UTC is midnight in Amman. */
const dayEnd = due => Date.parse(`${due}T21:00:00Z`);
/** One student's homework: 'done', 'doneLate', 'late' (not done, the day has passed) or 'open'. */
export function homeworkState(due, doneAt, now = Date.now()) {
  if (doneAt) return Date.parse(doneAt) <= dayEnd(due) ? 'done' : 'doneLate';
  return now > dayEnd(due) ? 'late' : 'open';
}

export const classLink = (origin, code) => `${origin}/join/${code}`;

/** What an instructor sends their group. */
export const joinMessage = ({ name, url }, language = 'en') => (language === 'ar'
  ? `مرحبا، هاد رابط صف «${name}» على Chess Arena.\nافتحوه وسجّلوا دخولكم، وبتلاقوا الدروس والواجبات:\n${url}`
  : `Hello, this is the link of our class “${name}” on Chess Arena.\nOpen it and sign in to find the lessons and the homework:\n${url}`);

/** What an instructor writes to a student about one homework. */
export const reminderMessage = ({ student, lesson, date, url }, language = 'en') => (language === 'ar'
  ? `مرحبا ${student}، لا تنسَ واجب «${lesson}»، موعده ${date}.\n${url}`
  : `Hello ${student}, remember the homework “${lesson}”, due ${date}.\n${url}`);
