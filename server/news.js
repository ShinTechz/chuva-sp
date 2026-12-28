import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadNews, newsAt } from './regions/index.js';

const SCRIPT = fileURLToPath(new URL('../scripts/bake-news.mjs', import.meta.url));
const DAY = 24 * 3600_000;
export const newsDue = (at, now = Date.now()) => !at || now - Date.parse(at) >= DAY;

/** O que a última tentativa deu: aparece em "De onde vêm os dados". */
export const newsStatus = { error: null };

/**
 * Coleta as notícias ao subir, se a última tem mais de um dia, e depois uma vez por dia. Roda em outro processo para não travar a API.
 * Se falhar, a lista anterior continua valendo e tenta de novo na hora seguinte.
 */
export function keepNewsFresh(onUpdate) {
  let running = false;
  const run = () => {
    if (running || !newsDue(newsAt)) return;
    running = true;
    let last = '';
    const p = spawn(process.execPath, [SCRIPT], { windowsHide: true, timeout: 15 * 60_000 });
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { last = String(d).trim() || last; });
    const done = (error) => {
      if (!running) return;
      running = false;
      newsStatus.error = error;
      if (error) return console.warn('[chuva] notícias: FALHOU, mantida a lista anterior.', error);
      loadNews();
      console.log(`[chuva] notícias: atualizadas em ${newsAt}`);
      onUpdate();
    };
    p.on('error', (e) => done(e.message));
    p.on('close', (code) => done(code === 0 ? null : (last.match(/Error: .*/)?.[0] || `código ${code}`)));
  };
  run();
  setInterval(run, 3600_000).unref();
}
