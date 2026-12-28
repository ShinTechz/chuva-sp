import { useMemo } from 'react';
import { BANDS, zoneValues } from '../map/zoneField.js';

export const LAYERS = [
  { id: 'poi', icon: 'shop', label: 'Comércios e serviços' },
  { id: 'rain', icon: 'rain', label: 'Chuva prevista' },
  { id: 'heat', icon: 'sun', label: 'Calor previsto' },
  { id: 'hazards', icon: 'flood', label: 'Áreas de alagamento' },
  { id: 'gauges', icon: 'gauge', label: 'Pluviômetros' },
  { id: 'reports', icon: 'report', label: 'Relatos' },
];

const rgba = ([r, g, b, a]) => `rgba(${r}, ${g}, ${b}, ${Math.min(1, a + 0.3)})`;
/** Escala das zonas: mesmas cores do mapa. `only` limita às grandezas que aparecem agora. */
export function ZoneKey({ only = ['rain', 'heat'] }) {
  return (
    <div className="zkey">
      {[['rain', 'Chuva prevista', ['fraca', 'moderada', 'forte']], ['heat', 'Sensação', ['27°', '32°', '41°']]].filter(([id]) => only.includes(id)).map(([id, name, labels]) => (
        <span key={name} className="zkey__row"><b>{name}</b>{BANDS[id].map((c, i) => <span key={labels[i]} className="zkey__step"><i style={{ background: rgba(c) }} />{labels[i]}</span>)}</span>
      ))}
    </div>
  );
}

/** Só explica o que existe no mapa do estado neste momento. */
export function Legend({ zones, hazards, layers }) {
  const seen = useMemo(() => {
    const kinds = new Set(zoneValues(zones?.points, zones?.outline, layers).map((v) => v.kind));
    return ['rain', 'heat'].filter((k) => kinds.has(k));
  }, [zones, layers]);
  const has = (s) => layers.hazards && hazards.some((h) => h.status === s);
  if (!seen.length && !hazards.length) return null;
  return (
    <div className="legend" aria-label="Legenda">
      {seen.length > 0 && <ZoneKey only={seen} />}
      {has('alagado') && <span><i className="lg lg--flood" />Alagado, por relato</span>}
      {has('risco') && <span><i className="lg lg--risk" />Já alagou e tem chuva forte</span>}
      {has('normal') && <span><i className="lg lg--known" />Rua ou área que já alagou, sem chuva forte</span>}
    </div>
  );
}
