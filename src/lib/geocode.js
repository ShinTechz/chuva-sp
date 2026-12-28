import { api } from './api.js';

/** O servidor é quem busca. Se o Photon recusar o servidor, ele devolve `direct`: o aparelho pergunta e o servidor só ordena. */
async function orDirect(path, options, post) {
  try { return await api(path, options); } catch (e) {
    if (!e.direct?.length) throw e;
    try {
      const found = await Promise.all(e.direct.map(async (url) => { const r = await fetch(url, { signal: options.signal ?? AbortSignal.timeout(6000) }); if (!r.ok) throw e; return r.json(); }));
      return await api(post.path, { method: 'POST', body: { ...post.body, found }, signal: options.signal });
    } catch (e2) { throw options.signal?.aborted ? options.signal.reason : e2.status ? e2 : e; }
  }
}

export const searchPlaces = async ({ region, q, at, asked, signal }) => (await orDirect(`/api/geocode?region=${region}&q=${encodeURIComponent(q)}${at && `&at=${at}`}${asked ? '&asked=1' : ''}`, { signal, timeoutMs: 25_000 }, { path: `/api/geocode?region=${region}`, body: { q, at } })).results;
/** Nome do lugar num ponto (mapa ou GPS), ou null sem resposta. */
export const nameAt = async (coords, region) => { try { return (await orDirect(`/api/reverse?region=${region}&at=${coords.join(',')}`, { timeoutMs: 7000 }, { path: '/api/reverse', body: {} })).place; } catch { return null; } };
