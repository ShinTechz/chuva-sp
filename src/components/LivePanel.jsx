import { useState } from 'react';
import Icon from './Icon.jsx';
import { clock, km as dist, mm, relTime, updated, RAIN_LABEL, WATER_LABEL } from '../lib/format.js';
import { useNow } from '../lib/useNow.js';
import { haversine } from '../../server/lib/geo.js';

const RIVER = { normal: 'Normal', atencao: 'Atenção', alerta: 'Alerta', emergencia: 'Emergência', acima: 'Acima da cota' };
const RANK = Object.keys(RIVER);
const meters = (v) => `${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;

/** Medições e relatos. Não é ao vivo: cada linha mostra a hora em que a estação mediu, não a hora em que o app consultou. */
export default function LivePanel({ stations, rivers, reports, cityName, inCity, at, live, onFocus }) {
  const [scope, setScope] = useState('city');
  const [max, setMax] = useState(5);
  const now = useNow();
  const state = scope === 'state';
  const online = stations.filter((s) => s.online && (state || inCity(s)));
  const wet = online.filter((s) => (s.acc.h1 ?? 0) > 0);
  const key = wet.length ? 'h1' : 'h24';
  const rank = online.filter((s) => (s.acc[key] ?? 0) > 0).sort((a, b) => b.acc[key] - a.acc[key]);
  const top = rank[0]?.acc[key] || 1;
  const times = online.map((s) => s.lastReadingAt).sort();
  const [oldest, last] = [times[0], times.at(-1)];
  const flow = rivers.filter((r) => state ? r.state !== 'normal' : inCity(r)).sort((a, b) => RANK.indexOf(b.state) - RANK.indexOf(a.state) || a.leftM - b.leftM);
  const told = [...reports].sort((a, b) => b.createdAt - a.createdAt);
  const far = (c) => (at ? `, a ${dist(Math.round(haversine(at, c) / 100) * 100)} de você` : '');
  const area = state ? 'no estado' : `em ${cityName} e cidades vizinhas`;

  return (
    <div className="lp">
      <p className="lp__age" role="status">
        <span><strong>Não são dados ao vivo.</strong> As estações medem a cada 10 min, algumas de hora em hora. {last ? `Leitura mais nova às ${clock(last)}, mais antiga às ${clock(oldest)}.` : 'Nenhuma transmitindo agora.'}{live !== 'conectado' && ' Sem conexão, tentando de novo.'}</span>
      </p>
      <div className="seg" role="radiogroup" aria-label="Área do painel" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {[['city', 'Aqui perto'], ['state', 'Estado todo']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={scope === v} className="seg__opt" onClick={() => { setScope(v); setMax(5); }}>{l}</button>)}
      </div>

      <h3>{wet.length ? 'Onde choveu na última hora' : 'Onde mais choveu em 24 h'}</h3>
      {!wet.length && online.length > 0 && <p className="fine">Nenhum dos {online.length} pluviômetros {area} mediu chuva na última hora.</p>}
      {!online.length && <p className="note">Nenhum pluviômetro {area} está transmitindo agora.</p>}
      <ol className="lp__rank">
        {rank.slice(0, max).map((s, i) => (
          <li key={s.id}>
            <button type="button" className="lp__row" onClick={() => onFocus(s)}>
              <span className="lp__pos">{i + 1}</span>
              <span className="lp__main">
                <strong>{s.name}</strong>
                <span>{s.city}{far(s.coords)}</span>
                <i className="lp__bar" aria-hidden="true"><b style={{ width: `${Math.max(3, (s.acc[key] / top) * 100)}%` }} /></i>
                <span>{s.owner}, {updated(s.lastReadingAt, now)}</span>
              </span>
              <span className="lp__val"><strong>{mm(s.acc[key])}</strong><span>{key === 'h1' ? 'na última hora' : 'em 24 h'}</span></span>
            </button>
          </li>
        ))}
      </ol>
      {rank.length > max && <button type="button" className="btn btn--soft btn--block" onClick={() => setMax((n) => n + 15)}>Mostrar mais ({rank.length - max})</button>}

      <h3>Nível dos rios</h3>
      {flow.length ? (
        <ul className="lp__rank">
          {flow.slice(0, 12).map((r) => (
            <li key={r.id}>
              <button type="button" className="lp__row" onClick={() => onFocus(r)}>
                <span className="lp__main"><strong>{r.name}</strong><span>{r.city}{far(r.coords)}</span><span>{r.owner}, {updated(r.lastReadingAt, now)}</span></span>
                <span className="lp__val"><span className={`pill ${{ normal: 'pill--normal', acima: 'pill--alagado' }[r.state] || 'pill--risco'}`}>{RIVER[r.state]}</span><span>{r.leftM > 0 ? `falta ${meters(r.leftM)}` : `${meters(r.leftM)} acima`}</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="fine">{state ? 'Nenhum rio com cota oficial está em atenção agora.' : 'Nenhum rio com cota oficial de transbordamento por aqui.'}</p>}
      {flow.length > 0 && <p className="fine">Nível confirmado nos últimos 30 min, comparado com a cota de transbordamento informada pelo SP Águas.</p>}

      <h3>Relatos em {cityName}</h3>
      {told.length ? (
        <ul className="lp__rank">
          {told.map((r) => (
            <li key={r.id}>
              <button type="button" className="lp__row" onClick={() => onFocus({ coords: [r.lon, r.lat] })}>
                <Icon name="report" size={24} />
                <span className="lp__main"><strong>{WATER_LABEL[r.water]}</strong><span>{RAIN_LABEL[r.rain]}, {relTime(new Date(r.createdAt).toISOString(), now)}{r.still ? `, confirmado por ${r.still}` : ''}</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="fine">Ninguém relatou nada nas últimas 3 horas.</p>}
      <p className="fine">Chuva medida por CEMADEN, SP Águas, SABESP, SAISP e ANA. Entre uma leitura e outra ninguém sabe o que mudou.</p>
    </div>
  );
}
