import { useCallback, useEffect, useState } from 'react';

// Lugares salvos só no aparelho (localStorage), sem conta.
const KEY = 'chuva.places.v1';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { home: v.home || null, work: v.work || null, saved: Array.isArray(v.saved) ? v.saved : [], recent: Array.isArray(v.recent) ? v.recent : [] };
  } catch { return { home: null, work: null, saved: [], recent: [] }; }
};

export function usePlaces() {
  const [places, setPlaces] = useState(read);
  // parte do que está gravado, para duas mudanças seguidas não se apagarem
  const write = useCallback((change) => { const next = { ...read(), ...change }; localStorage.setItem(KEY, JSON.stringify(next)); setPlaces(next); }, []);
  const clean = (p) => ({ title: p.title, subtitle: p.subtitle || '', coords: p.coords });
  return {
    places,
    setHome: (p) => write({ home: p && clean(p) }),
    setWork: (p) => write({ work: p && clean(p) }),
    addSaved: (p) => write({ saved: [...places.saved.filter((x) => x.title !== p.title), { id: crypto.randomUUID(), ...clean(p) }].slice(-12) }),
    removeSaved: (id) => write({ saved: places.saved.filter((x) => x.id !== id) }),
    addRecent: (p) => write({ recent: [clean(p), ...read().recent.filter((x) => x.title !== p.title || x.subtitle !== (p.subtitle || ''))].slice(0, 8) }),
    clearRecent: () => write({ recent: [] }),
  };
}

const PREFS = 'chuva.prefs';
const DEFAULTS = { layers: { poi: true, rain: true, heat: true, hazards: true, gauges: false, reports: true }, recents: true, compare: true };
/** Escolhas da pessoa, guardadas neste aparelho. */
export function usePrefs() {
  const [prefs, setPrefs] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem(PREFS)) || {}; return { ...DEFAULTS, ...v, layers: { ...DEFAULTS.layers, ...v.layers } }; } catch { return DEFAULTS; }
  });
  useEffect(() => { localStorage.setItem(PREFS, JSON.stringify(prefs)); }, [prefs]);
  return [prefs, useCallback((change) => setPrefs((p) => ({ ...p, ...change })), [])];
}

/** `choice`: claro, escuro ou auto (segue o aparelho). `theme` é o que vale agora. */
export function useTheme() {
  const [choice, setChoice] = useState(() => localStorage.getItem('chuva.theme') || 'claro');
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { const m = window.matchMedia('(prefers-color-scheme: dark)'); const f = () => setDark(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const set = (n) => { localStorage.setItem('chuva.theme', n); setChoice(n); };
  return [choice === 'auto' ? (dark ? 'escuro' : 'claro') : choice, choice, set];
}
