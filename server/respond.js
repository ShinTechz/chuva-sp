import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ValidationError } from './reports.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const APK = join(ROOT, 'release', 'chuva-sp.apk');

export const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
export const fail = (res, status, message, extra = {}) => json(res, status, { error: message, ...extra });

export async function readBody(req, limit = 4096) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new ValidationError('Corpo grande demais.', 413);
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new ValidationError('JSON inválido.'); }
}

export const parseCoords = (s) => {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(s || ''));
  if (!m) return null;
  const lon = Number(m[1]), lat = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
};

/** A rede de quem chama: IPv4 inteiro, ou os 64 primeiros bits do IPv6 (o resto cada aparelho troca quando quer). */
export function networkOf(ip) {
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4 || !ip.includes(':')) return v4 ? v4[1] : ip;
  const [head, tail] = ip.split('%')[0].split('::').map((x) => (x ? x.split(':') : []));
  const full = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return `${full.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':')}::/64`;
}

/** Versão do app Android publicada junto com o servidor (gravada por scripts/android.mjs), ou null. */
export const appRelease = async () => { try { return { ...JSON.parse(await readFile(join(ROOT, 'release', 'app.json'), 'utf8')), size: (await stat(APK)).size }; } catch { return null; } };
export async function serveApk(res) {
  const size = await stat(APK).then((s) => s.size, () => 0);
  if (!size) return fail(res, 404, 'O app Android ainda não foi publicado aqui.');
  res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': size, 'content-disposition': 'attachment; filename="chuva-sp.apk"', 'cache-control': 'no-cache' });
  createReadStream(APK).on('error', () => res.destroy()).pipe(res);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };
export async function serveStatic(req, res, pathname) {
  try { decodeURIComponent(pathname); } catch { return fail(res, 400, 'Endereço inválido.'); }
  const safe = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '').replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, safe);
  if (!file.startsWith(DIST)) return fail(res, 403, 'Proibido');
  try {
    if (!(await stat(file)).isFile()) throw new Error();
  } catch { file = join(DIST, 'index.html'); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(body);
  } catch { fail(res, 404, 'Rode "npm run build" antes de "npm start".'); }
}
