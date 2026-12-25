/**
 * Gráfico pequeno de um pluviômetro: barras = chuva medida nas 6 horas anteriores,
 * linha tracejada = chuva prevista nas próximas 6 horas (grade do Open-Meteo).
 */
const W = 300, H = 86, PAD_B = 16, PAD_T = 8;

export default function RainChart({ series, label }) {
  if (!series) return null;
  const past = series.past || [];
  const next = series.next || [];
  const vals = [...past.map((p) => p.mm ?? 0), ...next.map((n) => n.mm ?? 0)];
  const max = Math.max(4, ...vals);
  const slots = 12;
  const sw = W / slots;
  const y = (v) => PAD_T + (H - PAD_T - PAD_B) * (1 - Math.min(v, max) / max);
  const base = H - PAD_B;
  const line = next.map((n, i) => `${i ? 'L' : 'M'}${(6 + i + 0.5) * sw},${y(n.mm ?? 0)}`).join(' ');
  const area = next.length ? `${line} L${(6 + next.length - 0.5) * sw},${base} L${6.5 * sw},${base} Z` : '';
  return (
    <svg className="rchart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="none">
      <line x1="0" x2={W} y1={base} y2={base} className="rchart__axis" />
      {past.map((p, i) => {
        const v = p.mm ?? 0;
        const top = v > 0 ? Math.min(y(v), base - 3) : base - 1.5;
        return <rect key={p.offset} x={i * sw + sw * 0.18} width={sw * 0.64} y={top} height={base - top} rx="3" className={`rchart__bar ${p.kind === 'medido' ? 'is-last' : ''}`} />;
      })}
      {area && <path d={area} className="rchart__area" />}
      {line && <path d={line} className="rchart__line" />}
      <line x1={6 * sw} x2={6 * sw} y1={PAD_T - 4} y2={base} className="rchart__now" />
      <text x={6 * sw} y={H - 3} textAnchor="middle" className="rchart__t">agora</text>
      <text x="2" y={H - 3} className="rchart__t">-6 h</text>
      <text x={W - 2} y={H - 3} textAnchor="end" className="rchart__t">+6 h</text>
    </svg>
  );
}
