/**
 * The result card shared after a game against a bot: the final position, who won, and the address.
 * Drawn on a canvas in the browser (1080×1350, the shape WhatsApp and Instagram show whole). The pieces
 * are copied from the board on screen, so the card always matches the pieces players know.
 */
const W = 1080;
const H = 1350;
const BG = '#1e4636';
const INK = '#f4f1ea';
const GOLD = '#d8b25c';

/** The card's words. `result`: 'win' | 'loss' | 'draw' from the player's side; `moves`: full moves. */
const fillIn = (text, params = {}) => String(text).replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m));
export function cardText({ result, botName, moves }, t = fillIn) {
  if (result === 'win') return t('I beat {name} in {n} moves', { name: botName, n: moves });
  if (result === 'loss') return t('{name} beat me in {n} moves', { name: botName, n: moves });
  return t('I drew with {name} in {n} moves', { name: botName, n: moves });
}

/** Pieces on the board from a FEN: [{ type: 'wK', file: 0..7, rank: 0..7 }] with rank 0 = rank 8. */
export function piecesOf(fen) {
  const out = [];
  String(fen).split(' ')[0].split('/').forEach((row, rank) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      out.push({ type: `${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}`, file, rank });
      file += 1;
    }
  });
  return out;
}

const loadSvg = svg => new Promise((resolve, reject) => {
  const copy = svg.cloneNode(true);
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  const image = new Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = error => { URL.revokeObjectURL(url); reject(error); };
  image.src = url;
});

/** One image per piece type shown on the board element. */
async function pieceImages(boardEl) {
  const images = {};
  for (const el of boardEl?.querySelectorAll('[data-piece]') || []) {
    const type = el.getAttribute('data-piece');
    const svg = el.querySelector('svg');
    if (!svg || images[type]) continue;
    try { images[type] = await loadSvg(svg); } catch { /* drawn as a letter instead */ }
  }
  return images;
}

const squareColor = (boardEl, which, fallback) => {
  const el = boardEl?.querySelector(`[data-square-color="${which}"]`);
  const color = el ? getComputedStyle(el).backgroundColor : '';
  return color && color !== 'rgba(0, 0, 0, 0)' ? color : fallback;
};

/** Breaks `text` into lines that fit `width` at the current font. */
export function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** The card as a PNG blob. */
export async function resultCard({ fen, orientation = 'white', boardEl, title, subtitle, footer, rtl = false }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const body = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const serif = `"Libre Caslon Display", "Libre Caslon Text", Georgia, serif`;
  await document.fonts?.ready?.catch?.(() => {});
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // headline, then a gold rule and the subline
  ctx.fillStyle = INK;
  ctx.font = `700 76px ${rtl ? body : serif}`;
  const lines = wrap(ctx, title, W - 140).slice(0, 2);
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 140 + i * 88));
  let y = 140 + (lines.length - 1) * 88 + 46;
  ctx.fillStyle = GOLD;
  ctx.fillRect(W / 2 - 60, y, 120, 4);
  y += 58;
  ctx.fillStyle = 'rgba(244, 241, 234, 0.82)';
  ctx.font = `500 34px ${body}`;
  ctx.fillText(subtitle, W / 2, y);

  // the board
  const size = 840;
  const left = (W - size) / 2;
  const top = y + 48;
  const cell = size / 8;
  const light = squareColor(boardEl, 'white', '#f0d9b5');
  const dark = squareColor(boardEl, 'black', '#b58863');
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = dark;
  ctx.fillRect(left, top, size, size);
  ctx.restore();
  for (let r = 0; r < 8; r += 1) for (let f = 0; f < 8; f += 1) {
    ctx.fillStyle = (r + f) % 2 ? dark : light;
    ctx.fillRect(left + f * cell, top + r * cell, cell, cell);
  }
  const images = await pieceImages(boardEl);
  const flip = orientation === 'black';
  for (const piece of piecesOf(fen)) {
    const x = left + (flip ? 7 - piece.file : piece.file) * cell;
    const yy = top + (flip ? 7 - piece.rank : piece.rank) * cell;
    if (images[piece.type]) ctx.drawImage(images[piece.type], x, yy, cell, cell);
    else {
      ctx.fillStyle = piece.type[0] === 'w' ? '#ffffff' : '#111111';
      ctx.font = `700 ${cell * 0.5}px ${body}`;
      ctx.fillText(piece.type[1], x + cell / 2, yy + cell * 0.66);
    }
  }

  // address
  ctx.fillStyle = INK;
  ctx.font = `600 32px ${body}`;
  ctx.fillText(footer, W / 2, H - 64);

  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The image could not be made.'))), 'image/png'));
}
