/**
 * Cache em memória com "stale-if-error": se a fonte falhar, devolve o último dado bom
 * marcado como desatualizado, com a mensagem de erro. Requisições simultâneas
 * para a mesma chave compartilham a mesma promessa.
 */
export function createCache(now = () => Date.now()) {
  const store = new Map(); // key -> { data, fetchedAt, expiresAt }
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
