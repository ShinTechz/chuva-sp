import { useState } from 'react';
import WeatherIcon from './WeatherIcon.jsx';
import { condition } from '../lib/weatherCode.js';

const TABS = {
  temp: { label: 'Temperatura', unit: '°', say: 'graus' },
  prob: { label: 'Chuva', unit: '%', say: 'por cento de chance de chuva' },
  wind: { label: 'Vento', unit: '', say: 'quilômetros por hora' },
};
const week = (date, style) => new Intl.DateTimeFormat('pt-BR', { weekday: style, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

/** Curva das próximas 24 h: a área usa todas as horas, os números saem de 3 em 3. */
function Curve({ hours, tab }) {
  const vals = hours.map((h) => h[tab] ?? 0);
  // a chuva vai sempre de 0 a 100; temperatura e vento usam a própria faixa, para a mudança aparecer
  const lo = tab === 'temp' ? Math.min(...vals) - 3 : 0, hi = tab === 'prob' ? 100 : Math.max(...vals, lo + 6);
  const y = (v) => 56 - ((v - lo) / (hi - lo)) * 44;
  const line = vals.map((v, i) => `${(i / (vals.length - 1)) * 100},${y(v).toFixed(1)}`).join(' ');
  const marks = hours.filter((_, i) => i % 3 === 0);
  return (
    <div className={`wx__chart wx__chart--${tab}`}>
      <ol className="wx__cols" aria-label={`${TABS[tab].label} nas próximas 24 horas`}>
        {marks.map((h, i) => (
          <li key={h.time}>
            <span className="wx__val">{h[tab] == null ? '–' : Math.round(h[tab])}<span aria-hidden="true">{TABS[tab].unit}</span><span className="sr-only"> {TABS[tab].say}, {condition(h.code, h.day)[1]}, </span></span>
            <span className="wx__gap" />
            <WeatherIcon code={h.code} day={h.day} size={26} />
            <span className="wx__hour">{i === 0 ? 'Agora' : `${Number(h.time.slice(11, 13))}h`}</span>
          </li>
        ))}
      </ol>
      <svg className="wx__curve" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,60 ${line} 100,60`} />
        <polyline points={line} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** Tempo agora, próximas horas e próximos dias. */
export default function WeatherCard({ weather, nowLocal }) {
  const [tab, setTab] = useState('temp');
  const { now, hours, days, backup } = weather;
  const tabs = Object.entries(TABS).filter(([k]) => k !== 'prob' || !backup); // a reserva não traz chance de chuva
  const shown = backup && tab === 'prob' ? 'temp' : tab;
  return (
    <>
      <div className="wx__head">
        <WeatherIcon code={now.code} day={now.day} size={60} />
        <strong className="wx__temp">{Math.round(now.temp)}<small>°C</small></strong>
        <p className="wx__facts"><span>Chuva: {backup ? `${(hours[0].mm ?? 0).toLocaleString('pt-BR')} mm` : `${hours[0].prob ?? '–'}%`}</span><span>Umidade: {Math.round(now.humidity)}%</span><span>Vento: {Math.round(now.wind)} km/h</span></p>
        <p className="wx__when"><span>{week(nowLocal.slice(0, 10), 'long')}, {nowLocal.slice(11, 16)}</span><strong>{condition(now.code, now.day)[1]}</strong></p>
      </div>
      <div className="wx__tabs" role="group" aria-label="O que mostrar nas próximas horas">
        {tabs.map(([k, t]) => <button key={k} type="button" aria-pressed={shown === k} onClick={() => setTab(k)}>{t.label}{k === 'wind' && shown === k ? ' (km/h)' : ''}</button>)}
      </div>
      <Curve hours={hours} tab={shown} />
      {backup && <p className="fine">Previsão reserva do <a href="https://api.met.no/doc/License" target="_blank" rel="noreferrer">MET Norway</a> (CC BY 4.0), porque a principal não respondeu.</p>}
      {days.length > 0 && <ol className="wx__days" aria-label="Próximos dias">
        {days.slice(0, 7).map((d, i) => (
          <li key={d.date} className={i === 0 ? 'is-today' : ''}>
            <span>{i === 0 ? 'Hoje' : week(d.date, 'short')}</span>
            <WeatherIcon code={d.code} size={30} /><span className="sr-only">{condition(d.code)[1]}, máxima </span>
            <strong>{Math.round(d.max)}°</strong><span className="sr-only">mínima </span><span>{Math.round(d.min)}°</span>
          </li>
        ))}
      </ol>}
    </>
  );
}
