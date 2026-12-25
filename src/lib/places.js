import { useCallback, useState } from 'react';

// Lugares salvos só no aparelho (localStorage), sem conta.
const KEY = 'chuva.places.v1';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { home: v.home || null, work: v.work || null, saved: Array.isArray(v.saved) ? v.saved : [] };
  } catch { return { home: null, work: null, saved: [] }; }
};

export function usePlaces() {
  const [places, setPlaces] = useState(read);
  const write = useCallback((next) => { localStorage.setItem(KEY, JSON.stringify(next)); setPlaces(next); }, []);
  const clean = (p) => ({ title: p.title, subtitle: p.subtitle || '', coords: p.coords });
  return {
    places,
    setHome: (p) => write({ ...places, home: p && clean(p) }),
    setWork: (p) => write({ ...places, work: p && clean(p) }),
    addSaved: (p) => write({ ...places, saved: [...places.saved.filter((x) => x.title !== p.title), { id: crypto.randomUUID(), ...clean(p) }].slice(-12) }),
    removeSaved: (id) => write({ ...places, saved: places.saved.filter((x) => x.id !== id) }),
  };
}

export function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('chuva.theme') || 'claro');
  const toggle = () => setTheme((t) => {
    const n = t === 'claro' ? 'escuro' : 'claro';
    localStorage.setItem('chuva.theme', n);
    return n;
  });
  const set = (n) => { localStorage.setItem('chuva.theme', n); setTheme(n); };
  return [theme, toggle, set];
}
