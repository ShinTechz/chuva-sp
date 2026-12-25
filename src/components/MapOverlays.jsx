import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';

const LAYERS = [
  { id: 'rain', icon: 'rain', label: 'Chuva', hint: 'Previsão por área' },
  { id: 'hazards', icon: 'flood', label: 'Alagamentos e risco', hint: 'Ruas e pontos' },
  { id: 'gauges', icon: 'gauge', label: 'Pluviômetros', hint: 'Chuva medida' },
  { id: 'reports', icon: 'report', label: 'Relatos', hint: 'De quem está lá' },
];

/** Painel de camadas (botão redondo no mapa, como no Life360) */
export function LayersPanel({ open, onClose, layers, onToggle, theft }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector('button')?.focus();
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="pop" ref={ref} role="dialog" aria-label="Camadas do mapa">
      <div className="pop__head">
        <strong>Camadas</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar camadas"><Icon name="close" size={20} /></button>
      </div>
      <div className="tiles">
        {LAYERS.map((l) => (
          <button key={l.id} type="button" className="tile" aria-pressed={!!layers[l.id]} onClick={() => onToggle(l.id)}>
            <Icon name={l.icon} size={30} />
            <strong>{l.label}</strong>
            <span>{layers[l.id] ? 'Ligada' : 'Desligada'}</span>
          </button>
        ))}
        <button type="button" className="tile" aria-pressed="false" disabled aria-describedby="theft-note">
          <Icon name="sos" size={30} />
          <strong>{theft.label}</strong>
          <span>Em breve</span>
        </button>
      </div>
      <p id="theft-note" className="fine">{theft.label}: {theft.note}</p>
    </div>
  );
}

export function Legend() {
  return (
    <div className="legend" aria-label="Legenda">
      <span><i className="lg lg--flood" />Alagado</span>
      <span><i className="lg lg--risk" />Pode alagar</span>
      <span><i className="lg lg--rain" />Chuva</span>
    </div>
  );
}
