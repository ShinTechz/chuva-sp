import { useEffect, useRef } from 'react';

const ROW = 44; // altura de cada número, igual à do CSS
const two = (n) => String(n).padStart(2, '0');

/** Uma coluna da roleta: arrasta, gira sem fim, e no teclado usa as setas. */
function Column({ label, count, value, onChange }) {
  const ref = useRef(null);
  const timer = useRef(null);
  const shown = useRef(null); // o valor que a rolagem já mostra
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    ref.current.scrollTop = (count + value) * ROW;
  }, [value, count]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const v = Math.round(el.scrollTop / ROW) % count;
      el.scrollTop = (count + v) * ROW; // volta para a cópia do meio: nunca acaba
      shown.current = v;
      if (v !== value) { navigator.vibrate?.(8); onChange(v); }
    }, 120);
  };
  const onKey = (e) => {
    const d = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (d) { e.preventDefault(); onChange((value + d + count) % count); }
  };
  return (
    <div ref={ref} className="wheel__col" role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={count - 1} onScroll={settle} onKeyDown={onKey}>
      {Array.from({ length: count * 3 }, (_, i) => (
        <span key={i} aria-hidden="true" className={i % count === value ? 'is-on' : ''} onClick={() => onChange(i % count)}>{two(i % count)}</span>
      ))}
    </div>
  );
}

/** Horário "HH:MM" em roleta. */
export default function Wheel({ label, value, onChange }) {
  const [h, m] = value.split(':').map(Number);
  return (
    <div className="wheel" role="group" aria-label={label}>
      <Column label="Hora" count={24} value={h} onChange={(v) => onChange(`${two(v)}:${two(m)}`)} />
      <b aria-hidden="true">:</b>
      <Column label="Minuto" count={60} value={m} onChange={(v) => onChange(`${two(h)}:${two(v)}`)} />
    </div>
  );
}
