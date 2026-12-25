import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapView from './map/MapView.jsx';
import Sheet from './components/Sheet.jsx';
import Icon from './components/Icon.jsx';
import AnswerCard from './components/AnswerCard.jsx';
import RainStrip from './components/RainStrip.jsx';
import PeriodChips from './components/PeriodChips.jsx';
import SearchPanel from './components/SearchPanel.jsx';
import { RouteHeader, RouteCards, TravelMode } from './components/RouteView.jsx';
import HazardList from './components/HazardList.jsx';
import GaugeCards from './components/GaugeCards.jsx';
import Collapse from './components/Collapse.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import ReportDialog from './components/ReportDialog.jsx';
import SosDialog from './components/SosDialog.jsx';
import { LayersPanel, Legend } from './components/MapOverlays.jsx';
import { api, deviceId } from './lib/api.js';
import { useLive } from './lib/useLive.js';
import { nearestZone } from './lib/geo.js';
import { placeAt } from './lib/geocode.js';
import { relTime } from './lib/format.js';

const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
import { usePlaces, useTheme } from './lib/places.js';

const useDesktop = () => {
  const q = '(min-width: 900px)';
  const [d, setD] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setD(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return d;
};

export default function App() {
  const [theme, , setTheme] = useTheme();
  const desktop = useDesktop();
  const { places, setHome, setWork, addSaved, removeSaved } = usePlaces();
  const [meta, setMeta] = useState(null);
  const [metaErr, setMetaErr] = useState('');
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
  const [route, setRoute] = useState(null);
  const [routeState, setRouteState] = useState('idle');
  const [routeErr, setRouteErr] = useState('');
  const [routeTry, setRouteTry] = useState(0);
  const [choice, setChoice] = useState('primary');
  const [layers, setLayers] = useState({ heat: true, rain: true, hazards: true, gauges: true, reports: true });
  const [layersOpen, setLayersOpen] = useState(false);
  const [pick, setPick] = useState(null); // 'from' | 'to' | 'report' | 'home' | 'work' | 'new'
  const [reportPoint, setReportPoint] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [focus, setFocus] = useState(null);
  const [mapErr, setMapErr] = useState('');

  const regionId = meta?.default;
  const region = meta?.regions.find((r) => r.id === regionId);
  const say = useCallback((m) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? '' : t)), 5000); }, []);

  useEffect(() => { document.documentElement.dataset.theme = theme; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'claro' ? '#FFFFFF' : '#0B1D2A'); }, [theme]);

  const loadMeta = useCallback(() => { setMetaErr(''); api('/api/regions').then(setMeta).catch((e) => setMetaErr(e.message)); }, []);
  useEffect(loadMeta, [loadMeta]);

  const loadCond = useCallback(async () => {
    if (!regionId) return;
    setCondState((s) => (s === 'ok' ? 'refreshing' : 'loading'));
    try {
      const c = await api(`/api/conditions?region=${regionId}&period=${period}`);
      setCond(c); setReports(c.reports); setCondState('ok'); setCondErr('');
    } catch (e) { setCondErr(e.message); setCondState('error'); }
  }, [regionId, period]);
  useEffect(() => { loadCond(); }, [loadCond]);
  useEffect(() => { const t = setInterval(loadCond, 5 * 60_000); return () => clearInterval(t); }, [loadCond]);

  const soon = useRef(null);
  const live = useLive(regionId || 'santos', (msg) => {
    if (msg.type === 'hello') setReports(msg.reports);
    if (msg.type === 'report:new') {
      setReports((rs) => (rs.some((r) => r.id === msg.report.id) ? rs : [...rs, msg.report]));
      clearTimeout(soon.current); soon.current = setTimeout(loadCond, 800);
    }
    if (msg.type === 'report:update') setReports((rs) => rs.map((r) => (r.id === msg.report.id ? msg.report : r)));
    if (msg.type === 'report:expired') setReports((rs) => rs.filter((r) => !msg.ids.includes(r.id)));
    if (msg.type === 'conditions:changed') loadCond();
  });

  const getLocation = useCallback(() => new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('sem gps')); return; }
    navigator.geolocation.getCurrentPosition((p) => {
      const c = [+p.coords.longitude.toFixed(6), +p.coords.latitude.toFixed(6)];
      setMe(c); resolve(c);
    }, reject, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 });
  }), []);
  const inRegion = (c) => { const [a, b, cc, d] = region.bbox; return c[0] >= a && c[0] <= cc && c[1] >= b && c[1] <= d; };
  const myPlace = async () => {
    const c = await getLocation();
    if (!inRegion(c)) throw new Error(`Sua localização está fora de ${region.name}.`);
    return { title: 'Minha localização', coords: c };
  };
  // nome do lugar num ponto (mapa ou GPS); sem resposta, fica o rótulo genérico
  const nameOf = async (coords) => {
    try { return await placeAt(region, coords); } catch { return null; }
  };
  const rename = (setter, place, keepTitle) => {
    nameOf(place.coords).then((n) => {
      if (!n) return;
      setter((cur) => (cur && cur.coords === place.coords ? { ...cur, title: keepTitle ? cur.title : n.title, subtitle: keepTitle ? [n.title, n.subtitle].filter(Boolean).join(' · ') : n.subtitle } : cur));
    });
  };

  // rota
  const hazardKey = (cond?.hazards || []).map((h) => h.id + h.status).join('|');
  useEffect(() => {
    if (mode !== 'route' || !from || !to || !regionId) { setRoute(null); setRouteState('idle'); return; }
    const ctrl = new AbortController();
    setRouteState('loading');
    api(`/api/route?region=${regionId}&from=${from.coords.join(',')}&to=${to.coords.join(',')}&mode=${travel}&period=${period}`, { signal: ctrl.signal, timeoutMs: 35_000 })
      .then((r) => { setRoute(r); setChoice(r.outcome === 'desvio' ? 'alternative' : 'primary'); setRouteState('ok'); })
      .catch((e) => { if (e.name !== 'AbortError') { setRouteErr(e.message); setRouteState('error'); } });
    return () => ctrl.abort();
  }, [mode, from, to, travel, period, regionId, hazardKey, routeTry]);

  const startRoute = async (dest) => {
    setTo(dest); setMode('route'); setSnap('half');
    if (!from) {
      try { const me = await myPlace(); setFrom(me); rename(setFrom, me, true); } catch { /* sem GPS: a pessoa escolhe a origem */ }
    }
  };

  const choose = (place) => {
    const t = target;
    if (place.note) say(place.note);
    if (place.title === 'Minha localização' && (t === 'from' || t === 'to')) {
      if (t === 'from') { setFrom(place); setMode('route'); setSnap('half'); rename(setFrom, place, true); return; }
      startRoute(place); rename(setTo, place, true); return;
    }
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
    if (!inRegion(coords)) { say(`Escolha um ponto dentro de ${region.name}.`); return; }
    if (p === 'from') { setFrom(place); setMode('route'); setSnap('half'); rename(setFrom, place); return; }
    if (p === 'to') { startRoute(place); rename(setTo, place); return; }
    const n = await nameOf(coords);
    const named = { ...place, title: n?.title || 'Ponto no mapa', subtitle: n?.subtitle || '' };
    if (p === 'home') { setHome(named); say('Casa salva neste aparelho.'); }
    else if (p === 'work') { setWork(named); say('Trabalho salvo neste aparelho.'); }
    else if (p === 'new') { addSaved(named); say(`${named.title} salvo neste aparelho.`); }
    setMode('home'); setSnap('peek');
  }, [pick, region, regionId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const voteReport = async (id, still) => {
    try {
      const r = await api(`/api/reports/${id}/vote?region=${regionId}`, { method: 'POST', body: { still }, headers: { 'x-device-id': deviceId() } });
      setReports((rs) => (r.removed ? rs.filter((x) => x.id !== id) : rs.map((x) => (x.id === id ? r.report : x))));
      loadCond();
      say(r.removed ? 'Obrigado. O relato saiu do mapa.' : still ? 'Obrigado. O relato continua no mapa por mais 3 horas.' : 'Obrigado. O relato sai quando mais alguém confirmar que passou.');
    } catch (e) { say(e.message); }
  };

  const locateMe = async () => {
    try { const c = await getLocation(); setFocus({ coords: c, zoom: 15, t: Date.now() }); if (!inRegion(c)) say(`Você está fora de ${region.name}; o app cobre só a cidade por enquanto.`); }
    catch { say('Não foi possível obter sua localização. Verifique a permissão do navegador.'); }
  };

  const closeRoute = () => { setMode('home'); setTo(null); setFrom(null); setRoute(null); setSnap('peek'); };

  const zone = useMemo(() => region && nearestZone(region.zones, to?.coords || from?.coords), [region, to, from]);
  const win = cond?.windows?.[zone?.id];
  const dayOf = (id) => {
    const p = meta?.periods[id];
    if (!p || p.nextHours) return 'hoje';
    const h = cond ? Number(cond.nowLocal.slice(11, 13)) : new Date().getHours();
    return h >= p.end ? 'amanhã' : 'hoje';
  };
  const forecastSrc = cond?.sources?.find((s) => s.kind === 'previsao');
  const online = (cond?.gauges?.stations || []).filter((s) => s.online);
  const wetNow = online.filter((s) => (s.acc.h1 ?? 0) > 0);
  // o topo fala de Santos: só os pluviômetros da cidade (o resto da Baixada fica no card)
  const cityOnline = online.filter((s) => fold(s.city) === fold(region?.name));
  const cityWet = cityOnline.filter((s) => (s.acc.h1 ?? 0) > 0);
  const flooded = (cond?.hazards || []).filter((h) => h.status === 'alagado').length;
  const w = cond?.weather;
  const wx = w && w.temperature != null ? { temp: Math.round(w.temperature), feels: w.feels != null ? Math.round(w.feels) : null } : null;
  const risky = (cond?.hazards || []).filter((h) => h.status === 'risco').length;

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
        {import.meta.env.DEV && <p className="fine">Na pasta do projeto, rode <code>npm run dev</code>.</p>}
        <button type="button" className="btn btn--primary" onClick={loadMeta}>Tentar de novo</button>
      </main>
    );
  }
  if (!meta) return <main className="fatal" aria-busy="true"><Icon name="rain" size={56} /><p>Abrindo o mapa de Santos…</p></main>;

  const headline = condState === 'loading' ? 'Carregando…'
    : flooded ? `${flooded} ${flooded === 1 ? 'rua alagada' : 'ruas alagadas'} (relato)`
      : cityWet.length ? 'Chovendo agora' : cityOnline.length ? 'Sem chuva agora' : 'Chuva: sem medição';
  const liveTxt = live === 'ao-vivo' ? 'Ao vivo' : live === 'conectando' ? 'Conectando' : 'Reconectando';
  const routeHeader = mode === 'route' && <RouteHeader from={from} to={to} onEdit={(t) => openSearch(t)} onSwap={() => { setFrom(to); setTo(from); }} onBack={closeRoute} />;

  return (
    <div className={`app app--${mode} snap--${snap}`}>
      <h1 className="sr-only">Chuva em {region.name}</h1>
      <MapView region={region} theme={theme} period={period} layers={layers} hazards={cond?.hazards} rainGrid={cond?.rainGrid} gauges={cond?.gauges} reports={reports}
        route={route} choice={choice} from={from} to={to} me={me} pickMode={pick} onPick={onPick} focus={focus} onError={setMapErr} onVote={voteReport} padding={padding} />

      {/* topo do mapa */}
      {!desktop && routeHeader && <div className="float-top">{routeHeader}</div>}
      {mode !== 'route' && (
        <div className="topbar">
          <button type="button" className="fab" onClick={() => setMenuOpen(true)} aria-label="Abrir menu e configurações" aria-haspopup="dialog"><Icon name="menu" /></button>
          <div className="status" role="status" aria-label={wx ? `${headline}. ${liveTxt}. ${wx.temp} graus${wx.feels !== null ? `, sensação de ${wx.feels}` : ''}` : undefined}>
            <span className={`status__live status__live--${live}`} aria-hidden="true" />
            <span aria-hidden={wx ? 'true' : undefined}>
              <strong>{headline}</strong>
              <span className="status__sub">{liveTxt}{wx && <><span className="status__sep" />{wx.temp}°{wx.feels !== null && <><span className="status__sep" />sensação {wx.feels}°</>}</>}</span>
            </span>
          </div>
        </div>
      )}
      <div className="fab-stack">
        <button type="button" className="fab" onClick={() => setLayersOpen((o) => !o)} aria-expanded={layersOpen} aria-label="Camadas do mapa"><Icon name="layers" /></button>
        <button type="button" className="fab" onClick={locateMe} aria-label="Mostrar minha localização"><Icon name="locate" /></button>
        <button type="button" className="fab fab--sos" onClick={() => setSosOpen(true)} aria-label="SOS: telefones de emergência"><span>SOS</span></button>
      </div>
      <LayersPanel open={layersOpen} onClose={() => setLayersOpen(false)} layers={layers} onToggle={(id) => setLayers((l) => ({ ...l, [id]: !l[id] }))} />
      {desktop && <Legend />}

      <div className="actions">
        <button type="button" className={`report-fab ${pick === 'report' ? 'is-on' : ''}`} onClick={() => setPick(pick === 'report' ? null : 'report')} aria-pressed={pick === 'report'}>
          <Icon name="report" size={30} /><span>{pick === 'report' ? 'Cancelar' : 'Relatar'}</span>
        </button>
      </div>

      {pick && (
        <div className="pick-hint" role="status">
          <span>{pick === 'report' ? 'Toque onde você está.' : 'Toque no mapa para marcar o ponto.'}</span>
          {pick === 'report' && <button type="button" className="link" onClick={async () => { setPick(null); try { const c = await getLocation(); setReportPoint(c); setReportOpen(true); } catch { say('Não foi possível obter sua localização. Marque no mapa.'); } }}>Usar meu GPS</button>}
          <button type="button" className="link" onClick={() => setPick(null)}>Cancelar</button>
        </div>
      )}
      {mapErr && <p className="map-error" role="alert">O mapa base não carregou ({mapErr}). Os dados continuam no painel.</p>}

      <Sheet snap={snap} onSnap={setSnap} header={mode} label={mode === 'route' ? 'Rota' : mode === 'search' ? 'Busca' : 'Chuva em Santos'}>
        {mode === 'search' && (
          <SearchPanel target={target} region={region} places={places} onChoose={choose}
            onBack={() => setMode(to ? 'route' : 'home')}
            onPickOnMap={() => { setPick(target); setSnap('peek'); }}
            onLocate={['from', 'to'].includes(target) ? async () => { try { choose(await myPlace()); } catch (e) { say(e.message || 'Não foi possível obter sua localização.'); } } : null} />
        )}

        {mode === 'home' && (
          <>
            <button type="button" className="where" onClick={() => openSearch('to')}><Icon name="search" /><span>Para onde?</span></button>
            <section className="card card--hero" aria-label={`Previsão em ${region.name}`}>
              <AnswerCard outlook={cond?.outlook} loading={condState === 'loading' && !cond} error={condErr || forecastSrc?.error} onRetry={loadCond} />
              {forecastSrc?.stale && forecastSrc.fetchedAt && <p className="note note--warn">Previsão de {relTime(forecastSrc.fetchedAt)}: a fonte não respondeu agora.</p>}
            </section>
            <div className="places" role="list" aria-label="Lugares salvos">
              <button type="button" role="listitem" className="place" onClick={() => goPlace('home')}><Icon name="home" size={24} /><span>Casa</span></button>
              <button type="button" role="listitem" className="place" onClick={() => goPlace('work')}><Icon name="work" size={24} /><span>Trabalho</span></button>
              {places.saved.map((p) => (
                <button key={p.id} type="button" role="listitem" className="place" onClick={() => startRoute(p)}><Icon name="star" size={22} /><span>{p.title}</span></button>
              ))}
            </div>

            <section className="when" aria-label="Período mostrado no mapa">
              <h2 className="when__h">Mostrar no mapa</h2>
              <PeriodChips periods={meta.periods} value={period} onChange={setPeriod} dayOf={dayOf} />
            </section>

            <Collapse
              title="Ruas que podem alagar"
              summary={condState === 'loading' ? 'Carregando…' : condState === 'error' && !cond ? 'Indisponível' : flooded || risky ? `${flooded ? `${flooded} alagada${flooded > 1 ? 's' : ''} agora, ` : ''}${risky} pela previsão` : 'Nenhuma pela previsão'}
              icon={<Icon name={flooded ? 'flood' : risky ? 'risk' : 'check'} size={26} />}
              tone={flooded ? 'flood' : risky ? 'risk' : null}>
              {condState === 'error' && !cond ? (
                <div className="note note--error" role="alert"><p>{condErr}</p><button type="button" className="btn btn--soft" onClick={loadCond}>Tentar de novo</button></div>
              ) : condState === 'loading' ? <div className="skel skel--row" aria-busy="true" /> : (
                <HazardList hazards={cond.hazards} onFocus={(h) => { setFocus({ coords: h.coords, t: Date.now() }); if (!desktop) setSnap('peek'); }} />
              )}
            </Collapse>

            <Collapse
              title="Chuva medida"
              summary={!cond?.gauges ? (condState === 'loading' ? 'Carregando…' : 'Indisponível') : `${cityWet.length} de ${cityOnline.length} em Santos, ${wetNow.length} de ${online.length} na Baixada`}
              icon={<Icon name="gauge" size={26} />}>
              <GaugeCards gauges={cond?.gauges} loading={condState === 'loading'} error={cond?.sources?.find((s) => s.kind === 'medido')?.error || condErr} />
            </Collapse>
          </>
        )}

        {mode === 'route' && (
          <>
            {desktop && routeHeader}
            <TravelMode mode={travel} onMode={setTravel} />
            <PeriodChips periods={meta.periods} value={period} onChange={setPeriod} dayOf={dayOf} label="Quando você sai" />
            {!from ? (
              <div className="empty"><Icon name="dot" size={36} /><p>Escolha de onde você sai para comparar as rotas.</p><button type="button" className="btn btn--primary" onClick={() => openSearch('from')}>Escolher origem</button></div>
            ) : routeState === 'loading' ? (
              <div className="seek" role="status"><span className="seek__road" aria-hidden="true"><Icon name={travel === 'pedestrian' ? 'walk' : 'car'} size={30} /></span><p>Procurando o caminho com menos risco…</p></div>
            ) : routeState === 'error' ? (
              <div className="note note--error" role="alert"><p>{routeErr}</p><button type="button" className="btn btn--soft" onClick={() => setRouteTry((n) => n + 1)}>Tentar de novo</button></div>
            ) : route && <RouteCards route={route} choice={choice} onChoice={setChoice} hazards={cond?.hazards || []} />}
            {route?.departure && routeState === 'ok' && (
              <section className={`depart ${route.departure.wait ? 'is-wait' : ''}`} aria-label="Melhor hora para sair">
                <Icon name="clock" size={30} />
                <div><strong>{route.departure.title}</strong><p>{route.departure.text}</p></div>
              </section>
            )}
            <section className="card card--hero" aria-label="Chuva no destino">
              <RainStrip compact window={win} zoneName={zone?.name} day={period === 'agora' ? null : dayOf(period)} tide={cond?.tide?.hours} tideHigh={cond?.tide?.highThreshold ?? null} loading={condState === 'loading'} error={condErr} />
            </section>
            {to && to.title !== 'Minha localização' && !places.saved.some((p) => p.title === to.title) && (
              <button type="button" className="btn btn--soft btn--block" onClick={() => { addSaved(to); say(`${to.title} salvo neste aparelho.`); }}><Icon name="star" size={20} />Salvar destino</button>
            )}
          </>
        )}
      </Sheet>

      <ReportDialog open={reportOpen} point={reportPoint} onClose={() => setReportOpen(false)} onSubmit={sendReport} onRepick={() => { setReportOpen(false); setPick('report'); }} />
      <SettingsDrawer open={menuOpen} onClose={() => setMenuOpen(false)} theme={theme} onTheme={setTheme} places={places}
        onRemove={(k) => (k === 'home' ? setHome(null) : k === 'work' ? setWork(null) : removeSaved(k))} onAdd={() => { setMenuOpen(false); openSearch('new'); }} sources={cond?.sources} live={live} />
      <SosDialog open={sosOpen} onClose={() => setSosOpen(false)} getLocation={getLocation} />
      <div className="toast" role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
