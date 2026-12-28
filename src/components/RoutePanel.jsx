import Icon from './Icon.jsx';
import PeriodChips from './PeriodChips.jsx';
import RainStrip from './RainStrip.jsx';
import RouteSearching from './RouteSearching.jsx';
import { minutes } from '../lib/format.js';
import { RouteCards, TravelMode } from './RouteView.jsx';
import { BestTime, RouteWhy } from './RouteWhy.jsx';

/** Painel da rota: como e quando ir, as opções e a chuva no destino. `trip` vem de useRoute; sem `onSave` o destino já está salvo. */
export default function RoutePanel({ city, zone, conditions, trip, from, travel, chips, header, locNote, onStart, onTravel, onFrom, onCompare, onSave }) {
  const { route, state, error, choice, setChoice, retry } = trip;
  return (
    <>
      {header}
      {from && route && <button type="button" className="btn btn--primary btn--block" onClick={onStart}><Icon name="locate" size={22} />Iniciar percurso ({minutes(route.routes[choice].durationS)})</button>}
      <TravelMode mode={travel} onMode={onTravel} />
      <PeriodChips {...chips} title="Quando você vai sair?" leaving />
      {!from && locNote ? locNote : !from ? (
        <div className="empty"><Icon name="dot" size={36} /><p>Escolha de onde você sai para comparar as rotas.</p><button type="button" className="btn btn--primary" onClick={onFrom}>Escolher origem</button></div>
      ) : state === 'loading' ? (
        <RouteSearching mode={travel} />
      ) : state === 'error' ? (
        <div className="note note--error" role="alert"><p>{error}</p><div className="note__row">{travel !== 'auto' && <button type="button" className="btn btn--primary" onClick={() => onTravel('auto')}><Icon name="car" size={20} />Ver de carro</button>}<button type="button" className="btn btn--soft" onClick={retry}>Tentar de novo</button></div></div>
      ) : route && (
        <>
          <RouteCards route={route} choice={choice} onChoice={setChoice} hazards={route.hazards} onCompare={onCompare} />
          {choice === 0 && <><RouteWhy route={route} /><BestTime departures={route.departures} walking={travel === 'pedestrian'} /></>}
        </>
      )}
      <section className="card card--hero" aria-label="Chuva no destino">
        <RainStrip compact window={conditions.cond?.windows?.[zone?.id]} zoneName={`No destino: ${city.name}, ${zone?.name}`} day={chips.value === 'agora' ? null : chips.periods[chips.value].tomorrow ? 'amanhã' : 'hoje'} tide={conditions.cond?.tide?.hours} loading={conditions.state === 'loading'} error={conditions.error} />
      </section>
      {onSave && (
        <button type="button" className="btn btn--soft btn--block" onClick={onSave}><Icon name="star" size={20} />Salvar destino</button>
      )}
    </>
  );
}
