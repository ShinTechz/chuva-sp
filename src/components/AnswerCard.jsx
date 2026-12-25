import Icon from './Icon.jsx';
import { hourOf, mm } from '../lib/format.js';

const iconOf = (tone) => (tone === 'chuva' ? 'rain' : tone.startsWith('calor') ? 'thermo' : 'check');
const heatClass = (v) => (v === null ? '' : v >= 41 ? 'is-extremo' : v >= 32 ? 'is-forte' : '');

/** Resposta única: o que esperar, até que horas e quando é melhor sair, com as próximas 24 h embaixo. */
export default function AnswerCard({ outlook, loading, error, onRetry }) {
  if (loading) return <div aria-busy="true"><div className="skel skel--title" /><div className="skel skel--strip" /><span className="sr-only">Carregando a previsão…</span></div>;
  const { answer, hours } = outlook || {};
  if (!answer) return <div className="note note--error" role="alert"><p>{error ? `Previsão indisponível: ${error}` : 'Previsão indisponível agora.'}</p><button type="button" className="btn btn--soft" onClick={onRetry}>Tentar de novo</button></div>;
  return (
    <div className="answer">
      <div className={`answer__head answer__head--${answer.tone}`}>
        <span className="answer__icon"><Icon name={iconOf(answer.tone)} size={30} /></span>
        <h2 className="answer__title">{answer.title}</h2>
      </div>
      <p className="answer__text">{answer.lines.join(' ')}</p>
      <ol className="hours" tabIndex={0} aria-label="Próximas 24 horas: sensação térmica e chance de chuva">
        {hours.map((h, i) => {
          const wet = (h.precipitation ?? 0) >= 0.2;
          return (
            <li key={h.time} className="hours__item">
              <span className="hours__t">{i === 0 ? 'Agora' : hourOf(h.time)}</span>
              <span className={`hours__feels ${heatClass(h.feels)}`}><span className="sr-only">sensação </span>{h.feels === null ? '–' : `${Math.round(h.feels)}°`}</span>
              <span className={`hours__rain ${wet ? 'is-wet' : ''}`}><Icon name="report" size={14} /><span className="sr-only">chance de chuva </span>{h.probability === null ? '–' : `${h.probability}%`}</span>
              <span className="hours__mm">{wet ? mm(h.precipitation) : ''}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
