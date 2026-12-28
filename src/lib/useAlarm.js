import { useCallback, useEffect, useRef, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { realAlarm, testAlarm } from './alarm.js';
import { api } from './api.js';
import { native, serverUrl } from './server.js';

// feito em Java, em android/app/src/main/java/br/app/chuvasp: quem acorda o celular é o Android, com a tela apagada e o app fechado
const Alarm = registerPlugin('Alarm');
const FAILED = { early: true, title: 'Teste: não deu para conferir a chuva', text: 'O servidor não respondeu. Por segurança, o despertador toca no horário mais cedo.' };

/** Despertador. No navegador só existe o teste, e ele depende da aba aberta. */
export function useAlarm() {
  const [status, setStatus] = useState(null); // { wakeAt, earlyAt, ringAt, place, test, title?, last?, muted?, fullScreen? }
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

  const start = async (a) => {
    if (a.error) throw new Error(a.error);
    if (native) { await Alarm.set({ ...a, url: serverUrl() + a.path }); await refresh(); return a; }
    clearTimeout(timer.current);
    setStatus({ ...a, ringAt: a.earlyAt });
    timer.current = setTimeout(async () => {
      const r = await api(a.path, { timeoutMs: 40_000 }).catch(() => FAILED);
      timer.current = setTimeout(() => { setStatus(null); setRinging({ ...r, place: a.place }); }, Math.max(0, a.earlyAt - Date.now()));
    }, a.checkAt - Date.now());
    return a;
  };
  return {
    status, ringing, refresh,
    set: (trip) => start(realAlarm(trip)),
    test: (trip) => start(testAlarm(trip)),
    cancel: async () => { clearTimeout(timer.current); if (native) { await Alarm.cancel(); await refresh(); } else setStatus(null); },
    stop: () => setRinging(null),
    allowFullScreen: () => Alarm.fullScreenSettings(),
  };
}
