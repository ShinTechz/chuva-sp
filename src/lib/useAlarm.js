import { useCallback, useEffect, useRef, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { checkPath, planAlarm } from './alarm.js';
import { api } from './api.js';
import { native, serverUrl } from './server.js';

// feito em Java, em android/app/src/main/java/br/app/chuvasp: quem acorda o celular é o Android, com a tela apagada e o app fechado
const Alarm = registerPlugin('Alarm');
const TRIP = 'chuva.plan'; // a viagem agendada: o Android guarda só o que precisa para tocar
const saved = () => { try { const t = JSON.parse(localStorage.getItem(TRIP)); return t?.from && t.to && t.mode ? t : null; } catch { return null; } };

/** Despertador do plano de viagem. No navegador só existe o teste, e ele depende da aba aberta. */
export function useAlarm() {
  const [status, setStatus] = useState(null); // { wakeAt, ringAt, minutes, place, test, last?, missedAt?, battery?, autostart?, fullScreen?, xiaomi? }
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

  /** Calcula agora quanto a rota muda com chuva e marca. Devolve o que foi marcado. */
  const start = async (trip, test) => {
    const { from, to, mode, wake } = trip;
    // finge a chuva para saber a diferença; de madrugada o celular refaz a conta com a previsão de verdade
    const rainy = await api(`${checkPath(trip, true)}&in=0`, { timeoutMs: 90_000 });
    const a = planAlarm(trip, rainy.minutes, test);
    localStorage.setItem(TRIP, JSON.stringify({ from: { title: from.title, coords: from.coords }, to: { title: to.title, subtitle: to.subtitle, coords: to.coords }, mode, wake }));
    if (native) { await Alarm.set({ ...a, url: serverUrl() + a.path }); await refresh(); return a; }
    clearTimeout(timer.current);
    setStatus(a);
    timer.current = setTimeout(() => { setStatus(null); setRinging({ ...rainy, place: a.place }); }, a.ringAt - Date.now());
    return a;
  };
  return {
    status, ringing, refresh, saved,
    set: (trip) => start(trip, false),
    test: (trip) => start(trip, true),
    cancel: async () => { clearTimeout(timer.current); if (native) { await Alarm.cancel(); await refresh(); } else setStatus(null); },
    stop: () => setRinging(null),
    openSettings: (what) => Alarm.openSettings({ what }),
  };
}
