import { useEffect, useState } from 'react';

/** O relógio anda: "há 3 minutos" precisa virar "há 4" sem esperar dado novo. */
export function useNow(everyMs = 20_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), everyMs); return () => clearInterval(t); }, [everyMs]);
  return now;
}
