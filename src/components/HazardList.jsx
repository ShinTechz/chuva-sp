import { useState } from 'react';
import Icon from './Icon.jsx';
import { STATUS_LABEL, historyText, riskShort } from '../lib/format.js';

const ORDER = { alagado: 0, risco: 1, normal: 2 };

export default function HazardList({ hazards, onFocus }) {
  const [all, setAll] = useState(false);
  if (!hazards?.length) return <p className="note">Nenhum ponto cadastrado para esta região.</p>;
  const sorted = [...hazards].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
  const active = sorted.filter((h) => h.status !== 'normal');
  const shown = all ? sorted : active;
  return (
    <>
      {!active.length && <p className="note">Nenhum dos {hazards.length} pontos que já alagaram deve alagar neste período, pela previsão.</p>}
      <ul className="hz">
        {shown.map((h) => (
          <li key={h.id}>
            <button type="button" className={`hz__item hz__item--${h.status}`} onClick={() => onFocus(h)}>
              <span className="hz__icon">{h.status === 'normal' ? <Icon name="pin" size={24} /> : <Icon name={h.status === 'alagado' ? 'flood' : 'risk'} size={26} />}</span>
              <span className="hz__main">
                <strong>{h.name}</strong>
                <span>{riskShort(h)}</span>
                {historyText(h.evidence) && <span className="hz__hist">{historyText(h.evidence)}</span>}
              </span>
              <span className={`pill pill--${h.status}`}>{STATUS_LABEL[h.status]}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="link" onClick={() => setAll((v) => !v)} aria-expanded={all}>
        {all ? 'Mostrar só os que podem alagar' : `Ver os ${hazards.length} pontos que já alagaram`}
      </button>
    </>
  );
}
