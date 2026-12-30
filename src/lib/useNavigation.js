import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRoute } from './direct.js';
import { progress, snap, speech, track } from './nav.js';
import { Device, native } from './server.js';

const say = (text) => {
  if (native) { Device.speak({ text }); return; }
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: 'pt-BR' }));
};
let lock = null; // no navegador, o próprio sistema solta a trava se a aba some
const keepAwake = async (on) => {
  if (native) { Device.keepAwake({ on }); return; }
  try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { /* bateria baixa: a tela pode apagar */ }
};

/**
 * Navegação passo a passo: segue o GPS, mostra e fala a próxima manobra e recalcula quando a pessoa sai da rota.
 * shortcut: só com o app aberto na tela, porque o GPS da página para em segundo plano; um serviço em Java resolveria.
 */
export function useNavigation() {
  const [trip, setTrip] = useState(null); // { route, hazards, to, mode } em andamento
  const [now, setNow] = useState(null); // { pos, accuracy, heading, index, step, toNext, left, leftS, eta, away, arrived }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false); // recalculando
  const [voice, setVoice] = useState(true);
  const [follow, setFollow] = useState(true);
  const mute = useRef(false);

  // a TomTom não permite usar o tempo dela na navegação: aqui vale o de rua livre
  const start = (t) => { setNow(null); setError(''); setFollow(true); setTrip({ ...t, route: { ...t.route, durationS: t.route.freeS || t.route.durationS } }); if (!mute.current) say(t.route.steps[0].text); };
  const stop = useCallback(() => { setTrip(null); setNow(null); setBusy(false); }, []);

  const running = !!trip;
  useEffect(() => { if (!running) return; keepAwake(true); return () => { keepAwake(false); }; }, [running]);

  useEffect(() => {
    if (!trip) return;
    const { route, to, mode } = trip, cum = track(route.coords), said = new Set();
    let along = 0, strays = 0, asked = 0, alive = true;
    const reroute = async (pos) => {
      asked = Date.now(); setBusy(true);
      try {
        const plan = await fetchRoute(`/api/route?from=${pos.map((n) => n.toFixed(6))}&to=${to.coords}&mode=${mode}&period=agora`, { timeoutMs: 35_000 });
        if (alive) { if (!mute.current) say('Rota recalculada'); setTrip({ route: plan.routes[0], hazards: plan.hazards, to, mode }); }
      } catch { /* sem rede: segue na rota antiga e tenta de novo na próxima leitura */ } finally { if (alive) setBusy(false); }
    };
    const id = navigator.geolocation.watchPosition(({ coords: c }) => {
      setError('');
      if (c.accuracy > 100) return; // leitura de antena ou Wi-Fi: jogaria a pessoa em outra rua
      const pos = [c.longitude, c.latitude], at = snap(route.coords, cum, pos, along), speed = c.speed || 0;
      const away = at.off > Math.max(45, c.accuracy * 1.5);
      strays = away ? strays + 1 : 0;
      if (!away) along = at.along;
      const p = progress(route, cum, along);
      const arrived = !away && p.left < 25;
      setNow({ pos, accuracy: c.accuracy, heading: speed > 1 && c.heading != null ? c.heading : at.heading, away: strays >= 3, arrived, eta: Date.now() + p.leftS * 1000, ...p });
      if (arrived) { navigator.geolocation.clearWatch(id); if (!mute.current) say('Você chegou ao destino'); return; }
      // ônibus e metrô: sair do traçado não muda a linha que a pessoa pegou
      if (strays >= 3 && mode !== 'transit' && Date.now() - asked > 10_000) { reroute(pos); return; }
      const text = !away && speech(p, speed, mode === 'pedestrian', said);
      if (text && !mute.current) say(text);
    }, (e) => setError(e.code === 1 ? 'Sem permissão de localização, não dá para seguir o percurso. Libere nas configurações do aparelho.' : 'Procurando o sinal do GPS…'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20_000 });
    return () => { alive = false; navigator.geolocation.clearWatch(id); };
  }, [trip]);

  return { trip, now, error, busy, voice, follow, start, stop, center: () => setFollow(true), loose: useCallback(() => setFollow(false), []), toggleVoice: () => { mute.current = voice; setVoice(!voice); if (voice && !native) window.speechSynthesis?.cancel(); } };
}
