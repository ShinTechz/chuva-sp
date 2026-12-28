import { useCallback, useEffect, useRef, useState } from 'react';
import { useLive } from './useLive.js';
import { rainWarnings, riverWarnings } from './watch.js';

/**
 * Chuva e rios medidos no estado, e o aviso quando aperta perto da pessoa (`at`, "lon,lat") ou da rota aberta (`line`).
 * As estações chegam todas na conexão e depois só as que mudam. `onEvent` recebe os outros eventos do canal.
 */
export function useMeasurements(regionId, { at, line, onEvent }) {
  const [stations, setStations] = useState([]);
  const [rivers, setRivers] = useState([]);
  const [warns, setWarns] = useState([]);
  const known = useRef(new Map());
  const warned = useRef(new Set());
  const spots = useRef([]);
  const warn = useCallback((list) => {
    const fresh = list.filter((w) => !warned.current.has(w.key));
    if (!fresh.length) return;
    fresh.forEach((w) => warned.current.add(w.key));
    setWarns((ws) => [...fresh, ...ws]);
  }, []);

  const live = useLive(regionId || 'santos', (msg) => {
    if (msg.type !== 'live') { onEvent(msg); return; }
    const before = known.current;
    const next = new Map(msg.full ? [] : before);
    for (const s of msg.stations) next.set(s.id, s);
    known.current = next;
    setStations([...next.values()]); setRivers(msg.rivers);
    warn([...riverWarnings(msg.rivers, spots.current), ...rainWarnings(msg.stations, before, spots.current)]);
  });

  // onde o app vigia a chuva: 5 km em volta da pessoa e 2 km de cada lado da rota aberta. A posição não sai do aparelho.
  useEffect(() => {
    spots.current = [at && { where: 'de você', coords: at.split(',').map(Number), maxM: 5000 }, line && { where: 'da sua rota', line, maxM: 2000 }].filter(Boolean);
    warn([...riverWarnings(rivers, spots.current), ...rainWarnings([...known.current.values()], null, spots.current)]);
  }, [at, line]); // eslint-disable-line react-hooks/exhaustive-deps

  return { stations, rivers, live, warns, dismiss: () => setWarns((ws) => ws.slice(1)) };
}
