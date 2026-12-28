import { join } from 'node:path';
import { config } from './config.js';
import { createCache } from './lib/cache.js';
import { openDb } from './db.js';
import { createReportStore } from './reports.js';

// O que o servidor guarda, num lugar só: cache das fontes, banco e relatos.
// só previsão vai para o disco: nunca buscas de endereço nem rotas
export const cache = createCache(undefined, { file: join(config.dataDir, 'cache.json'), keep: (k) => /^(grid|forecast|tide|poi):/.test(k) });
export const db = openDb(join(config.dataDir, 'chuva.db'));
export const reports = createReportStore({ db, ttlMs: config.reports.ttlMs });
