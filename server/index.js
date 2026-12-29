import http from 'node:http';
import { loadSources } from './conditions.js';
import { config } from './config.js';
import { startLive } from './live.js';
import { defaultRegion, getRegion } from './regions/index.js';
import { ValidationError } from './reports.js';
import { openCompanies } from './sources/companies.js';
import { fail, serveApk, serveStatic } from './respond.js';
import { handleApi } from './routes.js';

const serveDist = process.argv.includes('--serve-dist');
const APP = 'https://localhost'; // origem das telas dentro do app Android

async function handle(req, res) {
  const url = URL.canParse(req.url, 'http://localhost') ? new URL(req.url, 'http://localhost') : null;
  if (!url) return fail(res, 400, 'Endereço inválido.');
  if (req.headers.origin === APP) {
    res.setHeader('access-control-allow-origin', APP);
    if (req.method === 'OPTIONS') return res.writeHead(204, { 'access-control-allow-headers': 'content-type, x-device-id' }).end();
  }
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  if (url.pathname === '/chuva-sp.apk' && req.method === 'GET') return serveApk(res);
  if (serveDist && req.method === 'GET') return serveStatic(req, res, url.pathname);
  return fail(res, 404, 'Em desenvolvimento, abra o front em http://localhost:5174');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (e instanceof ValidationError) return fail(res, e.status, e.message);
    console.error('[erro]', req.method, req.url.split('?')[0], e); // sem a consulta: ela traz busca e coordenadas
    if (!res.headersSent) fail(res, 500, 'Erro interno. Veja o terminal do servidor.');
  });
});

await openCompanies();
server.listen(config.port, () => {
  console.log(`[chuva] API em http://localhost:${config.port}${serveDist ? '  (servindo dist/)' : ''}`);
  startLive(server);
  if (config.offline) return;
  loadSources(getRegion(defaultRegion)).then((s) => {
    for (const [k, v] of Object.entries(s)) console.log(`[chuva] ${defaultRegion}/${k}: ${v.error ? 'FALHOU ' + v.error : 'ok'}`);
  });
});
