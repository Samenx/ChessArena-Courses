/** The words and the picture an instructor shares about a book. The words are pure; the picture needs a browser. */
import qrcode from 'qrcode-generator';
import { defaultCoverDesign } from '../courses/cover.js';
import { wrap } from '../bots/shareCard.js';

export const bookAddress = (origin, book) => `${origin}/courses/${encodeURIComponent(book.id)}`;

/** A post or a message, in the language of the book. */
export function shareText({ title, free, hasSample, url }, language) {
  if (language === 'ar') return [`كتابي التفاعلي «${title}» صار على Chess Arena.`, 'تقرأ الفكرة، ثم تلعب النقلة بنفسك على الرقعة.', free ? 'الكتاب مجاني:' : hasSample ? 'جرّب درسًا منه مجانًا:' : 'شاهده هنا:', url].join('\n');
  return [`My interactive book “${title}” is on Chess Arena.`, 'You read the idea, then play the move yourself on the board.', free ? 'It is free:' : hasSample ? 'Try a lesson for free:' : 'See it here:', url].join('\n');
}

/** The QR code of `text` as rows of true (dark) and false. */
export function qrRows(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)));
}

const W = 1080, H = 1350, PAPER = '#f4f1ea', INK = '#1d2b25', GREEN = '#1e4636';
const loadImage = src => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; });

/** 1080×1350: the cover (or the title large on its colour), the instructor, and the code to scan. A PNG blob. */
export async function bookPicture({ book, author, url, language, words }) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rtl = language === 'ar';
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  await document.fonts?.ready?.catch?.(() => {});
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);

  const art = { x: 0, y: 0, w: W, h: 890 };
  const design = book.coverDesign || defaultCoverDesign(book);
  ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(design.background || '') ? design.background : GREEN;
  ctx.fillRect(art.x, art.y, art.w, art.h);
  const photo = book.coverImage && !book.coverType?.startsWith('video/') ? await loadImage(book.coverImage).catch(() => null) : null;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  if (photo) {
    const scale = Math.min((art.w - 120) / photo.width, (art.h - 110) / photo.height);
    const w = photo.width * scale, h = photo.height * scale;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
    ctx.drawImage(photo, (W - w) / 2, (art.h - h) / 2, w, h);
    ctx.restore();
  } else {
    ctx.fillStyle = PAPER; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'alphabetic';
    let size = 124, lines;
    do { size -= 8; ctx.font = `700 ${size}px ${font}`; lines = wrap(ctx, book.title, W - 180); } while (size > 52 && (lines.length * size * 1.2 > 560 || lines.some(line => ctx.measureText(line).width > W - 180)));
    lines.forEach((line, i) => ctx.fillText(line, rtl ? W - 90 : 90, 90 + size + i * size * 1.2));
    ctx.font = `200px ${font}`; ctx.globalAlpha = 0.9; ctx.textAlign = rtl ? 'left' : 'right';
    ctx.fillText('♞', rtl ? 80 : W - 80, art.h - 60); ctx.globalAlpha = 1;
  }

  // the code: dark on light with its quiet zone, large enough to scan from a phone screen
  const rows = qrRows(url), side = 330, cell = Math.floor(side / rows.length), real = cell * rows.length;
  const qx = rtl ? 90 : W - 90 - real, qy = art.h + Math.round((H - art.h - real) / 2);
  ctx.fillStyle = '#fff'; ctx.fillRect(qx - cell * 4, qy - cell * 4, real + cell * 8, real + cell * 8);
  ctx.fillStyle = '#000';
  rows.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect(qx + x * cell, qy + y * cell, cell, cell)));

  const tx = rtl ? W - 90 : 90, room = W - 180 - real - 100;
  ctx.textAlign = rtl ? 'right' : 'left'; ctx.fillStyle = INK;
  let y = art.h + 105;
  const write = (text, weight, size, max) => { ctx.font = `${weight} ${size}px ${font}`; for (const line of wrap(ctx, text, room).slice(0, max)) { ctx.fillText(line, tx, y, room); y += size * 1.3; } };
  write(photo ? book.title : author || book.title, 700, 50, 3);
  if (photo && author) { y += 6; write(author, 500, 36, 1); }
  y += 22; write(words, 500, 34, 3);
  ctx.font = `600 32px ${font}`; ctx.fillStyle = GREEN; ctx.fillText('Chess Arena', tx, H - 70);
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), 'image/png'));
}
