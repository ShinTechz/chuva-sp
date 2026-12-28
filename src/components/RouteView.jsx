import { bareName } from '../map/hazardStreets.js';
import Icon from './Icon.jsx';
import { minutes, km } from '../lib/format.js';

/** `canSwap`: "minha localização" só serve de partida, então com ela não há o que inverter. */
export function RouteHeader({ from, to, canSwap, onEdit, onSwap, onBack }) {
  return (
    <div className="route-head">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Fechar rota"><Icon name="back" /></button>
      <div className="route-head__fields">
        <button type="button" className={`route-head__field ${from ? '' : 'is-empty'}`} onClick={() => onEdit('from')}>
          <Icon name="dot" size={20} /><span>{from ? from.title : 'De onde você sai?'}</span>
        </button>
        <button type="button" className="route-head__field" onClick={() => onEdit('to')}>
          <Icon name="pin" size={20} /><span>{to?.title}</span>
        </button>
      </div>
      <button type="button" className="icon-btn" onClick={onSwap} aria-label="Inverter origem e destino" disabled={!canSwap}><Icon name="swap" /></button>
    </div>
  );
}

const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0]);

/** Alagamento e chuva de uma rota. Onde não há registro na cidade, diz que faltam dados em vez de "sem alagamento". */
export function RouteFacts({ r, hazards }) {
  const named = (ids) => ids.map((id) => hazards.find((h) => h.id === id)).filter(Boolean);
  const active = named(r.hazards), quiet = named(r.known).filter((h) => h.status === 'normal');
  const flooded = active.some((h) => h.status === 'alagado');
  const names = (l) => [...new Map(l.map((h) => [bareName(h.name), h.name])).values()]; // "Av." e "Avenida" são a mesma rua
  const short = (l) => { const n = names(l); return n.length > 3 ? `${n.slice(0, 3).join(', ')} e mais ${n.length - 3}` : and(n); };
  const rows = [
    active.length > 0 && [flooded ? 'is-flood' : 'is-risk', flooded ? 'flood' : 'risk', `${flooded ? 'Passa por rua alagada' : active.length === 1 ? '1 lugar que já alagou, com chuva forte' : `${active.length} lugares que já alagaram, com chuva forte`}: ${short(active)}`],
    quiet.length > 0 && ['', 'pin', `${quiet.length === 1 ? '1 lugar com registro' : `${quiet.length} lugares com registro`} de alagamento, sem chuva forte para esta saída: ${short(quiet)}`],
    !active.length && !quiet.length && !r.gaps.length && ['is-ok', 'check', 'Nenhum lugar com registro de alagamento no caminho'],
    r.gaps.length > 0 && ['', 'info', `Sem dados de alagamento em ${and(r.gaps.map((g) => `${g.city} (${km(g.distanceM)})`))}`],
    r.rain ? r.rain.heavyMin ? ['is-risk', 'rain', `Até ${minutes(r.rain.heavyMin * 60)} sob chuva forte`] : r.rain.rainMin ? ['', 'rain', `Até ${minutes(r.rain.rainMin * 60)} sob chuva, medida ou prevista`] : ['is-ok', 'check', 'Sem chuva prevista no caminho'] : ['', 'info', 'Previsão de chuva indisponível'],
  ].filter(Boolean);
  return <span className="rfacts">{rows.map(([tone, icon, text]) => <span key={text} className={`rfacts__row ${tone}`}><Icon name={icon} size={18} /><span>{text}</span></span>)}</span>;
}

/** Linhas e horários do trajeto de transporte público. */
function Legs({ r }) {
  return (
    <span className="legs">
      <strong>Sai às {r.leaveAt}, chega às {r.arriveAt}</strong>
      {r.legs.map((l, i) => <span key={i} className="rfacts__row"><Icon name={l.walk ? 'walk' : l.rail ? 'train' : 'bus'} size={18} /><span>{l.walk ? `${l.min} min a pé até ${l.to}` : <><b>{l.name}</b> às {l.start}, em {l.from}{l.headsign && `, sentido ${l.headsign}`}. Desça em {l.to}, {l.end}.</>}</span></span>)}
    </span>
  );
}

/** Até 3 rotas lado a lado para comparar; a escolhida fica em destaque aqui e no mapa. */
export function RouteCards({ route, choice, onChoice, hazards, onCompare }) {
  const { routes } = route;
  const msg = ['desvio-longo', 'ponta-em-risco'].includes(route.outcome) ? route.note : route.outcome === 'sem-desvio' ? `${route.note} Se puder, saia em outro período.` : null;
  const fast = Math.min(...routes.map((r) => r.durationS));
  const late = (r) => Math.round(r.durationS / 60) - Math.round(fast / 60); // bate com os tempos escritos no cartão
  const go = (n, el) => { const i = (n + routes.length) % routes.length; onChoice(i); el?.closest('[role=radiogroup]')?.querySelectorAll('[role=radio]')[i]?.focus(); };
  const onKey = (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(choice + d, e.target); } };
  return (
    <div className="rcards">
      {route.reason && <p className="rmsg rmsg--why"><Icon name="info" size={20} /><span>{route.reason}</span></p>}
      {msg && <p className={`rmsg rmsg--${route.outcome}`} role="status">{msg}</p>}
      {routes.length > 1 && (
        <div className="rstep">
          <button type="button" className="icon-btn" onClick={() => go(choice - 1)} aria-label="Rota anterior"><Icon name="chevron" size={22} className="is-prev" /></button>
          <span aria-live="polite">Rota {choice + 1} de {routes.length}</span>
          <button type="button" className="icon-btn" onClick={() => go(choice + 1)} aria-label="Próxima rota"><Icon name="chevron" size={22} className="is-next" /></button>
        </div>
      )}
      <div role="radiogroup" aria-label="Escolha a rota" className="rcards__list" onKeyDown={onKey}>
        {routes.map((r, i) => (
          <button key={i} type="button" role="radio" aria-checked={choice === i} tabIndex={choice === i ? 0 : -1} className={`rcard ${choice === i ? 'is-on' : ''}`} onClick={() => onChoice(i)}>
            <span className="rcard__top"><span className="rcard__kicker">{routes.length > 1 || route.hidden ? r.label : 'Rota encontrada'}</span>{!r.legs && <span className="rcard__dist">{km(r.distanceM)}</span>}</span>
            <span className="rcard__top"><strong className="rcard__time">{minutes(r.durationS)}</strong>{late(r) > 0 && <span className="rcard__dist">+{minutes(late(r) * 60)}</span>}</span>
            {r.legs ? <Legs r={r} /> : r.via && <span className="rcard__via">Por {r.via}</span>}
            <RouteFacts r={r} hazards={hazards} />
          </button>
        ))}
      </div>
      {route.hidden > 0 && <button type="button" className="btn btn--soft btn--block" onClick={onCompare}>Comparar com {route.hidden === 1 ? 'outra rota' : `outras ${route.hidden} rotas`}</button>}
      {routes[0].legs ? <p className="fine">O tempo conta a espera. Horários programados da ARTESP e da SPTrans, reunidos pelo <a href="https://transitous.org/sources/" target="_blank" rel="noreferrer">Transitous</a>: não mostram atraso nem o ônibus ao vivo. Nem todo lugar que alaga está registrado.</p> : <p className="fine">Tempo calculado pelo Valhalla com o OpenStreetMap, sem trânsito ao vivo. Chuva no caminho é previsão. Nem todo lugar que alaga está registrado.</p>}
    </div>
  );
}

export function TravelMode({ mode, onMode }) {
  return (
    <div className="modes" role="radiogroup" aria-label="Meio de transporte">
      {[['auto', 'car', 'Carro'], ['transit', 'bus', 'Ônibus e metrô'], ['pedestrian', 'walk', 'A pé']].map(([v, ic, l]) => (
        <button key={v} type="button" role="radio" aria-checked={mode === v} className="mode" onClick={() => onMode(v)}>
          <Icon name={ic} size={24} /><span>{l}</span>
        </button>
      ))}
    </div>
  );
}
