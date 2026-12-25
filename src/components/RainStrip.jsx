import { useState } from 'react';
import { CLASS_LABEL, hourOf, mm } from '../lib/format.js';
import Icon from './Icon.jsx';

const cls = (v) => (v === null ? 'sem-dado' : v < 0.2 ? 'seco' : v < 2.5 ? 'fraca' : v < 10 ? 'moderada' : v < 50 ? 'forte' : 'muito-forte');

function summarize(hours, tide, tideHigh) {
  const wet = hours.filter((h) => (h.precipitation ?? 0) >= 0.2);
  let rain = 'Sem chuva prevista';
  let peakTxt = null;
  if (wet.length) {
    const peak = wet.reduce((a, b) => ((b.precipitation ?? 0) > (a.precipitation ?? 0) ? b : a));
    const last = `${(Number(wet.at(-1).time.slice(11, 13)) + 1) % 24}h`;
    rain = `Chuva ${CLASS_LABEL[cls(peak.precipitation)].toLowerCase()} das ${hourOf(wet[0].time)} às ${last}`;
    peakTxt = `até ${mm(peak.precipitation)}/h`;
  }
  const tp = tide.filter((t) => t.level !== null);
  const high = tp.length ? tp.reduce((a, b) => (b.level > a.level ? b : a)) : null;
  const tideTxt = high && tideHigh !== null && high.level >= tideHigh ? `maré alta às ${hourOf(high.time)}` : null;
  return { rain, peakTxt, tideTxt, wet: wet.length > 0 };
}

/** Régua por hora: barras de chuva e a maré embaixo. */
export default function RainStrip({ window: win, zoneName, day, tide, tideHigh, loading, error, compact = false, children }) {
  const [open, setOpen] = useState(!compact);
  if (loading) return <div aria-busy="true"><div className="skel skel--title" /><div className="skel skel--strip" /></div>;
  if (!win || !win.hours.length) return <>{children}<p className="note note--error" role="alert">{error ? `Previsão indisponível: ${error}` : 'Sem horas de previsão para este período.'}</p></>;
  const hours = win.hours;
  const tideHours = hours.map((h) => tide?.find((t) => t.time === h.time) || { time: h.time, level: null });
  const { rain, peakTxt, tideTxt, wet } = summarize(hours, tideHours, tideHigh);
  const scale = Math.max(8, ...hours.map((h) => h.precipitation ?? 0));
  const levels = [...tideHours.map((t) => t.level), tideHigh].filter((v) => v !== null && v !== undefined);
  const lo = Math.min(...levels), hi = Math.max(...levels);
  const span = Math.max(0.4, hi - lo);

  return (
    <figure className="strip">
      <figcaption className="strip__head">
        <span className="strip__icon"><Icon name={wet ? 'rain' : 'sun'} size={30} /></span>
        <span>
          <strong className="strip__title">{rain}</strong>
          <span className="strip__sub">{[day ? `${day[0].toUpperCase()}${day.slice(1)}` : null, peakTxt, zoneName, tideTxt].filter(Boolean).join(' · ')}</span>
        </span>
      </figcaption>
      {children}
      {compact && (
        <button type="button" className="link strip__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Esconder hora a hora' : 'Ver hora a hora'}<Icon name="chevron" size={18} />
        </button>
      )}
      {open && <>
      <ol className="strip__cols" aria-hidden="true">
        {hours.map((h, i) => {
          const v = h.precipitation ?? 0;
          const t = tideHours[i].level;
          return (
            <li key={h.time} className="strip__col">
              <span className="strip__val">{v >= 0.2 ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : ''}</span>
              <span className="strip__track"><span className={`strip__bar strip__bar--${cls(h.precipitation)}`} style={{ height: `${v < 0.2 ? 4 : Math.max(10, (v / scale) * 100)}%` }} /></span>
              <span className={`strip__tide ${tideHigh !== null && t !== null && t >= tideHigh ? 'is-high' : ''}`} style={{ '--lvl': t === null ? 0 : (t - lo) / span }} title={t !== null ? `maré ${t.toFixed(2)} m` : ''} />
              <span className="strip__hour">{hourOf(h.time)}</span>
            </li>
          );
        })}
      </ol>
      <p className="strip__legend" aria-hidden="true"><span className="lg-bar" /> chuva prevista (mm/h) <span className="lg-tide" /> maré prevista</p>
      </>}
      <table className="sr-only">
        <caption>Previsão por hora: chuva, probabilidade e nível do mar</caption>
        <thead><tr><th>Hora</th><th>Chuva</th><th>Probabilidade</th><th>Maré</th></tr></thead>
        <tbody>{hours.map((h, i) => <tr key={h.time}><td>{hourOf(h.time)}</td><td>{mm(h.precipitation)}</td><td>{h.probability ?? '–'}%</td><td>{tideHours[i].level !== null ? `${tideHours[i].level.toFixed(2)} m` : '–'}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
