import { useEffect, useMemo, useState } from 'react';
import { fetchRoute } from './direct.js';

/** Rotas entre `from` e `to`. `hazardKey` muda com a situação das ruas: recalcula sem apagar a rota da tela. */
export function useRoute({ active, from, to, travel, period, hazardKey, compare }) {
  const [turn, setTurn] = useState(0);
  const [answer, setAnswer] = useState({});
  const [failure, setFailure] = useState({});
  const [choice, setChoice] = useState(0);
  const url = active && from && to ? `/api/route?from=${from.coords.join(',')}&to=${to.coords.join(',')}&mode=${travel}&period=${period}${travel === 'auto' ? '&traffic=1' : ''}` : '';
  const key = url && `${url}#${turn}`;

  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    fetchRoute(url, { signal: ctrl.signal, timeoutMs: 35_000 })
      .then((plan) => { setAnswer({ key, plan }); setFailure({}); setChoice(0); })
      .catch((e) => { if (e.name !== 'AbortError') setFailure({ key, text: e.message }); });
    return () => ctrl.abort();
  }, [url, key, hazardKey]);

  // resposta de outra pergunta não vale
  const plan = key && answer.key === key ? answer.plan : null;
  const state = !key ? 'idle' : failure.key === key ? 'error' : plan ? 'ok' : 'loading';
  // sem comparação, o app trabalha só com a rota recomendada
  const route = useMemo(() => (plan && !compare ? { ...plan, routes: plan.routes.slice(0, 1), hidden: plan.routes.length - 1 } : plan), [plan, compare]);
  return { route, state, error: failure.text, choice, setChoice, retry: () => setTurn((n) => n + 1), clear: () => { setAnswer({}); setFailure({}); } };
}
