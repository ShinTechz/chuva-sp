import { api } from './api.js';
import { searchUrl, parseSearch, reverseUrl, parseReverse } from '../../shared/photon.js';

// Pede ao servidor (que tem cache). Se ele não alcançar o Photon (502), o navegador consulta direto.
async function withFallback(path, options, direct) {
  try {
    return await api(path, options);
  } catch (e) {
    if (e.status !== 502) throw e;
    try { return await direct(); } catch (e2) { throw e2.name === 'AbortError' ? e2 : e; }
  }
}

export async function searchPlaces(region, q, { signal } = {}) {
  const r = await withFallback(`/api/geocode?region=${region.id}&q=${encodeURIComponent(q)}`, { signal },
    async () => ({ results: parseSearch(await api(searchUrl(region, q), { signal, timeoutMs: 8000 }), region, q) }));
  return r.results;
}

export async function placeAt(region, coords) {
  const r = await withFallback(`/api/reverse?region=${region.id}&at=${coords.join(',')}`, { timeoutMs: 7000 },
    async () => ({ place: parseReverse(await api(reverseUrl(coords), { timeoutMs: 7000 })) }));
  return r.place;
}
