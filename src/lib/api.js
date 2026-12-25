export class ApiError extends Error {
  constructor(message, status, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}

/** fetch com timeout e mensagens que fazem sentido para quem usa */
export async function api(path, { method = 'GET', body, headers = {}, timeoutMs = 20_000, signal } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  signal?.addEventListener('abort', () => ctrl.abort(signal.reason));
  try {
    const res = await fetch(path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const data = await res.json().catch((e) => {
      if (ctrl.signal.aborted) throw ctrl.signal.reason ?? e; // cancelado no meio da resposta: não é uma resposta vazia
      if (res.ok) throw new ApiError('O servidor respondeu algo inesperado. Tente de novo.', res.status);
      return {};
    });
    if (!res.ok) throw new ApiError(data.error || `Erro ${res.status}`, res.status, data);
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e.name === 'AbortError' && signal?.aborted) throw e;
    if (e.name === 'TimeoutError' || ctrl.signal.aborted) throw new ApiError('O servidor demorou a responder.', 0);
    throw new ApiError('Sem conexão com o servidor. Verifique a internet e tente de novo.', 0);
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
