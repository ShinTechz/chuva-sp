import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapView from './map/MapView.jsx';
import Sheet from './components/Sheet.jsx';
import Icon from './components/Icon.jsx';
import RainStrip from './components/RainStrip.jsx';
import PeriodChips, { periodsOf } from './components/PeriodChips.jsx';
import SearchPanel from './components/SearchPanel.jsx';
import { RouteHeader, RouteCards, TravelMode } from './components/RouteView.jsx';
import HazardList from './components/HazardList.jsx';
import LivePanel from './components/LivePanel.jsx';
import History from './components/History.jsx';
import RainWarning from './components/RainWarning.jsx';
import Collapse from './components/Collapse.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import ReportDialog from './components/ReportDialog.jsx';
import { Legend } from './components/MapOverlays.jsx';
import CityDialog from './components/CityDialog.jsx';
import RouteSearching from './components/RouteSearching.jsx';
import Alerts from './components/Alerts.jsx';
import LocateNote from './components/LocateNote.jsx';
import WeatherCard from './components/WeatherCard.jsx';
import { outlook, measuredNow } from './lib/outlook.js';
import { api, deviceId } from './lib/api.js';
import { locate, locateError, whereAmI, isRough, savedHere, saveHere } from './lib/locate.js';
import { RouteWhy, BestTime } from './components/RouteWhy.jsx';
import { useLive } from './lib/useLive.js';
import { useNow } from './lib/useNow.js';
import { areaRain, rainWarnings, riverWarnings } from './lib/watch.js';
import { nearestZone } from './lib/geo.js';
import { relTime, updated } from './lib/format.js';
import { usePlaces, usePrefs, useTheme } from './lib/places.js';

const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const CITY_KEY = 'chuva.city';
const STATE_VIEW = { coords: [-48.7, -22.4], zoom: 6.3 };

const useDesktop = () => {
  const q = '(min-width: 900px)';
  const [d, setD] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setD(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return d;
};

export default function App() {
  const [theme, themeChoice, setTheme] = useTheme();
  const [prefs, setPrefs] = usePrefs();
  const { layers } = prefs;
  const desktop = useDesktop();
  const { places, setHome, setWork, addSaved, removeSaved, addRecent, clearRecent } = usePlaces();
  const [meta, setMeta] = useState(null);
  const [metaErr, setMetaErr] = useState('');
  const [region, setRegion] = useState(null); // cidade escolhida pela pessoa
  const [destRegion, setDestRegion] = useState(null); // cidade do destino, enquanto a rota está aberta
  const [cityOpen, setCityOpen] = useState(false);
  const [period, setPeriod] = useState('agora');
  const [cond, setCond] = useState(null);
  const [condState, setCondState] = useState('loading');
  const [condErr, setCondErr] = useState('');
  const [reports, setReports] = useState([]);
  const [mode, setMode] = useState('home'); // home | search | route
  const [target, setTarget] = useState('to');
  const [snap, setSnap] = useState('peek');
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [me, setMe] = useState(null);
  const [travel, setTravel] = useState('auto');
  const [plan, setRoute] = useState(null);
  // sem comparação, o app trabalha só com a rota recomendada
  const route = useMemo(() => (plan && !prefs.compare ? { ...plan, routes: plan.routes.slice(0, 1), hidden: plan.routes.length - 1 } : plan), [plan, prefs.compare]);
  const [routeState, setRouteState] = useState('idle');
  const [routeErr, setRouteErr] = useState('');
  const [loc, setLoc] = useState(null); // busca da posição: { phase: off | ask | searching | rough | error, margin, text, quiet }
  const [here, setHere] = useState(savedHere);
  const [zoneMap, setZoneMap] = useState(null);
  const [routeTry, setRouteTry] = useState(0);
  const [choice, setChoice] = useState(0);
  const [pick, setPick] = useState(null); // 'from' | 'to' | 'report' | 'home' | 'work' | 'new'
  const [reportPoint, setReportPoint] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [focus, setFocus] = useState(null);
  const [mapErr, setMapErr] = useState('');

  const shown = (mode === 'route' && destRegion) || region;
  const regionId = shown?.id;
  const say = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? '' : t)), 5000); }, []);

  useEffect(() => { document.documentElement.dataset.theme = theme; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'claro' ? '#FFFFFF' : '#0B1D2A'); }, [theme]);

  const chooseCity = useCallback((r) => { setRegion(r); localStorage.setItem(CITY_KEY, r.id); }, []);
  const loadMeta = useCallback(async () => {
    setMetaErr('');
    try {
      const m = await api('/api/regions');
      const saved = localStorage.getItem(CITY_KEY);
      const { region: r } = await api(`/api/region?region=${m.cities.some((c) => c.id === saved) ? saved : m.default}`);
      setMeta(m); setRegion(r);
    } catch (e) { setMetaErr(e.message); }
  }, []);
  useEffect(() => { loadMeta(); }, [loadMeta]);

  // a previsão do cartão é a do ponto da pessoa, quando ele é confiável
  const at = (me && !isRough(me.accuracy) ? me : here)?.coords?.join(',') || '';
  const wanted = useRef('');
  const loadCond = useCallback(async () => {
    if (!regionId) return;
    const key = `${regionId}:${period}:${at}`;
    const newCity = !wanted.current.startsWith(`${regionId}:`);
    wanted.current = key;
    if (newCity) { setCond(null); setReports([]); }
    setCondState((s) => (s === 'ok' && !newCity ? 'refreshing' : 'loading'));
    try {
      const c = await api(`/api/conditions?region=${regionId}&period=${period}${at && `&at=${at}`}`);
      if (wanted.current !== key) return; // resposta de outra cidade ou período
      setCond(c); setReports(c.reports); setCondState('ok'); setCondErr('');
    } catch (e) { if (wanted.current !== key) return; setCondErr(e.message); setCondState('error'); }
  }, [regionId, period, at]);
  useEffect(() => { loadCond(); }, [loadCond]);
  useEffect(() => { const t = setInterval(loadCond, 5 * 60_000); return () => clearInterval(t); }, [loadCond]);

  // zonas do estado: chuva e calor
  const [zonesTry, setZonesTry] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    api(`/api/zones?period=${period}`, { signal: ctrl.signal, timeoutMs: 40_000 }).then(setZoneMap).catch((e) => { if (e.name !== 'AbortError') setZoneMap(null); });
    const t = setTimeout(() => setZonesTry((n) => n + 1), 10 * 60_000);
    return () => { ctrl.abort(); clearTimeout(t); };
  }, [period, zonesTry]);

  // medições do estado (cada estação mede de 10 em 10 min): chegam todas na conexão e depois só as que mudam
  const [stations, setStations] = useState([]);
  const [rivers, setRivers] = useState([]);
  const [warns, setWarns] = useState([]);
  const liveMap = useRef(new Map());
  const warned = useRef(new Set());
  const spots = useRef([]);
  const warn = useCallback((list) => {
    const fresh = list.filter((w) => !warned.current.has(w.key));
    if (!fresh.length) return;
    fresh.forEach((w) => warned.current.add(w.key));
    setWarns((ws) => [...fresh, ...ws]);
  }, []);

  const soon = useRef(null);
  const live = useLive(regionId || 'santos', (msg) => {
    if (msg.type === 'hello') setReports(msg.reports);
    if (msg.type === 'report:new') {
      setReports((rs) => [...rs.filter((r) => r.id !== msg.report.id), msg.report]);
      clearTimeout(soon.current); soon.current = setTimeout(loadCond, 800);
    }
    if (msg.type === 'report:expired') setReports((rs) => rs.filter((r) => !msg.ids.includes(r.id)));
    if (msg.type === 'conditions:changed') loadCond();
    if (msg.type === 'live') {
      const before = liveMap.current;
      const next = new Map(msg.full ? [] : before);
      for (const s of msg.stations) next.set(s.id, s);
      liveMap.current = next;
      setStations([...next.values()]); setRivers(msg.rivers);
      warn([...riverWarnings(msg.rivers, spots.current), ...rainWarnings(msg.stations, before, spots.current)]);
    }
  });

  const getLocation = useCallback(async (quiet = false) => {
    let perm = null;
    try { perm = await navigator.permissions.query({ name: 'geolocation' }); } catch { /* navegador sem essa consulta */ }
    setLoc({ phase: perm?.state === 'prompt' ? 'ask' : 'searching' });
    const answered = () => setLoc((l) => (l?.phase === 'ask' ? { phase: 'searching' } : l));
    perm?.addEventListener('change', answered);
    try {
      const p = await whereAmI(() => locate(undefined, undefined, (margin) => setLoc({ phase: 'searching', margin })));
      setMe(p);
      setLoc(isRough(p.accuracy) ? { phase: 'rough', margin: p.accuracy, quiet } : null);
      return p;
    } catch (e) {
      setLoc(quiet ? { phase: 'off' } : { phase: 'error', text: locateError(e) });
      throw e;
    } finally { perm?.removeEventListener('change', answered); }
  }, []);
  const regionAt = async (coords) => (await api(`/api/region?at=${coords.join(',')}`)).region;
  // `shown`: o painel já explica a falha (LocateNote), sem repetir no aviso flutuante
  const myPlace = async (quiet) => {
    let p;
    try { p = await getLocation(quiet); } catch (e) { throw Object.assign(new Error(locateError(e)), { shown: true }); }
    if (isRough(p.accuracy)) throw Object.assign(new Error('Localização imprecisa.'), { shown: true });
    const city = await regionAt(p.coords); // fora do estado: erro com a mensagem do servidor
    return { place: { title: 'Minha localização', ...p }, city };
  };
  // nome do lugar num ponto (mapa ou GPS); sem resposta, fica o rótulo genérico
  const nameOf = async (coords) => {
    try { return (await api(`/api/reverse?region=${regionId}&at=${coords.join(',')}`, { timeoutMs: 7000 })).place; } catch { return null; }
  };
  const rename = (setter, place, keepTitle) => {
    nameOf(place.coords).then((n) => {
      if (!n) return;
      setter((cur) => (cur && cur.coords === place.coords ? { ...cur, title: keepTitle ? cur.title : n.title, subtitle: keepTitle ? [n.title, n.subtitle].filter(Boolean).join(' · ') : n.subtitle } : cur));
    });
  };

  /** Guarda "estou aqui" e usa na hora, inclusive como partida de uma rota que espera a origem. */
  const pinHere = async (place) => {
    const p = { title: place.title, subtitle: place.subtitle, coords: place.coords };
    try { chooseCity(await regionAt(p.coords)); } catch (e) { say(e.message); return; }
    saveHere(p); setHere(p); setLoc(null);
    setMe({ coords: p.coords, accuracy: 0, pinned: true });
    if (to) { setFrom({ title: 'Minha localização', coords: p.coords, pinned: true, subtitle: p.title }); setMode('route'); setSnap('half'); }
    else { setMode('home'); setSnap('peek'); setFocus({ coords: p.coords, zoom: 15, t: Date.now() }); }
    say('Pronto. O app vai usar este ponto como sua localização neste aparelho.');
  };
  const forgetHere = () => { saveHere(null); setHere(null); setMe(null); say('Ponto apagado.'); };

  // já deu permissão antes: abre na cidade onde a pessoa está
  const started = useRef(false);
  useEffect(() => {
    if (!meta || started.current) return;
    started.current = true;
    (async () => {
      try {
        if (!savedHere() && (await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') { setLoc({ phase: 'off' }); return; }
        const { place, city } = await myPlace(true);
        chooseCity(city);
        setFocus({ coords: place.coords, zoom: 11.3, t: Date.now() });
      } catch { /* sem posição: fica a última cidade usada */ }
    })();
  }, [meta]); // eslint-disable-line react-hooks/exhaustive-deps

  // o destino manda na chuva mostrada: de Santos a Campinas, mostra a chuva de Campinas
  useEffect(() => {
    if (mode !== 'route' || !to) { setDestRegion(null); return; }
    let alive = true;
    regionAt(to.coords).then((r) => alive && setDestRegion(r)).catch(() => {});
    return () => { alive = false; };
  }, [mode, to]);

  // rota
  const routed = useRef('');
  const hazardKey = (cond?.hazards || []).map((h) => h.id + h.status).join('|');
  useEffect(() => {
    if (mode !== 'route' || !from || !to || !regionId) { routed.current = ''; setRoute(null); setRouteState('idle'); return; }
    const ctrl = new AbortController();
    const key = [from.coords, to.coords, travel, period, routeTry].join('|');
    // só mudou a situação das ruas: recalcula sem apagar a rota da tela
    if (routed.current !== key) { setRoute(null); setRouteState('loading'); }
    api(`/api/route?region=${regionId}&from=${from.coords.join(',')}&to=${to.coords.join(',')}&mode=${travel}&period=${period}`, { signal: ctrl.signal, timeoutMs: 35_000 })
      .then((r) => { routed.current = key; setRoute(r); setChoice(0); setRouteState('ok'); })
      .catch((e) => { if (e.name !== 'AbortError') { setRouteErr(e.message); setRouteState('error'); } });
    return () => ctrl.abort();
  }, [mode, from?.coords, to?.coords, travel, period, !!regionId, hazardKey, routeTry]); // eslint-disable-line react-hooks/exhaustive-deps

  const startRoute = async (dest) => {
    setTo(dest); setMode('route'); setSnap('half');
    if (!from) {
      try { const { place } = await myPlace(); setFrom((cur) => cur || place); rename(setFrom, place, true); } catch { /* sem posição boa: o painel pede para marcar o ponto */ }
    }
  };

  const choose = (place) => {
    const t = target;
    if (t === 'from') setLoc(null);
    if (place.note) say(place.note);
    if (prefs.recents && ['to', 'from'].includes(t) && place.title !== 'Minha localização') addRecent(place);
    if (place.title === 'Minha localização' && (t === 'from' || t === 'to')) {
      if (t === 'from') { setFrom(place); setMode('route'); setSnap('half'); rename(setFrom, place, true); return; }
      startRoute(place); rename(setTo, place, true); return;
    }
    if (t === 'here') { pinHere(place); return; }
    if (t === 'home') { setHome(place); say('Casa salva neste aparelho.'); setMode('home'); setSnap('peek'); return; }
    if (t === 'work') { setWork(place); say('Trabalho salvo neste aparelho.'); setMode('home'); setSnap('peek'); return; }
    if (t === 'new') { addSaved(place); say(`${place.title} salvo neste aparelho.`); setMode('home'); setSnap('peek'); return; }
    if (t === 'from') { setFrom(place); setMode('route'); setSnap('half'); return; }
    startRoute(place);
  };
  const openSearch = (t) => { setTarget(t); setMode('search'); setSnap('full'); };
  const goPlace = (key) => {
    const p = places[key];
    if (p) startRoute(p); else openSearch(key);
  };

  const onPick = useCallback(async (coords) => {
    const place = { title: 'Ponto no mapa', subtitle: 'Buscando o nome do lugar…', coords };
    const p = pick;
    setPick(null);
    if (p === 'report') { setReportPoint(coords); setReportOpen(true); return; }
    try { await regionAt(coords); } catch (e) { say(e.message); return; }
    if (p === 'from') { setFrom(place); setMode('route'); setSnap('half'); rename(setFrom, place); return; }
    if (p === 'to') { startRoute(place); rename(setTo, place); return; }
    const n = await nameOf(coords);
    const named = { ...place, title: n?.title || 'Ponto no mapa', subtitle: n?.subtitle || '' };
    if (p === 'here') { pinHere(named); return; }
    if (p === 'home') { setHome(named); say('Casa salva neste aparelho.'); }
    else if (p === 'work') { setWork(named); say('Trabalho salvo neste aparelho.'); }
    else if (p === 'new') { addSaved(named); say(`${named.title} salvo neste aparelho.`); }
    setMode('home'); setSnap('peek');
  }, [pick, regionId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pick) return;
    const k = (e) => e.key === 'Escape' && setPick(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [pick]);

  const sendReport = async ({ rain, water }) => {
    const r = await api(`/api/reports?region=${regionId}`, { method: 'POST', body: { lat: reportPoint[1], lon: reportPoint[0], rain, water }, headers: { 'x-device-id': deviceId() } });
    setReports((rs) => (rs.some((x) => x.id === r.report.id) ? rs : [...rs, r.report]));
    setReportOpen(false);
    say('Relato enviado. Já aparece para todos e some em 3 horas.');
  };

  const locateMe = async () => {
    if (mode === 'search') setMode(to ? 'route' : 'home');
    if (snap === 'full') setSnap('half');
    try {
      const { place, city } = await myPlace();
      if (to && !from) { setFrom(place); rename(setFrom, place, true); } // a rota esperava só a origem
      else setFocus({ coords: place.coords, zoom: 15.5, t: Date.now() });
      say(place.pinned ? 'Este é o ponto que você marcou.' : `Você está aqui, com margem de ${place.accuracy} m.`);
      chooseCity(city);
    } catch (e) {
      if (e.shown) setSnap('half'); else say(e.message);
    }
  };
  const pickCity = async (id) => {
    setCityOpen(false);
    try {
      const { region: r } = await api(`/api/region?region=${id}`);
      chooseCity(r); setFocus({ coords: r.center, zoom: r.zoom - 1.5, t: Date.now() });
    } catch (e) { say(e.message); }
  };

  const vote = async (id, still) => {
    try {
      const v = await api('/api/reports/vote', { method: 'POST', body: { id, still }, headers: { 'x-device-id': deviceId() } });
      setReports((rs) => [...rs.filter((r) => r.id !== id), ...(v.removed ? [] : [v.report])]);
      say(v.removed ? 'Obrigado. O relato saiu do mapa.' : still ? 'Obrigado. O relato foi confirmado.' : 'Obrigado. Com mais uma pessoa dizendo o mesmo, o relato sai do mapa.');
      loadCond();
    } catch (e) { say(e.message); }
  };

  const closeRoute = () => { setMode('home'); setTo(null); setFrom(null); setRoute(null); setSnap('peek'); };

  const zone = useMemo(() => shown && nearestZone(shown.zones, to?.coords || from?.coords), [shown, to, from]);
  const win = cond?.windows?.[zone?.id];
  const nowHour = cond ? Number(cond.nowLocal.slice(11, 13)) : new Date().getHours();
  // o horário escolhido passou enquanto o app estava aberto: volta para "Agora"
  const gone = meta && !periodsOf(meta.periods, nowHour, !!meta.periods[period].tomorrow).includes(period);
  useEffect(() => { if (gone) setPeriod('agora'); }, [gone]);
  const alertSrc = cond?.sources?.find((s) => s.kind === 'aviso');
  const forecastSrc = cond?.sources?.find((s) => s.kind === 'previsao');
  // na rota entram também os pontos da cidade de saída e os relatos do caminho
  const mapHazards = useMemo(() => [...new Map([...(route?.hazards || []), ...(cond?.hazards || [])].map((h) => [h.id, h])).values()], [cond, route]);
  // onde o app vigia a chuva: 5 km em volta da pessoa e 2 km de cada lado da rota aberta. A posição não sai do aparelho.
  const line = route?.routes[choice]?.coords;
  useEffect(() => {
    spots.current = [at && { where: 'de você', coords: at.split(',').map(Number), maxM: 5000 }, line && { where: 'da sua rota', line, maxM: 2000 }].filter(Boolean);
    const all = [...liveMap.current.values()];
    warn([...riverWarnings(rivers, spots.current), ...rainWarnings(all, null, spots.current)]);
  }, [at, line]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useNow();
  const areaIbge = useMemo(() => new Set((cond?.gauges?.stations || []).map((s) => s.ibge)), [cond]);
  const inCity = (s) => areaIbge.has(s.ibge) || fold(s.city) === fold(shown?.name);
  const online = stations.filter((s) => s.online && inCity(s));
  const near = areaRain(online, now);
  // o topo fala da cidade: só os pluviômetros dela (os vizinhos ficam no card)
  const cityRain = areaRain(online.filter((s) => fold(s.city) === fold(shown?.name)), now);
  const flooded = (cond?.hazards || []).filter((h) => h.status === 'alagado').length;
  const w = cond?.weather;
  const temp = w?.temperature != null ? `${Math.round(w.temperature)}°` : null;
  const risky = (cond?.hazards || []).filter((h) => h.status === 'risco').length;

  // a resposta curta: dá para sair? Rua alagada agora vem antes da previsão
  const look = useMemo(() => outlook(cond?.hourly), [cond]);
  const answer = flooded ? { ...look, tone: 'flood', icon: 'flood', title: `${flooded} ${flooded === 1 ? 'rua alagada' : 'ruas alagadas'} agora, por relato`, action: 'Trace a rota para desviar.' } : look;

  const measured = shown && measuredNow(stations, at ? at.split(',').map(Number) : shown.center);
  const locNote = loc && <LocateNote loc={loc} onRetry={locateMe} onType={() => openSearch('here')} onMap={() => { setPick('here'); setSnap('peek'); }} />;
  const alerts = <Alerts alerts={cond?.alerts} nowLocal={cond?.nowLocal} checked={alertSrc?.fetchedAt && relTime(alertSrc.fetchedAt, now)} />;

  const sheetH = () => {
    if (desktop) return 0;
    const h = window.innerHeight;
    return { peek: Math.min(300, h * 0.42), half: h * 0.56, full: h * 0.9 }[snap];
  };
  const padding = () => (desktop ? { top: 90, bottom: 120, left: 90, right: 120 } : { top: mode === 'route' ? 150 : 70, bottom: sheetH() + 30, left: 40, right: 70 });

  if (metaErr) {
    return (
      <main className="fatal" role="alert">
        <Icon name="rain" size={56} />
        <h1>Não deu para abrir o app</h1>
        <p>{metaErr}</p>
        <p className="fine">Na pasta do projeto, rode <code>npm run dev</code>.</p>
        <button type="button" className="btn btn--primary" onClick={loadMeta}>Tentar de novo</button>
      </main>
    );
  }
  if (!meta || !region) return <main className="fatal" aria-busy="true"><Icon name="rain" size={56} /><p>Abrindo o mapa…</p></main>;

  const headline = condState === 'loading' ? 'Carregando…'
    : flooded ? `${flooded} ${flooded === 1 ? 'rua alagada' : 'ruas alagadas'} (relato)`
      : cityRain.n ? `${!cityRain.wet ? 'Sem chuva' : cityRain.wet * 2 < cityRain.n ? 'Chuva em parte da cidade' : 'Chuva na cidade'}, ${updated(cityRain.at, now)}` : 'Chuva: sem medição';
  const liveTxt = live === 'conectando' ? 'Conectando' : 'Reconectando';
  const routeHeader = mode === 'route' && <RouteHeader from={from} to={to} onEdit={(t) => openSearch(t)} onSwap={() => { setFrom(to); setTo(from); }} onBack={closeRoute} />;

  return (
    <div className={`app app--${mode} snap--${snap}`}>
      <h1 className="sr-only">Chuva em {shown.name}</h1>
      <MapView region={shown} zones={zoneMap?.period === period ? zoneMap : null} onVote={vote} onGo={(p) => { if (prefs.recents) addRecent(p); startRoute(p); }} searching={mode === 'route' && routeState === 'loading'} theme={theme} layers={layers} hazards={mapHazards} rainGrid={cond?.rainGrid} gauges={stations} reports={reports}
        route={route} choice={choice} onChoice={setChoice} from={from} to={to} me={me} pickMode={pick} onPick={onPick} focus={focus} onError={setMapErr} padding={padding} />

      {/* topo do mapa */}
      {!desktop && routeHeader && <div className="float-top">{routeHeader}</div>}
      {(desktop || mode !== 'route') && (
        <div className="topbar">
          <button type="button" className="fab fab--menu" onClick={() => setMenuOpen(true)} aria-label="Menu e configurações" aria-haspopup="dialog"><Icon name="menu" size={28} /><span>Menu</span></button>
          {mode !== 'route' && <div className="status" role="status">
            {live !== 'conectado' && <span className={`status__live status__live--${live}`} aria-hidden="true" />}
            <span>
              {!desktop && answer && <strong>{answer.title}</strong>}
              <span className="status__sub">{[desktop && temp, live !== 'conectado' && liveTxt, headline].filter(Boolean).join(' · ')}</span>
            </span>
          </div>}
        </div>
      )}
      <RainWarning list={warns} onClose={() => setWarns((ws) => ws.slice(1))} onShow={(w) => { setPrefs({ layers: { ...layers, gauges: true } }); setFocus({ coords: w.coords, zoom: 13.5, t: Date.now() }); if (!desktop) setSnap('peek'); setWarns((ws) => ws.slice(1)); }} />
      <div className="fab-stack">
        <button type="button" className={`fab ${loc?.phase === 'searching' || loc?.phase === 'ask' ? 'is-busy' : ''}`} onClick={locateMe} aria-label="Mostrar minha localização"><Icon name="locate" /></button>
      </div>
      {desktop && <Legend zones={zoneMap} hazards={mapHazards} layers={layers} />}

      <div className="actions">
        <button type="button" className={`report-fab ${pick === 'report' ? 'is-on' : ''}`} onClick={() => setPick(pick === 'report' ? null : 'report')} aria-pressed={pick === 'report'}>
          <Icon name="report" size={30} /><span>{pick === 'report' ? 'Cancelar' : 'Relatar'}</span>
        </button>
      </div>

      {pick && (
        <div className="pick-hint" role="status">
          <span>{pick === 'report' ? 'Toque onde está a água.' : pick === 'here' ? 'Aproxime e toque onde você está agora.' : 'Toque no mapa para marcar o ponto.'}</span>
          {pick === 'report' && <button type="button" className="link" onClick={async () => { setPick(null); try { const { place } = await myPlace(); setReportPoint(place.coords); setReportOpen(true); } catch { say('Não sabemos sua posição exata. Marque no mapa.'); } }}>Usar minha localização</button>}
          <button type="button" className="link" onClick={() => setPick(null)}>Cancelar</button>
        </div>
      )}
      {mapErr && <p className="map-error" role="alert">O mapa base não carregou ({mapErr}). Os dados continuam no painel.</p>}

      <Sheet snap={snap} onSnap={setSnap} header={mode} label={mode === 'route' ? 'Rota' : mode === 'search' ? 'Busca' : `Chuva em ${shown.name}`}>
        {mode === 'search' && ['from', 'to'].includes(target) && loc && !loc.quiet && loc.phase !== 'off' && locNote}
        {mode === 'search' && (
          <SearchPanel target={target} region={regionId} at={at} places={places} recents={['to', 'from'].includes(target) ? places.recent : []} onChoose={choose}
            onBack={() => setMode(to ? 'route' : 'home')}
            onPickOnMap={() => { setPick(target); setSnap('peek'); }}
            onLocate={['from', 'to'].includes(target) ? async () => { try { choose((await myPlace()).place); } catch (e) { if (!e.shown) say(e.message); } } : null} />
        )}

        {mode === 'home' && (
          <>
            <button type="button" className="city" onClick={() => setCityOpen(true)} aria-haspopup="dialog"><Icon name="pin" size={22} /><span className="sr-only">Cidade: </span><strong>{shown.name}</strong><span className="city__hint">Trocar cidade</span></button>
            <button type="button" className="where" onClick={() => openSearch('to')}><Icon name="search" /><span>Para onde?</span></button>
            {locNote}
            <div className="places" role="list" aria-label="Lugares salvos">
              <button type="button" role="listitem" className="place" onClick={() => goPlace('home')}><Icon name="home" size={24} /><span>Casa</span></button>
              <button type="button" role="listitem" className="place" onClick={() => goPlace('work')}><Icon name="work" size={24} /><span>Trabalho</span></button>
              {places.saved.map((p) => (
                <button key={p.id} type="button" role="listitem" className="place" onClick={() => startRoute(p)}><Icon name="star" size={22} /><span>{p.title}</span></button>
              ))}
            </div>

            <section className="now" aria-label={`Próximas 24 horas em ${shown.name}`}>
              {condState === 'loading' ? <div aria-busy="true"><div className="skel skel--title" /><div className="skel skel--strip" /></div> : (
                <>
                  {cond?.now ? <WeatherCard weather={cond.now} nowLocal={cond.nowLocal} /> : (
                    <div className="note note--error" role="alert"><p>{condErr || 'A previsão não respondeu agora.'}</p><button type="button" className="btn btn--soft" onClick={loadCond}>Tentar de novo</button></div>
                  )}
                  {answer && (
                    <p className="wx__tip"><Icon name={answer.icon} size={22} /><span><strong>{answer.title}.</strong> {answer.action}{measured && <small>{measured.text}. {measured.name}, {updated(measured.at, now)}.</small>}</span></p>
                  )}
                  {alerts}
                  {!forecastSrc?.stale && forecastSrc?.fetchedAt && <p className="fine">Tempo e temperatura são previsão de modelo do Open-Meteo, consultada {relTime(forecastSrc.fetchedAt, now)}.</p>}
                  {forecastSrc?.stale && forecastSrc.fetchedAt && <p className="note note--warn">Previsão de {relTime(forecastSrc.fetchedAt)}: a fonte não respondeu agora.</p>}
                </>
              )}
            </section>

            <PeriodChips periods={meta.periods} value={period} onChange={setPeriod} nowHour={nowHour} title="Previsão do mapa: para quando?" />
            <Collapse
              title="Ruas que já alagaram"
              summary={condState === 'loading' ? 'Carregando…' : (condState === 'error' && !cond) || (cond && !cond.forecast && !flooded) ? 'Previsão indisponível agora' : flooded || risky ? `${flooded ? `${flooded} alagada${flooded > 1 ? 's' : ''} agora, ` : ''}${risky} com chuva forte medida ou prevista` : 'Nenhuma com chuva forte medida ou prevista'}
              icon={<Icon name={flooded ? 'flood' : risky ? 'risk' : 'check'} size={26} />}
              tone={flooded ? 'flood' : risky ? 'risk' : null}>
              {condState === 'error' && !cond ? (
                <div className="note note--error" role="alert"><p>{condErr}</p><button type="button" className="btn btn--soft" onClick={loadCond}>Tentar de novo</button></div>
              ) : condState === 'loading' ? <div className="skel skel--row" aria-busy="true" /> : (
                <HazardList key={regionId} city={shown.name} hazards={cond.hazards} onFocus={(h) => { setFocus({ coords: h.coords, t: Date.now() }); if (!desktop) setSnap('peek'); }} />
              )}
            </Collapse>
            <Collapse title="Medições de chuva e rios" icon={<Icon name="gauge" size={26} />}
              summary={!stations.length ? 'Conectando…' : !online.length ? 'Nenhum pluviômetro transmitindo por aqui' : `${near.wet ? `Chuva em ${near.wet} de ${near.n} pluviômetros` : `Sem chuva em ${near.n} pluviômetros`}, ${updated(near.at, now)}`}>
              <LivePanel stations={stations} rivers={rivers} reports={reports} cityName={shown.name} inCity={inCity} at={at ? at.split(',').map(Number) : null} live={live} onFocus={(x) => { if (x.acc) setPrefs({ layers: { ...layers, gauges: true } }); setFocus({ coords: x.coords, zoom: 14, t: Date.now() }); if (!desktop) setSnap('peek'); }} />
            </Collapse>
            <Collapse title="Previsto x choveu" icon={<Icon name="clock" size={26} />} summary="O que o app previa e o que os pluviômetros mediram">
              <History key={regionId} regionId={regionId} cityName={shown.name} stamp={cond?.generatedAt} />
            </Collapse>
          </>
        )}

        {mode === 'route' && (
          <>
            {desktop && routeHeader}
            <TravelMode mode={travel} onMode={setTravel} />
            <PeriodChips periods={meta.periods} value={period} onChange={setPeriod} nowHour={nowHour} title="Quando você vai sair?" leaving />
            {!from && loc && loc.phase !== 'off' ? locNote : !from ? (
              <div className="empty"><Icon name="dot" size={36} /><p>Escolha de onde você sai para comparar as rotas.</p><button type="button" className="btn btn--primary" onClick={() => openSearch('from')}>Escolher origem</button></div>
            ) : routeState === 'loading' ? (
              <RouteSearching mode={travel} />
            ) : routeState === 'error' ? (
              <div className="note note--error" role="alert"><p>{routeErr}</p><div className="note__row">{travel !== 'auto' && <button type="button" className="btn btn--primary" onClick={() => setTravel('auto')}><Icon name="car" size={20} />Ver de carro</button>}<button type="button" className="btn btn--soft" onClick={() => setRouteTry((n) => n + 1)}>Tentar de novo</button></div></div>
            ) : route && (
              <>
                <RouteCards route={route} choice={choice} onChoice={setChoice} hazards={route.hazards} onCompare={() => setPrefs({ compare: true })} />
                {choice === 0 && <><RouteWhy route={route} /><BestTime departures={route.departures} walking={travel === 'pedestrian'} /></>}
              </>
            )}
            <section className="card card--hero" aria-label="Chuva no destino">
              <RainStrip compact window={win} zoneName={`No destino: ${shown.name}, ${zone?.name}`} day={period === 'agora' ? null : meta.periods[period].tomorrow ? 'amanhã' : 'hoje'} tide={cond?.tide?.hours} loading={condState === 'loading'} error={condErr} />
            </section>
            {to && to.title !== 'Minha localização' && !places.saved.some((p) => p.title === to.title) && (
              <button type="button" className="btn btn--soft btn--block" onClick={() => { addSaved(to); say(`${to.title} salvo neste aparelho.`); }}><Icon name="star" size={20} />Salvar destino</button>
            )}
          </>
        )}
      </Sheet>

      <ReportDialog open={reportOpen} point={reportPoint} onClose={() => setReportOpen(false)} onSubmit={sendReport} onRepick={() => { setReportOpen(false); setPick('report'); }} />
      <SettingsDrawer open={menuOpen} onClose={() => setMenuOpen(false)} onState={() => { setMenuOpen(false); setFocus({ ...STATE_VIEW, t: Date.now() }); setSnap('peek'); }} theme={themeChoice} onTheme={setTheme} prefs={prefs} onPrefs={setPrefs} onClearRecent={clearRecent} places={places}
        onRemove={(k) => (k === 'home' ? setHome(null) : k === 'work' ? setWork(null) : removeSaved(k))} onAdd={() => { setMenuOpen(false); openSearch('new'); }} sources={cond?.sources} live={live} here={here} onMoveHere={() => { setMenuOpen(false); openSearch('here'); }} onForgetHere={forgetHere} />
      <CityDialog open={cityOpen} cities={meta.cities} current={region.id} onPick={pickCity} onLocate={() => { setCityOpen(false); locateMe(); }} onClose={() => setCityOpen(false)} />
      <div className="toast" role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
