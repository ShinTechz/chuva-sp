import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { clock, mm } from '../lib/format.js';

const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** O que o app previa antes de cada hora e o que os pluviômetros da cidade mediram nela. Vem do banco. */
export default function History({ regionId, cityName, stamp }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    api(`/api/history?region=${regionId}`).then((d) => { setData(d); setError(null); }, (e) => setError(e.message));
  }, [regionId]);
  useEffect(load, [load, stamp]);

  if (error && !data) return <div className="note note--error" role="alert"><p>{error}</p><button type="button" className="btn btn--soft" onClick={load}>Tentar de novo</button></div>;
  if (!data) return <div className="skel skel--row" aria-busy="true" />;
  return (
    <div className="lp">
      {data.rows.length ? (
        <ul className="lp__rank">
          {data.rows.map((r) => (
            <li key={r.hour} className="lp__row lp__row--static">
              <span className="lp__main">
                <strong>{day.format(r.hour)}, {clock(r.hour - 3600_000)} às {clock(r.hour)}</strong>
                <span>Previsto: {r.prob ?? '–'}% de chance, {mm(r.mm)}</span>
              </span>
              <span className="lp__val"><strong>{mm(r.measured)}</strong><span>choveu em {r.rained} de {r.stations}</span></span>
            </li>
          ))}
        </ul>
      ) : <p className="note">Ainda não há hora para comparar em {cityName}. O app guarda enquanto o servidor está ligado, e a primeira comparação sai em cerca de 2 horas.</p>}
      <p className="fine">O valor à direita é o maior medido pelos pluviômetros da cidade. No banco: {data.totals.forecasts} previsões, {data.totals.readings} leituras e {data.totals.reports} relatos.</p>
    </div>
  );
}
