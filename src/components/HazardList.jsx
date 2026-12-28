import { useState } from 'react';
import Icon from './Icon.jsx';
import { STATUS_LABEL, historyText, riskShort } from '../lib/format.js';

const ORDER = { alagado: 0, risco: 1, normal: 2 };

export default function HazardList({ hazards, city, onFocus }) {
  const [all, setAll] = useState(false);
  const [max, setMax] = useState(30);
  if (!hazards?.length) return <p className="note">Ainda não há registro oficial aberto de alagamento em {city}. Os relatos de quem está na rua aparecem aqui.</p>;
  const sorted = [...hazards].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
  const active = sorted.filter((h) => h.status !== 'normal');
  const list = all ? sorted : active;
  const shown = list.slice(0, max);
  return (
    <>
      {!active.length && <p className="note">Nenhum dos {hazards.length} pontos com registro de alagamento tem chuva forte (10 mm em uma hora) medida ou prevista neste período.</p>}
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
      {list.length > max && <button type="button" className="btn btn--soft btn--block" onClick={() => setMax((n) => n + 30)}>Mostrar mais ({list.length - max})</button>}
      <button type="button" className="link" onClick={() => setAll((v) => !v)} aria-expanded={all}>
        {all ? 'Mostrar só os que têm chuva forte' : `Ver os ${hazards.length} pontos com registro`}
      </button>
    </>
  );
}
