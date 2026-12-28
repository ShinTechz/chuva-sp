import { native, serverUrl } from './server.js';

export class ApiError extends Error {
  constructor(message, status, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}

/** fetch com timeout e mensagens que fazem sentido para quem usa */
export async function api(path, { method = 'GET', body, headers = {}, timeoutMs = 20_000, signal } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  signal?.addEventListener('abort', () => ctrl.abort(signal.reason));
  try {
    const res = await fetch(serverUrl() + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    // só um erro HTTP pode vir sem JSON; corpo cortado ou cancelado tem de falhar, senão vira uma resposta vazia
    const data = await res.json().catch((e) => { if (res.ok) throw e; return {}; });
    if (!res.ok) throw new ApiError(data.error || `Erro ${res.status}`, res.status, data);
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (signal?.aborted) throw signal.reason;
    if (e.name === 'TimeoutError' || ctrl.signal.aborted) throw new ApiError('O servidor demorou a responder.', 0);
    throw new ApiError(native ? 'O PC com o Chuva SP não respondeu. Ele está ligado e na mesma rede Wi-Fi?' : 'Sem conexão com o servidor local. Ele está rodando?', 0);
  } finally {
    clearTimeout(t);
  }
}

export function deviceId() {
  const k = 'chuva.device';
  let id = localStorage.getItem(k);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(k, id); }
  return id;
}
