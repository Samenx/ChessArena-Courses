export const NOT_HANDLED = Symbol('not handled');
export const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};
export function send(res, status, data, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}
export async function body(req) {
  let s = '';
  for await (const chunk of req) {
    s += chunk;
    if (s.length > 6_000_000) throw new Error('Request body too large');
  }
  return s ? JSON.parse(s) : {};
}
