import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

export const NOT_HANDLED = Symbol('not handled');
export const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const gzip = promisify(zlib.gzip);
const brotli = promisify(zlib.brotliCompress);
const SMALL = 1400; // one network packet: compressing less than this saves nothing

/** 'br', 'gzip' or '' : the best compression this browser takes. */
export function encodingFor(req) {
  const accepts = String(req?.headers?.['accept-encoding'] || '');
  return /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : '';
}
const squeeze = (data, encoding, quality) => (encoding === 'br'
  ? brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } })
  : gzip(data, { level: Math.min(9, quality) }));

/** Answer with text (JSON or a page), compressed when the browser takes it. */
export function sendText(res, status, text, headers) {
  const data = Buffer.from(text);
  const encoding = data.length > SMALL ? encodingFor(res.req) : '';
  res.writeHead(status, { ...headers, ...(data.length > SMALL ? { vary: 'Accept-Encoding' } : {}), ...(encoding ? { 'content-encoding': encoding } : {}) });
  if (!encoding) return res.end(data);
  return squeeze(data, encoding, 4).then(body => res.end(body), () => res.destroy());
}
export function send(res, status, data, headers = {}) {
  sendText(res, status, JSON.stringify(data), { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
}

/**
 * Answer with data the browser may keep, as long as it asks each time whether it changed. When it did
 * not, only a short "304" travels: the course list carries every lesson a learner owns.
 */
export function sendFresh(res, data) {
  return sendPrepared(res, prepare(data));
}
/** An answer ready to send any number of times: each compressed form is made once. */
export function prepare(data) {
  const body = Buffer.from(JSON.stringify(data));
  return { body, etag: `W/"${createHash('sha1').update(body).digest('base64url')}"`, packed: new Map() };
}
export async function sendPrepared(res, { body, etag, packed }) {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-cache', etag };
  if (res.req?.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  const encoding = body.length > SMALL ? encodingFor(res.req) : '';
  if (encoding && !packed.has(encoding)) packed.set(encoding, squeeze(body, encoding, 4));
  const data = encoding ? await packed.get(encoding) : body;
  res.writeHead(200, { ...headers, ...(body.length > SMALL ? { vary: 'Accept-Encoding' } : {}), ...(encoding ? { 'content-encoding': encoding } : {}) });
  return res.end(data);
}

/**
 * The part of a file a browser asks for ("Range: bytes=0-1023"), or null for the whole file.
 * iPhones play a video only from a server that answers these.
 */
export function rangeOf(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? { outside: true } : { start, end };
}

/** Built files, compressed once and kept in memory. Pictures and fonts are already compressed. */
const packed = new Map();
export async function readPacked(file, encoding) {
  const plain = { data: await fs.readFile(file), encoding: '' };
  if (!encoding || plain.data.length <= SMALL || !/\.(js|css|svg|json|html|txt|webmanifest)$/.test(file)) return plain;
  const key = `${encoding} ${file}`;
  let kept = packed.get(key);
  if (!kept || !kept.source.equals(plain.data)) {
    kept = { source: plain.data, data: squeeze(plain.data, encoding, 9) };
    packed.set(key, kept);
  }
  try { return { data: await kept.data, encoding }; } catch { packed.delete(key); return plain; }
}
/** The request itself is wrong: the answer is its message, not "server error". */
export class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export async function body(req, { max = 6_000_000 } = {}) {
  // Joined as bytes, then read as text: an Arabic letter can fall across two network chunks.
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    // Too large: read on without keeping it. Stopping halfway would leave the connection stuck for the next request on it.
    if (size <= max) chunks.push(chunk);
    else if (size > max + 30_000_000) break;
  }
  if (size > max) throw new InputError('The request is too large.', 413);
  if (!size) return {};
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new InputError('The request is not valid JSON.'); }
  // Every route reads named fields; "null", a number or plain text would only crash them.
  if (data === null || typeof data !== 'object') throw new InputError('The request is not valid JSON.');
  return data;
}

/**
 * Where the server listens. Hosting platforms (Azure App Service, containers) give the port in PORT
 * and expect every interface; locally the API stays on 127.0.0.1:3001 unless API_HOST/API_PORT say otherwise.
 */
export function listenAddress(env = process.env) {
  return {
    port: Number(env.PORT || env.API_PORT || 3001),
    host: env.API_HOST || (env.PORT ? '0.0.0.0' : '127.0.0.1'),
  };
}
