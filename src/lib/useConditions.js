import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { fetchDirect } from './direct.js';

/** Quando o Open-Meteo recusa o servidor, `direct` traz o que falta: o aparelho busca e o servidor refaz a conta com isso. */
async function withDirect(path, c) {
  const found = await fetchDirect(c.direct);
  return found ? api(path, { method: 'POST', body: found }).catch(() => c) : c;
}

/** Situação da cidade (previsão, ruas, avisos, relatos) no período, atualizada de 5 em 5 min. `at`: "lon,lat" da pessoa, ou vazio. */
export function useConditions(regionId, period, at) {
  const [cond, setCond] = useState(null);
  const [state, setState] = useState('loading'); // loading | refreshing | ok | error
  const [error, setError] = useState('');
  const [reports, setReports] = useState([]);
  const wanted = useRef('');

  const reload = useCallback(async () => {
    if (!regionId) return;
    const key = `${regionId}:${period}:${at}`;
    const newCity = !wanted.current.startsWith(`${regionId}:`);
    wanted.current = key;
    if (newCity) { setCond(null); setReports([]); }
    setState((s) => (s === 'loading' || newCity ? 'loading' : 'refreshing'));
    try {
      const path = `/api/conditions?region=${regionId}&period=${period}${at && `&at=${at}`}`;
      const c = await withDirect(path, await api(path));
      if (wanted.current !== key) return; // resposta de outra cidade ou período
      setCond(c); setReports(c.reports); setState('ok'); setError('');
    } catch (e) { if (wanted.current !== key) return; setError(e.message); setState('error'); }
  }, [regionId, period, at]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { const t = setInterval(reload, 5 * 60_000); return () => clearInterval(t); }, [reload]);

  return { cond, state, error, reload, reports, setReports };
}

let lastGrid = null; // { at, found }: a malha pesa, então o aparelho a busca no máximo uma vez por hora
async function zonesDirect(path, options, e) {
  if (!e.direct) throw e;
  if (!lastGrid || Date.now() - lastGrid.at > 3600_000) lastGrid = { at: Date.now(), found: await fetchDirect(e.direct) };
  if (!lastGrid.found) { lastGrid = null; throw e; }
  return api(path, { ...options, method: 'POST', body: lastGrid.found });
}

/** Zonas de chuva e calor do estado no período, ou null enquanto não chegam. */
export function useStateZones(period) {
  const [zones, setZones] = useState(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    const path = `/api/zones?period=${period}`, options = { signal: ctrl.signal, timeoutMs: 40_000 };
    api(path, options).catch((e) => zonesDirect(path, options, e)).then(setZones).catch((e) => { if (e.name !== 'AbortError') setZones(null); });
    const t = setTimeout(() => setTurn((n) => n + 1), 10 * 60_000);
    return () => { ctrl.abort(); clearTimeout(t); };
  }, [period, turn]);
  return zones;
}
