import { useCallback, useEffect, useRef, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { askPath, planAlarm } from './alarm.js';
import { fetchRoute } from './direct.js';
import { native, serverUrl } from './server.js';

// feito em Java, em android/app/src/main/java/br/app/chuvasp: quem acorda o celular é o Android, com a tela apagada e o app fechado
const Alarm = registerPlugin('Alarm');
const TRIP = 'chuva.plan'; // a viagem agendada: o Android guarda só o que precisa para tocar
const saved = () => { try { const t = JSON.parse(localStorage.getItem(TRIP)); return t?.from && t.to && t.mode ? t : null; } catch { return null; } };

/** Despertador do plano de viagem. No navegador só existe o teste, e ele depende da aba aberta. */
export function useAlarm() {
  const [status, setStatus] = useState(null); // { wakeAt, ringAt, minutes, by, prep, title, place, test, log?, last?, missedAt?, battery?, autostart?, fullScreen?, xiaomi? }
  const [ringing, setRinging] = useState(null);
  const timer = useRef(null);
  const refresh = useCallback(async () => { if (native) setStatus(await Alarm.state()); }, []);
  useEffect(() => {
    if (!native) return () => clearTimeout(timer.current);
    const f = () => { if (!document.hidden) refresh(); };
    f();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [refresh]);

  /** Os horários com a previsão de agora. O teste finge a chuva; de madrugada o celular refaz a conta. */
  const estimate = useCallback(async (trip, test = false, signal) => planAlarm(trip, await fetchRoute(askPath(trip, test), { timeoutMs: 90_000, signal }), test), []);
  const start = async (trip, a) => {
    const { from, to, mode, wake, arrive, prep, kind } = trip;
    localStorage.setItem(TRIP, JSON.stringify({ from: { title: from.title, coords: from.coords }, to: { title: to.title, subtitle: to.subtitle, coords: to.coords }, mode, wake, arrive, prep, kind, min: a.base }));
    if (native) { await Alarm.set({ ...a, url: serverUrl() + a.path }); await refresh(); return a; }
    clearTimeout(timer.current);
    setStatus(a);
    timer.current = setTimeout(() => { setStatus(null); setRinging(a); }, a.ringAt - Date.now());
    return a;
  };
  return {
    status, ringing, refresh, saved, estimate,
    set: start,
    test: async (trip) => start(trip, await estimate(trip, true)),
    cancel: async () => { clearTimeout(timer.current); if (native) { await Alarm.cancel(); await refresh(); } else setStatus(null); },
    stop: () => setRinging(null),
    openSettings: (what) => Alarm.openSettings({ what }),
  };
}
