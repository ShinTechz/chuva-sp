import { relTime } from '../lib/format.js';

const KIND = { previsao: 'Previsão', medido: 'Medido', historico: 'Histórico', relato: 'Relato', aviso: 'Aviso oficial', cadastro: 'Cadastro' };

export default function Sources({ sources, live }) {
  const list = [
    ...(sources || []),
    { name: 'Relatos de usuários (WebSocket)', kind: 'relato', fetchedAt: null, stale: live !== 'conectado', error: live !== 'conectado' ? 'reconectando' : null, note: 'Expiram em 3 h.' },
  ];
  return (
    <ul className="src">
      {list.map((s) => {
        const st = s.error ? (s.fetchedAt ? 'stale' : 'down') : 'ok';
        return (
          <li key={s.name} className={`src__item src__item--${st}`}>
            <span className="src__dot" aria-hidden="true" />
            <span className="src__body">
              <span className="src__name">{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> : s.name}</span>
              <span className="src__meta">
                {KIND[s.kind]}
                {s.fetchedAt && `, consultado ${relTime(s.fetchedAt)}`}
                {st === 'stale' && ', mostrando último dado válido'}
                {st === 'down' && `, indisponível (${s.error})`}
                {s.note && `. ${s.note}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
