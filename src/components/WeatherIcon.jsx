/** Condição do tempo pelos códigos da OMM usados no Open-Meteo. */
export function condition(code, day = true) {
  if (code === 0) return ['clear', day ? 'Ensolarado' : 'Céu limpo'];
  if (code === 1) return ['clear', day ? 'Sol com poucas nuvens' : 'Poucas nuvens'];
  if (code === 2) return ['partly', 'Parcialmente nublado'];
  if (code === 3) return ['cloud', 'Nublado'];
  if (code === 45 || code === 48) return ['fog', 'Neblina'];
  if (code >= 51 && code <= 57) return ['drizzle', 'Garoa'];
  if (code === 61 || code === 80) return ['drizzle', 'Chuva fraca'];
  if (code === 65 || code === 82) return ['rain', 'Chuva forte'];
  if (code >= 95) return ['storm', 'Trovoadas'];
  return code == null ? ['cloud', 'Sem dado'] : ['rain', 'Chuva'];
}

const CLOUD = 'M8 23.5a5.5 5.5 0 0 1-.6-10.96A7.5 7.5 0 0 1 21.7 11 6.3 6.3 0 0 1 22 23.5z';
const drops = (xs) => xs.map((x) => <path key={x} d={`M${x} 24.5c1.6 2 2.2 2.9 2.2 3.8a2.2 2.2 0 0 1-4.4 0c0-.9.6-1.8 2.2-3.8z`} fill="var(--wx-drop)" />);

export default function WeatherIcon({ code, day = true, size = 28 }) {
  const [kind] = condition(code, day);
  const orb = (cx, cy, r) => (day ? <circle cx={cx} cy={cy} r={r} fill="var(--wx-sun)" /> : <path d={`M${cx + r * 0.9} ${cy + r * 0.35}A${r} ${r} 0 1 1 ${cx - r * 0.2} ${cy - r}a${r * 0.8} ${r * 0.8} 0 0 0 ${r * 1.1} ${r * 1.35}z`} fill="var(--wx-moon)" />);
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {kind === 'clear' && <>{day && <g stroke="var(--wx-sun)" strokeWidth="2.6" strokeLinecap="round">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M16 2.8v2.6" transform={`rotate(${a} 16 16)`} />)}</g>}{orb(16, 16, 8)}</>}
      {kind === 'partly' && orb(12, 10.5, 7.5)}
      {!['clear'].includes(kind) && <path d={CLOUD} fill={['rain', 'storm'].includes(kind) ? 'var(--wx-dark)' : 'var(--wx-cloud)'} transform={kind === 'partly' ? 'translate(2 3)' : kind === 'cloud' ? 'translate(0 1)' : 'translate(0 -3)'} />}
      {kind === 'fog' && <path d="M7 24.5h18M10 28.5h12" stroke="var(--wx-dark)" strokeWidth="2.4" strokeLinecap="round" />}
      {kind === 'drizzle' && drops([16])}
      {kind === 'rain' && drops([9.5, 16, 22.5])}
      {kind === 'storm' && <>{drops([9])}<path d="M18.5 17l-4 7h3.4l-1.6 6.5 6.2-8.7h-3.7l2.7-4.8z" fill="var(--wx-bolt)" /></>}
    </svg>
  );
}
