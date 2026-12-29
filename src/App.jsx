import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapView from './map/MapView.jsx';
import AlarmRinging from './components/AlarmRinging.jsx';
import CityDialog from './components/CityDialog.jsx';
import ConfirmPlace from './components/ConfirmPlace.jsx';
import GoBar from './components/GoBar.jsx';
import HomePanel from './components/HomePanel.jsx';
import Icon from './components/Icon.jsx';
import Loading from './components/Loading.jsx';
import LocateNote from './components/LocateNote.jsx';
import { Legend } from './components/MapOverlays.jsx';
import NavPanel from './components/NavPanel.jsx';
import PickHint from './components/PickHint.jsx';
import PlanDialog from './components/PlanDialog.jsx';
import RainWarning from './components/RainWarning.jsx';
import ReportDialog from './components/ReportDialog.jsx';
import RoutePanel from './components/RoutePanel.jsx';
import { RouteHeader } from './components/RouteView.jsx';
import SearchPanel from './components/SearchPanel.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import Sheet from './components/Sheet.jsx';
import TopBar from './components/TopBar.jsx';
import UpdateDialog from './components/UpdateDialog.jsx';
import { api, deviceId } from './lib/api.js';
import { clock } from './lib/format.js';
import { cityNow } from './lib/cityNow.js';
import { nearestZone } from './lib/geo.js';
import { nameAt } from './lib/geocode.js';
import { savedHere } from './lib/locate.js';
import { usePeriod } from './lib/period.js';
import { usePlaces, usePrefs, useTheme } from './lib/places.js';
import { useBack } from './lib/useBack.js';
import { useAlarm } from './lib/useAlarm.js';
import { useConditions, useStateZones } from './lib/useConditions.js';
import { regionAt, useLocation } from './lib/useLocation.js';
import { useMeasurements } from './lib/useMeasurements.js';
import { useNavigation } from './lib/useNavigation.js';
import { useNow } from './lib/useNow.js';
import { useRoute } from './lib/useRoute.js';

const CITY_KEY = 'chuva.city';
const MINE = 'Minha localização';

/** Cidades e períodos, mais a última cidade usada neste aparelho. */
const fetchStart = async () => {
  const meta = await api('/api/regions', { timeoutMs: 90_000 }); // o servidor gratuito dorme sem uso e leva até 1 minuto para acordar
  const saved = localStorage.getItem(CITY_KEY);
  return { meta, ...(await api(`/api/region?region=${meta.cities.some((c) => c.id === saved) ? saved : meta.default}`)) };
};

const useDesktop = () => {
  const q = '(min-width: 900px)';
  const [d, setD] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setD(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return d;
};

/** Junta os dados (hooks de lib/) com a navegação entre início, busca e rota. O que cada tela mostra fica em components/. */
export default function App() {
  const [theme, themeChoice, setTheme] = useTheme();
  const [prefs, setPrefs] = usePrefs();
  const { layers } = prefs;
  const desktop = useDesktop();
  const now = useNow();
  const { places, setHome, setWork, addSaved, removeSaved, addRecent, clearRecent } = usePlaces();

  // ---------- navegação ----------
  const [meta, setMeta] = useState(null);
  const [metaErr, setMetaErr] = useState('');
  const [region, setRegion] = useState(null); // cidade escolhida pela pessoa
  const [destRegion, setDestRegion] = useState(null); // cidade do destino, enquanto a rota está aberta
  const [mode, setMode] = useState('home'); // home | search | route
  const [target, setTarget] = useState('to');
  const [snap, setSnap] = useState('peek');
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [travel, setTravel] = useState('auto');
  const [pick, setPick] = useState(null); // 'from' | 'to' | 'report' | 'here' | 'home' | 'work' | 'new'
  const [check, setCheck] = useState(null); // resultado da busca com o pino no mapa, esperando a pessoa confirmar
  const [planning, setPlanning] = useState(false); // veio de "Agendar viagem": com a rota pronta, abre o agendamento
  const [reportPoint, setReportPoint] = useState(null);
  const [open, setOpen] = useState(null); // janela aberta: 'menu' | 'city' | 'report' | 'plan'
  const [toast, setToast] = useState('');
  const [focus, setFocus] = useState(null);
  const [mapErr, setMapErr] = useState('');

  const say = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? '' : t)), 5000); }, []);
  const lookAt = (view) => setFocus({ ...view, t: Date.now() });
  const goHome = () => { setMode('home'); setSnap('peek'); setPlanning(false); };
  const goRoute = () => { setMode('route'); setSnap('half'); };
  const openSearch = (t) => { setTarget(t); setMode('search'); setSnap('full'); };

  // ---------- dados ----------
  const shown = (mode === 'route' && to && destRegion) || region;
  const regionId = shown?.id;
  const { period, setPeriod, nowHour } = usePeriod(meta?.periods, now);
  const { loc, setLoc, me, here, at, myPlace, pin, forget } = useLocation();
  const conditions = useConditions(regionId, period, at);
  const { cond, reports, setReports, reload } = conditions;
  const zoneMap = useStateZones(period);
  const hazardKey = (cond?.hazards || []).map((h) => h.id + h.status).join('|');
  const trip = useRoute({ active: mode === 'route', from, to, travel, period, hazardKey, compare: prefs.compare });
  const { route, choice, setChoice } = trip;
  const alarm = useAlarm();
  const nav = useNavigation();
  const soon = useRef(null);
  const measurements = useMeasurements(regionId, {
    at, line: (nav.trip?.route || route?.routes[choice])?.coords,
    onEvent: (msg) => {
      if (msg.type === 'hello') setReports(msg.reports);
      if (msg.type === 'report:new') {
        setReports((rs) => [...rs.filter((r) => r.id !== msg.report.id), msg.report]);
        clearTimeout(soon.current); soon.current = setTimeout(reload, 800);
      }
      if (msg.type === 'report:expired') setReports((rs) => rs.filter((r) => !msg.ids.includes(r.id)));
      if (msg.type === 'conditions:changed') reload();
    },
  });
  /** O mapa da navegação: só a rota seguida, e a pessoa onde o GPS diz. */
  const navRoute = useMemo(() => nav.trip && { routes: [nav.trip.route], hazards: nav.trip.hazards }, [nav.trip]);
  const navMe = useMemo(() => nav.now && { coords: nav.now.pos, accuracy: Math.round(nav.now.accuracy) }, [nav.now]);
  // na rota entram também os pontos da cidade de saída e os relatos do caminho
  const mapHazards = useMemo(() => [...new Map([...(route?.hazards || []), ...(cond?.hazards || [])].map((h) => [h.id, h])).values()], [cond, route]);

  useEffect(() => { document.documentElement.dataset.theme = theme; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'claro' ? '#FFFFFF' : '#0B1D2A'); }, [theme]);

  // ---------- cidade ----------
  const chooseCity = useCallback((r) => { setRegion(r); localStorage.setItem(CITY_KEY, r.id); }, []);
  const loadMeta = useCallback(() => fetchStart().then((s) => { setMeta(s.meta); setRegion(s.region); }, (e) => setMetaErr(e.message)), []);
  useEffect(() => { loadMeta(); }, [loadMeta]);
  const pickCity = async (id) => {
    setOpen(null);
    try {
      const { region: r } = await api(`/api/region?region=${id}`);
      chooseCity(r); lookAt({ coords: r.center, zoom: r.zoom - 1.5 });
    } catch (e) { say(e.message); }
  };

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
        lookAt({ coords: place.coords, zoom: 11.3 });
      } catch { /* sem posição: fica a última cidade usada */ }
    })();
  }, [meta]); // eslint-disable-line react-hooks/exhaustive-deps

  // o destino manda na chuva mostrada: de Santos a Campinas, mostra a chuva de Campinas
  useEffect(() => {
    if (mode !== 'route' || !to) return;
    let alive = true;
    regionAt(to.coords).then((r) => alive && setDestRegion(r)).catch(() => {});
    return () => { alive = false; };
  }, [mode, to]);

  // ---------- lugares e rota ----------
  /** Troca o rótulo genérico pelo nome do lugar, se ele chegar e o ponto ainda for o mesmo. */
  const rename = (setter, place, keepTitle) => {
    nameAt(place.coords, regionId).then((n) => {
      if (!n) return;
      setter((cur) => (cur && cur.coords === place.coords ? { ...cur, title: keepTitle ? cur.title : n.title, subtitle: keepTitle ? [n.title, n.subtitle].filter(Boolean).join(' · ') : n.subtitle } : cur));
    });
  };
  const startRoute = async (dest) => {
    setTo(dest); setPeriod('agora'); goRoute();
    if (from) return;
    try { const { place } = await myPlace(); setFrom((cur) => cur || place); rename(setFrom, place, true); } catch { /* sem posição boa: o painel pede para marcar o ponto */ }
  };
  const closeRoute = () => { goHome(); setTo(null); setFrom(null); setDestRegion(null); trip.clear(); };

  /** Guarda "estou aqui" e usa na hora, inclusive como partida de uma rota que espera a origem. */
  const pinHere = async (place) => {
    const { title, coords } = place;
    try { chooseCity(await regionAt(coords)); } catch (e) { say(e.message); return; }
    pin(place);
    if (to) { setFrom({ title: MINE, coords, pinned: true, subtitle: title }); goRoute(); }
    else { goHome(); lookAt({ coords, zoom: 15 }); }
    say('Pronto. O app vai usar este ponto como sua localização neste aparelho.');
  };
  /** Casa, trabalho ou lugar novo. */
  const savePlace = (kind, place) => {
    ({ home: setHome, work: setWork, new: addSaved })[kind](place);
    say({ home: 'Casa salva neste aparelho.', work: 'Trabalho salvo neste aparelho.', new: `${place.title} salvo neste aparelho.` }[kind]);
    goHome();
  };

  /** Resultado da busca escolhido: o que fazer depende de para que ela foi aberta (`target`). */
  const choose = (place) => {
    const mine = place.title === MINE, end = target === 'from' || target === 'to';
    setCheck(null);
    if (target === 'from') setLoc(null);
    if (prefs.recents && end && !mine) addRecent(place);
    if (target === 'here') pinHere(place);
    else if (!end) savePlace(target, place);
    else {
      if (target === 'from') { setFrom(place); goRoute(); } else startRoute(place);
      if (mine) rename(target === 'from' ? setFrom : setTo, place, true);
    }
  };

  /** Resultado da busca: mostra onde fica e espera a confirmação. */
  const preview = (place) => { setCheck(place); lookAt({ coords: place.coords, zoom: 16.5 }); };

  /** Ponto tocado no mapa. */
  const onPick = useCallback(async (coords) => {
    setPick(null);
    if (pick === 'report') { setReportPoint(coords); setOpen('report'); return; }
    try { await regionAt(coords); } catch (e) { say(e.message); return; }
    const place = { title: 'Ponto no mapa', subtitle: 'Buscando o nome do lugar…', coords };
    if (check) { setCheck({ ...check, note: null, subtitle: 'Ponto ajustado no mapa', coords }); rename(setCheck, { coords }, true); return; }
    if (pick === 'from') { setFrom(place); goRoute(); rename(setFrom, place); return; }
    if (pick === 'to') { startRoute(place); rename(setTo, place); return; }
    const n = await nameAt(coords, regionId);
    const named = { ...place, title: n?.title || 'Ponto no mapa', subtitle: n?.subtitle || '' };
    if (pick === 'here') pinHere(named); else savePlace(pick, named);
  }, [pick, regionId, check]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pick) return;
    const k = (e) => e.key === 'Escape' && setPick(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [pick]);

  const locateMe = async () => {
    if (mode === 'search') setMode(to ? 'route' : 'home');
    if (snap === 'full') setSnap('half');
    try {
      const { place, city } = await myPlace();
      if (to && !from) { setFrom(place); rename(setFrom, place, true); } // a rota esperava só a origem
      else lookAt({ coords: place.coords, zoom: 15.5 });
      say(place.pinned ? 'Este é o ponto que você marcou.' : `Você está aqui, com margem de ${place.accuracy} m.`);
      chooseCity(city);
    } catch (e) {
      if (e.shown) setSnap('half'); else say(e.message);
    }
  };

  useBack(mode !== 'home' || !!open || !!pick || !!check || !!nav.trip, () => {
    if (open) setOpen(null);
    else if (check) setCheck(null);
    else if (pick) setPick(null);
    else if (nav.trip) nav.stop();
    else if (mode === 'search') { setMode(to ? 'route' : 'home'); setSnap(to ? 'half' : 'peek'); }
    else closeRoute();
  });

  // ---------- relatos ----------
  const sendReport = async ({ rain, water }) => {
    const r = await api(`/api/reports?region=${regionId}`, { method: 'POST', body: { lat: reportPoint[1], lon: reportPoint[0], rain, water }, headers: { 'x-device-id': deviceId() } });
    setReports((rs) => (rs.some((x) => x.id === r.report.id) ? rs : [...rs, r.report]));
    setOpen(null);
    say('Relato enviado. Já aparece para todos e some em 3 horas.');
  };
  const reportHere = async () => {
    setPick(null);
    try { const { place } = await myPlace(); setReportPoint(place.coords); setOpen('report'); } catch { say('Não sabemos sua posição exata. Marque no mapa.'); }
  };
  const vote = async (id, still) => {
    say('Enviando sua resposta…');
    try {
      const v = await api('/api/reports/vote', { method: 'POST', body: { id, still }, headers: { 'x-device-id': deviceId() } });
      setReports((rs) => [...rs.filter((r) => r.id !== id), ...(v.removed ? [] : [v.report])]);
      say(v.removed ? 'Obrigado. O relato saiu do mapa.' : still ? 'Obrigado. O relato foi confirmado.' : 'Obrigado. Com mais uma pessoa dizendo o mesmo, o relato sai do mapa.');
      reload();
    } catch (e) { say(e.message); }
  };

  // ---------- tela ----------
  if (metaErr) {
    return (
      <main className="fatal" role="alert">
        <Icon name="rain" size={56} />
        <h1>Não deu para abrir o app</h1>
        <p>{metaErr}</p>
        {import.meta.env.DEV && <p className="fine">Na pasta do projeto, rode <code>npm run dev</code>.</p>}
        <button type="button" className="btn btn--primary" onClick={() => { setMetaErr(''); loadMeta(); }}>Tentar de novo</button>
      </main>
    );
  }
  if (!meta || !region) return <Loading />;

  const atCoords = at ? at.split(',').map(Number) : null;
  const summary = cityNow({ city: shown, cond, stations: measurements.stations, at: atCoords, now });
  const chips = { periods: meta.periods, value: period, onChange: setPeriod, nowHour };
  const locNote = loc && <LocateNote loc={loc} onRetry={locateMe} onType={() => openSearch('here')} onMap={() => { setPick('here'); setSnap('peek'); }} />;
  const routeHeader = mode === 'route' && <RouteHeader from={from} to={to} canSwap={!!from && from.title !== MINE} onEdit={openSearch} onSwap={() => { setFrom(to); setTo(from); }} onBack={closeRoute} />;
  const option = mode === 'route' && from && to && !nav.trip && route?.routes[choice];
  const last = open === 'plan' ? alarm.saved() : null;
  const planTrip = open === 'plan' ? (option ? { ...last, from, to, mode: travel, min: Math.round(option.durationS / 60) } : last) : null;
  if (planning && option) { setPlanning(false); setOpen('plan'); }
  const plan = alarm.status;
  const planned = (plan?.wakeAt || plan?.missedAt) && alarm.saved() && (
    <button type="button" className={`planned ${plan.missedAt ? 'is-bad' : ''}`} onClick={() => setOpen('plan')} aria-haspopup="dialog">
      <Icon name="clock" size={28} /><span><strong>{plan.missedAt ? `O despertador das ${clock(plan.missedAt)} não tocou` : `${plan.test ? 'Teste' : 'Acordar'} às ${clock(plan.ringAt)}`}</strong><span>{plan.missedAt ? 'Toque para resolver' : `${plan.ringAt < plan.wakeAt && !plan.test ? `Adiantado ${Math.round((plan.wakeAt - plan.ringAt) / 60_000)} min pela chuva. ` : ''}Viagem para ${plan.place}`}</span></span><Icon name="chevron" size={22} className="is-next" />
    </button>
  );
  /** Mostra um ponto no mapa; `gauges` liga a camada dos pluviômetros. */
  const show = (view, gauges) => {
    if (gauges) setPrefs({ layers: { ...layers, gauges: true } });
    lookAt(view);
    if (!desktop) setSnap('peek');
  };
  const padding = () => {
    if (desktop) return { top: 90, bottom: 120, left: 90, right: 120 };
    const h = window.innerHeight;
    if (check) return { top: 20, bottom: 300, left: 40, right: 40 };
    return { top: mode === 'route' ? 190 : 70, bottom: { peek: Math.min(300, h * 0.42), half: h * (mode === 'route' ? 0.6 : 0.56), full: h * 0.9 }[snap] + 16, left: 40, right: 70 };
  };

  return (
    <div className={`app app--${mode} snap--${snap} ${nav.trip ? 'app--nav' : ''} ${option ? 'app--go' : ''} ${check ? 'app--check' : ''}`}>
      <h1 className="sr-only">Chuva em {shown.name}</h1>
      <MapView region={shown} zones={zoneMap?.period === period ? zoneMap : null} onVote={vote} onGo={(p) => { if (prefs.recents) addRecent(p); startRoute(p); }} searching={trip.state === 'loading' && !nav.trip} nav={nav.trip ? { now: nav.now, follow: nav.follow, onLoose: nav.loose } : null} theme={theme} layers={layers} hazards={mapHazards} rainGrid={cond?.rainGrid} gauges={measurements.stations} reports={reports}
        route={check ? null : navRoute || route} choice={navRoute ? 0 : choice} onChoice={setChoice} from={navRoute || check ? null : from} to={check || to} me={navMe || me} pickMode={check ? 'check' : pick} onPick={onPick} focus={focus} onError={setMapErr} padding={padding} />

      {nav.trip && <NavPanel nav={nav} />}
      {check && <ConfirmPlace place={check} target={target} onYes={() => choose(check)} onBack={() => setCheck(null)} />}
      {!desktop && !nav.trip && routeHeader && <div className="float-top">{routeHeader}</div>}
      {!nav.trip && (desktop || mode !== 'route') && (
        <TopBar live={measurements.live} status={mode !== 'route'} title={!desktop && summary.answer?.title} parts={[desktop && summary.temp, conditions.state === 'loading' ? 'Carregando…' : summary.headline]} onMenu={() => setOpen('menu')} />
      )}
      <RainWarning list={measurements.warns} onClose={measurements.dismiss} onShow={(w) => { show({ coords: w.coords, zoom: 13.5 }, true); measurements.dismiss(); }} />
      {!nav.trip && <div className="fab-stack">
        <button type="button" className={`fab ${loc?.phase === 'searching' || loc?.phase === 'ask' ? 'is-busy' : ''}`} onClick={locateMe} aria-label="Mostrar minha localização"><Icon name="locate" /></button>
      </div>}
      {desktop && !nav.trip && <Legend zones={zoneMap} hazards={mapHazards} layers={layers} />}
      <div className="actions">
        <button type="button" className={`report-fab ${pick === 'report' ? 'is-on' : ''}`} onClick={() => setPick(pick === 'report' ? null : 'report')} aria-pressed={pick === 'report'}>
          <Icon name="report" size={30} /><span>{pick === 'report' ? 'Cancelar' : 'Relatar'}</span>
        </button>
      </div>
      {pick && <PickHint pick={pick} onHere={reportHere} onCancel={() => setPick(null)} />}
      {mapErr && <p className="map-error" role="alert">O mapa base não carregou ({mapErr}). Os dados continuam no painel.</p>}

      {!nav.trip && <Sheet snap={snap} onSnap={setSnap} header={mode} label={mode === 'route' ? 'Rota' : mode === 'search' ? 'Busca' : `Chuva em ${shown.name}`}>
        {mode === 'search' && ['from', 'to'].includes(target) && loc && !loc.quiet && loc.phase !== 'off' && locNote}
        {mode === 'search' && (
          <SearchPanel target={target} region={regionId} at={at} places={places} recents={['to', 'from'].includes(target) ? places.recent : []} onChoose={choose} onFound={preview}
            onBack={() => setMode(to ? 'route' : 'home')}
            onPickOnMap={() => { setPick(target); setSnap('peek'); }}
            onLocate={target === 'from' ? async () => { try { choose((await myPlace()).place); } catch (e) { if (!e.shown) say(e.message); } } : null} />
        )}
        {mode === 'home' && (
          <HomePanel city={shown} conditions={conditions} measurements={measurements} summary={summary} places={places} chips={chips} at={atCoords} now={now} locNote={locNote} planned={planned} onPlan={() => { openSearch('to'); setPlanning(true); }}
            onCity={() => setOpen('city')} onSearch={() => openSearch('to')} onGo={(key) => (places[key] ? startRoute(places[key]) : openSearch(key))} onStart={startRoute} onShow={show} />
        )}
        {mode === 'route' && (
          <RoutePanel city={shown} zone={nearestZone(shown.zones, to?.coords || from?.coords)} conditions={conditions} trip={trip} from={from} travel={travel} chips={chips} header={desktop && routeHeader} locNote={loc?.phase !== 'off' && locNote}
            onTravel={setTravel} onFrom={() => openSearch('from')} onCompare={() => setPrefs({ compare: true })}
            onSave={to && to.title !== MINE && !places.saved.some((p) => p.title === to.title) ? () => { addSaved(to); say(`${to.title} salvo neste aparelho.`); } : null} />
        )}
      </Sheet>}
      {option && <GoBar route={option} onGo={() => nav.start({ route: option, hazards: route.hazards, to, mode: travel })} onSchedule={() => setOpen('plan')} />}

      <ReportDialog open={open === 'report'} point={reportPoint} onClose={() => setOpen(null)} onSubmit={sendReport} onRepick={() => { setOpen(null); setPick('report'); }} />
      <SettingsDrawer open={open === 'menu'} onClose={() => setOpen((o) => (o === 'menu' ? null : o))} theme={themeChoice} onTheme={setTheme} prefs={prefs} onPrefs={setPrefs} onClearRecent={clearRecent} places={places}
        onRemove={(k) => (k === 'home' ? setHome(null) : k === 'work' ? setWork(null) : removeSaved(k))} onAdd={() => { setOpen(null); openSearch('new'); }} sources={cond?.sources} live={measurements.live} log={alarm.status?.log} here={here} onMoveHere={() => { setOpen(null); openSearch('here'); }} onForgetHere={() => { forget(); say('Ponto apagado.'); }} />
      <CityDialog open={open === 'city'} cities={meta.cities} current={region.id} onPick={pickCity} onLocate={() => { setOpen(null); locateMe(); }} onClose={() => setOpen(null)} />
      {planTrip && <PlanDialog alarm={alarm} trip={planTrip} onClose={() => setOpen(null)} />}
      <UpdateDialog />
      {alarm.ringing && <AlarmRinging ring={alarm.ringing} onStop={alarm.stop} />}
      <div className="toast" role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
