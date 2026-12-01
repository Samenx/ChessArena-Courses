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
export function send(res, status, data, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}
export async function body(req, { max = 6_000_000 } = {}) {
  let s = '';
  for await (const chunk of req) {
    s += chunk;
    if (s.length > max) throw new Error('Request body too large');
  }
  return s ? JSON.parse(s) : {};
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
