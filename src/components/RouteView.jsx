import Icon from './Icon.jsx';
import { minutes, km } from '../lib/format.js';

export function RouteHeader({ from, to, onEdit, onSwap, onBack }) {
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
      <button type="button" className="icon-btn" onClick={onSwap} aria-label="Inverter origem e destino" disabled={!from}><Icon name="swap" /></button>
    </div>
  );
}

function RouteCard({ kind, r, selected, onSelect, extraS, avoided, hazardsById, best, solo }) {
  const names = (r.hazards || []).map((id) => hazardsById[id]).filter(Boolean);
  const flooded = names.filter((h) => h.status === 'alagado').length;
  const title = solo ? (names.length ? 'Única rota' : 'Rápida e segura') : kind === 'alt' ? 'Mais segura' : 'Mais rápida';
  const tag = kind === 'alt'
    ? `Desvia ${avoided} ${avoided === 1 ? 'ponto' : 'pontos'}${extraS > 0 ? `, +${minutes(extraS)}` : ''}`
    : names.length ? `${flooded ? 'Passa por rua alagada' : `Passa por ${names.length} ${names.length === 1 ? 'ponto que pode alagar' : 'pontos que podem alagar'}`}` : 'Sem pontos de alagamento';
  const tone = kind === 'alt' || !names.length ? 'is-ok' : flooded ? 'is-flood' : 'is-risk';
  return (
    <button type="button" role="radio" aria-checked={selected} className={`rcard ${selected ? 'is-on' : ''} ${tone}`} onClick={onSelect}>
      <span className="rcard__kicker"><Icon name={kind === 'alt' ? 'sos' : 'car'} size={18} />{title}</span>
      {best && !solo && <span className="badge badge--best">Melhor</span>}
      <strong className="rcard__time">{minutes(r.durationS)}</strong>
      <span className="rcard__dist">{km(r.distanceM)}</span>
      <span className={`rcard__tag ${tone}`}>
        <Icon name={tone === 'is-ok' ? 'check' : flooded ? 'flood' : 'risk'} size={18} />
        <span>{tag}</span>
      </span>
      {names.length > 0 && <span className="rcard__via">{names.map((h) => h.name).join(', ')}</span>}
    </button>
  );
}

export function RouteCards({ route, choice, onChoice, hazards }) {
  const byId = Object.fromEntries(hazards.map((h) => [h.id, h]));
  const msg = {
    livre: null,
    desvio: null,
    'desvio-longo': route.note,
    'sem-desvio': `${route.note} Se puder, saia em outro período.`,
    'ponta-em-risco': route.note,
  }[route.outcome];
  const avoided = route.alternative ? (route.primary.hazards || []).filter((id) => !(route.alternative.hazards || []).includes(id)).length : 0;
  const bestIsAlt = route.outcome === 'desvio';
  const two = !!route.alternative;
  return (
    <div className="rcards">
      {route.why && <p className="why"><strong>{two ? 'Por que a mais segura' : 'Por que esta rota'}</strong>{route.why}</p>}
      {msg && <p className={`rmsg rmsg--${route.outcome}`} role="status">{msg}</p>}
      <div role="radiogroup" aria-label="Escolha a rota destacada no mapa" className={`rcards__list ${two ? 'is-two' : ''}`}>
        <RouteCard kind="primary" r={route.primary} hazardsById={byId} best={!bestIsAlt} solo={!two} selected={choice === 'primary'} onSelect={() => onChoice('primary')} />
        {two && <RouteCard kind="alt" r={route.alternative} hazardsById={byId} best={bestIsAlt} avoided={avoided} extraS={route.alternative.extraS} selected={choice === 'alternative'} onSelect={() => onChoice('alternative')} />}
      </div>
      <p className="fine">Tempo do OpenStreetMap, sem trânsito. "Pode alagar" é estimativa pela previsão.</p>
    </div>
  );
}

export function TravelMode({ mode, onMode }) {
  return (
    <div className="modes" role="radiogroup" aria-label="Meio de transporte">
      {[['auto', 'car', 'Carro'], ['pedestrian', 'walk', 'A pé']].map(([v, ic, l]) => (
        <button key={v} type="button" role="radio" aria-checked={mode === v} className="mode" onClick={() => onMode(v)}>
          <Icon name={ic} size={24} /><span>{l}</span>
        </button>
      ))}
    </div>
  );
}
