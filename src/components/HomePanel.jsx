import Alerts from './Alerts.jsx';
import Collapse from './Collapse.jsx';
import HazardList from './HazardList.jsx';
import History from './History.jsx';
import Icon from './Icon.jsx';
import LivePanel from './LivePanel.jsx';
import PeriodChips from './PeriodChips.jsx';
import Retry from './Retry.jsx';
import WeatherCard from './WeatherCard.jsx';
import { relTime, updated } from '../lib/format.js';

/** Painel inicial: busca, lugares, tempo na cidade e o que já alagou. `conditions`, `measurements` e `summary` vêm de useConditions, useMeasurements e cityNow. */
export default function HomePanel({ city, conditions, measurements, summary, places, chips, at, now, locNote, planned, onPlan, onCity, onSearch, onGo, onStart, onShow }) {
  const { cond, state, error, reload } = conditions;
  const { stations, rivers, live } = measurements;
  const { answer, measured, flooded, risky, online, near, inCity } = summary;
  const alertSrc = cond?.sources?.find((s) => s.kind === 'aviso');
  const forecastSrc = cond?.sources?.find((s) => s.kind === 'previsao');
  return (
    <>
      <button type="button" className="city" onClick={() => onCity()} aria-haspopup="dialog"><Icon name="pin" size={22} /><span className="sr-only">Cidade: </span><strong>{city.name}</strong><span className="city__hint">Trocar cidade</span></button>
      <button type="button" className="where" onClick={() => onSearch()}><Icon name="search" /><span>Para onde?</span></button>
      {planned || (
        <button type="button" className="planned planned--new" onClick={onPlan}><Icon name="clock" size={28} /><span><strong>Agendar viagem</strong><span>Com hora de chegar e despertador</span></span><Icon name="chevron" size={22} className="is-next" /></button>
      )}
      {locNote}
      <div className="places" role="list" aria-label="Lugares salvos">
        <button type="button" role="listitem" className="place" onClick={() => onGo('home')}><Icon name="home" size={24} /><span>Casa</span></button>
        <button type="button" role="listitem" className="place" onClick={() => onGo('work')}><Icon name="work" size={24} /><span>Trabalho</span></button>
        {places.saved.map((p) => (
          <button key={p.id} type="button" role="listitem" className="place" onClick={() => onStart(p)}><Icon name="star" size={22} /><span>{p.title}</span></button>
        ))}
      </div>

      <section className="now" aria-label={`Próximas 24 horas em ${city.name}`}>
        {state === 'loading' ? <div aria-busy="true"><div className="skel skel--title" /><div className="skel skel--strip" /></div> : (
          <>
            {cond?.now ? <WeatherCard weather={cond.now} nowLocal={cond.nowLocal} /> : (
              <div className="note note--error" role="alert"><p>{error || 'A previsão não respondeu agora.'}</p><Retry onRetry={reload} /></div>
            )}
            {answer && (
              <p className="wx__tip"><Icon name={answer.icon} size={22} /><span><strong>{answer.title}.</strong> {answer.action}{measured && <small>{measured.text}. {measured.name}, {updated(measured.at, now)}.</small>}</span></p>
            )}
            <Alerts alerts={cond?.alerts} nowLocal={cond?.nowLocal} checked={alertSrc?.fetchedAt && relTime(alertSrc.fetchedAt, now)} />
            {!forecastSrc?.stale && forecastSrc?.fetchedAt && <p className="fine">Tempo e temperatura são previsão de modelo do Open-Meteo, consultada {relTime(forecastSrc.fetchedAt, now)}.</p>}
            {forecastSrc?.stale && forecastSrc.fetchedAt && <p className="note note--warn">Previsão de {relTime(forecastSrc.fetchedAt)}: a fonte não respondeu agora.</p>}
          </>
        )}
      </section>

      <PeriodChips {...chips} title="Previsão do mapa: para quando?" />
      <Collapse
        title="Onde já alagou ou há risco"
        summary={state === 'loading' ? 'Carregando…' : !cond || (!cond.forecast && !flooded) ? 'Previsão indisponível agora' : flooded || risky ? `${flooded ? `${flooded} alagada${flooded > 1 ? 's' : ''} agora, ` : ''}${risky} com chuva forte medida ou prevista` : 'Nenhum com chuva forte medida ou prevista'}
        icon={<Icon name={flooded ? 'flood' : risky ? 'risk' : 'check'} size={26} />}
        tone={flooded ? 'flood' : risky ? 'risk' : null}>
        {state === 'loading' ? <div className="skel skel--row" aria-busy="true" /> : !cond ? (
          <div className="note note--error" role="alert"><p>{error}</p><Retry onRetry={reload} /></div>
        ) : (
          <HazardList key={city.id} city={city.name} hazards={cond.hazards} onFocus={(h) => { onShow({ coords: h.coords }); }} />
        )}
      </Collapse>
      <Collapse title="Medições de chuva e rios" icon={<Icon name="gauge" size={26} />}
        summary={!stations.length ? 'Conectando…' : !online ? 'Nenhum pluviômetro transmitindo por aqui' : `${near.wet ? `Chuva em ${near.wet} de ${near.n} pluviômetros` : `Sem chuva em ${near.n} pluviômetros`}, ${updated(near.at, now)}`}>
        <LivePanel stations={stations} rivers={rivers} reports={conditions.reports} cityName={city.name} inCity={inCity} at={at} live={live} onFocus={(x) => { onShow({ coords: x.coords, zoom: 14 }, !!x.acc); }} />
      </Collapse>
      <Collapse title="Previsto x choveu" icon={<Icon name="clock" size={26} />} summary="O que o app previa e o que os pluviômetros mediram">
        <History key={city.id} regionId={city.id} cityName={city.name} stamp={cond?.generatedAt} />
      </Collapse>
    </>
  );
}
