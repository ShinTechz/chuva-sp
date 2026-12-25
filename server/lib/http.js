import { config } from '../config.js';

export class SourceError extends Error {
  constructor(source, message, status) {
    super(`${source}: ${message}`);
    this.source = source;
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retriable = (status) => status === 429 || status >= 500;

/**
 * fetch com timeout, retry exponencial (429/5xx/rede) e parse de JSON validado.
 * Lança SourceError com o nome da fonte para o front mostrar de onde veio a falha.
 */
export async function fetchJson(source, url, { method = 'GET', body, headers = {}, timeoutMs = 12_000, retries = 2 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(400 * 2 ** (attempt - 1));
    try {
      const res = await fetch(url, {
        method,
        body,
        headers: { 'user-agent': config.userAgent, accept: 'application/json', ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 204) throw new SourceError(source, 'sem conteúdo (204)', 204);
      const text = await res.text();
      if (!res.ok) {
        const err = new SourceError(source, `HTTP ${res.status}`, res.status);
        if (retriable(res.status)) { lastErr = err; continue; }
        err.body = text.slice(0, 300);
        throw err;
      }
      try {
        return JSON.parse(text);
      } catch {
        throw new SourceError(source, 'resposta não é JSON válido');
      }
    } catch (e) {
      if (e instanceof SourceError && !retriable(e.status ?? 0)) throw e;
      lastErr = e instanceof SourceError ? e : new SourceError(source, e.name === 'TimeoutError' ? 'tempo esgotado' : [e.message, e.cause?.code].filter(Boolean).join(' '));
    }
  }
  throw lastErr;
}
