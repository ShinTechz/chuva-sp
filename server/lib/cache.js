import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * Cache em memória com "stale-if-error": se a fonte falhar, devolve o último dado bom
 * marcado como desatualizado, com a mensagem de erro. Requisições simultâneas
 * para a mesma chave compartilham a mesma promessa.
 * `file` + `keep(chave)`: guarda essas chaves em disco, para reiniciar sem gastar o limite das fontes.
 */
export function createCache(now = () => Date.now(), { file = null, keep = () => false } = {}) {
  let store = new Map(); // key -> { data, fetchedAt, expiresAt }
  if (file && existsSync(file)) {
    try { store = new Map(JSON.parse(readFileSync(file, 'utf8')).filter(([k, v]) => now() - v.fetchedAt < (k.startsWith('poi:') ? 7 * 24 : 6) * 3600_000)); } catch { /* arquivo cortado: começa vazio */ }
  }
  const save = () => {
    try { writeFileSync(file, JSON.stringify([...store].filter(([k]) => keep(k)))); } catch (e) { console.warn('[chuva] cache em disco:', e.message); }
  };
  const inflight = new Map();

  async function get(key, ttlMs, loader) {
    const hit = store.get(key);
    if (hit && hit.expiresAt > now()) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: false, error: null };
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      try {
        const data = await loader();
        const fetchedAt = now();
        store.set(key, { data, fetchedAt, expiresAt: fetchedAt + ttlMs });
        if (file && keep(key)) save();
        return { data, fetchedAt, stale: false, error: null };
      } catch (e) {
        if (hit) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: true, error: e.message };
        return { data: null, fetchedAt: null, stale: true, error: e.message };
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, p);
    return p;
  }

  const invalidate = (key) => store.delete(key);
  return { get, invalidate };
}
