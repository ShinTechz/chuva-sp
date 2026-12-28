import { groupAlerts } from '../lib/outlook.js';

const when = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)} às ${s.slice(11, 16)}`;
const LEVEL = { 'Grande Perigo': ['Alerta vermelho', 'red'], Perigo: ['Alerta laranja', 'orange'], 'Perigo Potencial': ['Alerta amarelo', 'yellow'] };

/** Avisos oficiais do INMET para a cidade, um bloco por assunto. Sem aviso, não ocupa espaço. */
export default function Alerts({ alerts, nowLocal, checked }) {
  if (!alerts?.length) return null;
  return groupAlerts(alerts, nowLocal).map((g) => {
    const [name, tone] = LEVEL[g.severity] || ['Alerta', 'yellow'];
    return (
      <section key={g.title} className={`alert alert--${tone}`}>
        <h2>{name}: {g.title.toLowerCase()}</h2>
        <p className="alert__src">INMET, {g.when}{checked && `. Consultado ${checked}`}</p>
        <p>{g.items[0].risks}</p>
        <details>
          <summary>Mais informações</summary>
          <ul>{g.items.map((a) => <li key={a.id}>De {when(a.start)} até {when(a.end)}{a.risks !== g.items[0].risks ? `. ${a.risks}` : ''}</li>)}</ul>
          <a href="https://avisos.inmet.gov.br/" target="_blank" rel="noopener noreferrer">Ver no INMET</a>
        </details>
      </section>
    );
  });
}
