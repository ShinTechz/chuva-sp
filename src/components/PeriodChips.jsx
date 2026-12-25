const ORDER = ['agora', 'manha', 'tarde', 'noite'];

/** Chips de período (radiogroup com setas). "Agora" = próximas 3 horas. */
export default function PeriodChips({ periods, value, onChange, dayOf, label = 'Quando' }) {
  const onKey = (e) => {
    const i = ORDER.indexOf(value);
    const n = ORDER.length;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); onChange(ORDER[(i + 1) % n]); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); onChange(ORDER[(i + n - 1) % n]); }
  };
  return (
    <div className="chips" role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {ORDER.map((id) => {
        const p = periods[id];
        const on = id === value;
        const sub = id === 'agora' ? '3 horas' : `${p.start}–${p.end === 24 ? 0 : p.end}h`;
        const tomorrow = id !== 'agora' && dayOf(id) === 'amanhã';
        return (
          <button key={id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className="chip-btn" onClick={() => onChange(id)}>
            <span className="chip-btn__label">{p.label}</span>
            <span className="chip-btn__sub">{sub}{tomorrow && <span className="sr-only">, amanhã</span>}</span>
            {tomorrow && <span className="chip-btn__day" aria-hidden="true">amanhã</span>}
          </button>
        );
      })}
    </div>
  );
}
