import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const RETRY_MS = 30_000;
const MAX = 2000; // buscas e rotas criam uma chave por pedido: passou disso, sai a mais antiga

/**
 * Cache em memória com "stale-if-error": se a fonte falhar, devolve o último dado bom
 * marcado como desatualizado, com a mensagem de erro. Requisições simultâneas
 * para a mesma chave compartilham a mesma promessa.
 * Fonte que acabou de falhar descansa RETRY_MS: com dado antigo em mãos, ninguém espera o tempo esgotar a cada pedido.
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
  const put = (key, entry) => {
    store.delete(key); // volta para o fim da fila
    store.set(key, entry);
    if (store.size > MAX) store.delete(store.keys().next().value);
  };
  const inflight = new Map();

  async function get(key, ttlMs, loader) {
    const hit = store.get(key);
    if (hit && hit.expiresAt > now()) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: false, error: null };
    if (hit?.failed && now() - hit.failed.at < RETRY_MS) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: true, error: hit.failed.error };
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      try {
        const data = await loader();
        const fetchedAt = now();
        put(key, { data, fetchedAt, expiresAt: fetchedAt + ttlMs });
        if (file && keep(key)) save();
        return { data, fetchedAt, stale: false, error: null };
      } catch (e) {
        if (hit) {
          hit.failed = { at: now(), error: e.message };
          return { data: hit.data, fetchedAt: hit.fetchedAt, stale: true, error: e.message };
        }
        // limite estourado: descansa mesmo sem dado, senão cada pedido gasta mais do limite
        if (e.status === 429) put(key, { data: null, fetchedAt: null, expiresAt: 0, failed: { at: now(), error: e.message } });
        return { data: null, fetchedAt: null, stale: true, error: e.message };
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, p);
    return p;
  }

  return { get };
}
