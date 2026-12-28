import Icon from './Icon.jsx';

const ICON = { ok: 'check', risk: 'risk', cost: 'clock' };

/** Por que esta rota: os motivos vêm do servidor, só com o que foi comparado. */
export function RouteWhy({ route }) {
  if (!route.why?.length) return null;
  return (
    <section className="why" aria-labelledby="why-title">
      <h2 id="why-title">{'Por que esta rota'}</h2>
      <ul>
        {route.why.map((w) => <li key={w.text} className={`why__item why__item--${w.tone}`}><Icon name={ICON[w.tone]} size={20} /><span>{w.text}</span></li>)}
      </ul>
      {route.compared > 1 && <p className="fine">{route.compared} caminhos comparados.</p>}
      <p className="fine">Critério do app, não medição: com chuva de 2 mm/h ou mais, ou chance de 60%, cada registro de alagamento evitado vale até 5 min de desvio, no máximo 12 min. Sem isso, vale o tempo.</p>
    </section>
  );
}

const what = (r) => [
  r.heavyMin ? `${r.heavyMin} min de chuva forte` : r.rainMin ? `${r.rainMin} min de chuva` : null,
].filter(Boolean).join(', ') || 'sem chuva';

/** Tempo sob chuva previsto para sair agora ou até 3 horas depois, pela mesma rota. */
export function BestTime({ departures, walking }) {
  if (!departures) return null;
  const { rows, best } = departures;
  const top = rows.find((r) => r.inHours === best);
  const same = rows.every((r) => what(r) === what(rows[0]));
  if (same && !top.rainMin && !top.heavyMin) return null; // sem chuva não há o que comparar
  return (
    <section className="when" aria-labelledby="when-title">
      <h2 id="when-title">{same ? 'Esperar não muda a chuva' : best === 0 ? 'Menos chuva saindo agora' : `Menos chuva saindo às ${top.time}`}</h2>
      <p>{same ? `Sair agora ou às ${rows.at(-1).time} dá no mesmo: ${what(top)}.` : best === 0 ? `Agora: ${what(top)}. A previsão não melhora até as ${rows.at(-1).time}.` : `Agora: ${what(rows[0])}. Às ${top.time}: ${what(top)}.`}</p>
      {!same && (
        <ol className="when__rows">
          {rows.map((r) => (
            <li key={r.inHours} className={r.inHours === best ? 'is-best' : ''}>
              <strong>{r.inHours === 0 ? 'Agora' : r.time}</strong>
              <span>{what(r)}{walking && r.heat >= 32 ? `, sensação de ${r.heat}°` : ''}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
