import { clock } from '../lib/format.js';

const day = (at) => new Date(at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** O que o celular identificou em cada conferência e o que mudou no despertador, do mais novo ao mais antigo. */
export default function AlarmLog({ log }) {
  return (
    <ol className="log">
      {log.map((x) => (
        <li key={x.at + x.title} className={x.changed ? 'is-changed' : ''}>
          <time dateTime={new Date(x.at).toISOString()}>{day(x.at)}, {clock(x.at)}</time>
          <strong>{x.title}</strong>
          <span>{x.text}</span>
        </li>
      ))}
    </ol>
  );
}
