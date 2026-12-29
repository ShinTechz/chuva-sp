import { api } from './api.js';

/** Pergunta ao Open-Meteo o que ele recusou ao servidor (`direct`). Devolve o que veio, ou null se nada veio. */
export async function fetchDirect(direct = {}) {
  const found = {};
  await Promise.allSettled(Object.entries(direct).map(async ([k, url]) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (r.ok) found[k] = await r.json();
  }));
  return Object.keys(found).length ? found : null;
}

/** Rotas de uma viagem. Sem previsão no servidor, ele pede antes ao aparelho (`direct=1`) em vez de calcular a rota no escuro. */
export async function fetchRoute(path, options) {
  const first = await api(`${path}&direct=1`, options);
  if (!first.direct) return first;
  const found = await fetchDirect(first.direct);
  if (found) try { return await api(path, { ...options, method: 'POST', body: found }); } catch (e) { if (options.signal?.aborted || !e.status) throw e; }
  return api(path, options);
}
