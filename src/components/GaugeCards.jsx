import { useState } from 'react';
import RainChart from './RainChart.jsx';
import { mm, relTime } from '../lib/format.js';

/** Pluviômetros ativos em cartões com o gráfico medido x previsto. */
export default function GaugeCards({ gauges, error, loading }) {
  const [all, setAll] = useState(false);
  if (loading) return <div className="skel skel--card" aria-busy="true" />;
  if (!gauges) return <p className="note note--error" role="alert">Pluviômetros indisponíveis: {error}</p>;
  const online = gauges.stations.filter((s) => s.online)
    .sort((a, b) => (b.acc.h1 ?? 0) - (a.acc.h1 ?? 0) || (b.acc.h6 ?? 0) - (a.acc.h6 ?? 0));
  if (!online.length) return <p className="note">Nenhum pluviômetro da área está transmitindo agora.</p>;
  const shown = all ? online : online.slice(0, 3);
  return (
    <>
      <ul className="gcards">
        {shown.map((s) => (
          <li key={s.id} className="gcard">
            <div className="gcard__top">
              <span className="gcard__name"><strong>{s.name}</strong><span>{s.city.toLowerCase()}, leitura {relTime(s.lastReadingAt)}</span></span>
              <span className={`gcard__now ${(s.acc.h1 ?? 0) > 0 ? 'is-wet' : ''}`}><strong>{mm(s.acc.h1)}</strong><span>na última hora</span></span>
            </div>
            <RainChart series={s.series} label={`Chuva em ${s.name}: ${mm(s.acc.h1)} na última hora, ${mm(s.acc.h6)} em 6 horas${s.series?.next ? `; previsão de ${mm(s.series.next.reduce((a, b) => a + (b.mm ?? 0), 0))} nas próximas 6 horas` : ''}`} />
          </li>
        ))}
      </ul>
      <p className="gleg" aria-hidden="true"><span className="gleg__bar" />medido <span className="gleg__line" />previsto</p>
      {online.length > 3 && (
        <button type="button" className="btn btn--soft btn--block" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? 'Mostrar menos' : `Ver os ${online.length} pluviômetros ativos`}
        </button>
      )}
      <p className="fine">Medição do CEMADEN. Antes da última hora a fonte só dá acumulados de 3 e 6 h, então essas barras são a média de cada faixa. {gauges.totalCount - online.length} estações sem transmitir há mais de 90 min ficaram de fora.</p>
    </>
  );
}
