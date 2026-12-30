import { api } from './api.js';

let off = 0; // o Photon também não respondeu ao aparelho: descansa, senão cada letra digitada espera de novo
/** Pergunta ao Photon daqui; vazio se ele não responder em 5 s. */
async function ask(urls) {
  if (Date.now() < off) return [];
  try {
    return await Promise.all(urls.map(async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(5000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }));
  } catch { off = Date.now() + 5 * 60_000; return []; }
}

/** O servidor é quem busca. Se o Photon recusar o servidor, ele devolve `direct`: o aparelho pergunta e o servidor só ordena, juntando a base de empresas dele. */
async function orDirect(path, options, post) {
  try { return await api(path, options); } catch (e) {
    if (!e.direct?.length) throw e;
    try {
      const found = await ask(e.direct);
      const r = await api(post.path, { method: 'POST', body: { ...post.body, found }, signal: options.signal });
      if (!found.length && !r.results?.length) throw e; // sem o Photon, só vale se a base de empresas achou
      return { ...r, partial: !found.length };
    } catch (e2) { throw options.signal?.aborted ? options.signal.reason : e2.status ? e2 : e; }
  }
}

/** `{ results, partial }`. `partial`: o Photon não respondeu e vieram só empresas, sem ruas nem endereços. */
export const searchPlaces = ({ region, q, at, asked, signal }) => orDirect(`/api/geocode?region=${region}&q=${encodeURIComponent(q)}${at && `&at=${at}`}${asked ? '&asked=1' : ''}`, { signal, timeoutMs: 25_000 }, { path: `/api/geocode?region=${region}`, body: { q, at } });
/** Nome do lugar num ponto (mapa ou GPS), ou null sem resposta. */
export const nameAt = async (coords, region) => { try { return (await orDirect(`/api/reverse?region=${region}&at=${coords.join(',')}`, { timeoutMs: 7000 }, { path: '/api/reverse', body: {} })).place; } catch { return null; } };
