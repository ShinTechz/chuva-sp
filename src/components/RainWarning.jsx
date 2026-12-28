import Icon from './Icon.jsx';
import { clock, mm, updated } from '../lib/format.js';
import { useNow } from '../lib/useNow.js';
import { RAIN_CLASS } from '../lib/watch.js';

const RIVER = { alerta: 'Rio em alerta', emergencia: 'Rio em emergência', acima: 'Rio acima da cota de transbordamento' };

/** Aviso por cima do mapa: o que foi medido, onde, a que distância e a que horas. */
export default function RainWarning({ list, onShow, onClose }) {
  const now = useNow();
  const w = list[0];
  if (!w) return null;
  const km = w.km < 1 ? 'a menos de 1 km' : `a ${w.km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km`;
  return (
    <div className="warn" role="alert">
      <Icon name={w.kind === 'river' ? 'flood' : 'rain'} size={30} />
      <div className="warn__text">
        <strong>{w.kind === 'river' ? RIVER[w.state] : `Chuva ${RAIN_CLASS[w.cls]}`} {km} {w.where}</strong>
        <span>{w.kind === 'rain' && `${mm(w.h1)} na última hora${w.was !== null ? `, eram ${mm(w.was)} na leitura anterior` : ''}. `}{[w.name, w.city].filter(Boolean).join(', ')}. Medido às {clock(w.at)}, {updated(w.at, now)}.</span>
        {list.length > 1 && <span>E mais {list.length - 1} {list.length === 2 ? 'aviso' : 'avisos'}.</span>}
        <button type="button" className="link" onClick={() => onShow(w)}>Ver no mapa</button>
      </div>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar aviso"><Icon name="close" size={20} /></button>
    </div>
  );
}
