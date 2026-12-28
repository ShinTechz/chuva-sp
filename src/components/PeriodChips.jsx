import { periodStart } from '../../server/lib/periods.js';

/** Horários que ainda dá para escolher no dia. "Hoje" começa em "Agora" e nunca mostra o que já passou. */
export const periodsOf = (periods, nowHour, tomorrow) => Object.keys(periods)
  .filter((id) => (periods[id].nextHours ? !tomorrow : !!periods[id].tomorrow === tomorrow && periodStart(periods[id], nowHour) < periods[id].end));

/** Radiogroup com setas: um dia por vez, para nunca misturar hoje com amanhã. */
function Radios({ ids, value, onChange, label, className, item, render, style }) {
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (ids.indexOf(value) + step + ids.length) % ids.length;
    onChange(ids[i]);
    e.currentTarget.children[i].focus();
  };
  return (
    <div className={className} style={style} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {ids.map((id) => <button key={id} type="button" role="radio" aria-checked={id === value} tabIndex={id === value ? 0 : -1} className={item} onClick={() => onChange(id)}>{render(id)}</button>)}
    </div>
  );
}

/** Escolha do horário: primeiro o dia, depois a parte do dia, e uma frase dizendo o que a escolha significa. */
export default function PeriodChips({ periods, value, onChange, title, leaving, nowHour }) {
  const tomorrow = !!periods[value].tomorrow;
  const ids = periodsOf(periods, nowHour, tomorrow);
  const p = periods[value], day = tomorrow ? 'amanhã' : 'hoje';
  const until = `${(nowHour + periods.agora.nextHours) % 24}h`;
  const from = (x) => `${periodStart(x, nowHour)}h`;
  const note = value === 'agora' ? (leaving ? `Saindo agora. Usa a previsão até ${until}.` : `Mostra a previsão de agora até ${until}.`)
    : leaving ? `Saindo ${day}, entre ${from(p)} e ${p.end}h. Considera a pior hora desse intervalo.` : `Mostra a previsão de ${day}, entre ${from(p)} e ${p.end}h.`;
  return (
    <section className="period">
      <h2>{title}</h2>
      <Radios className="seg" item="seg__opt" label="Dia" ids={['hoje', 'amanhã']} value={day} onChange={(d) => d !== day && onChange(d === 'hoje' ? 'agora' : 'amanha-manha')} render={(d) => (d === 'hoje' ? 'Hoje' : 'Amanhã')} />
      <Radios className="chips" item="chip-btn" style={{ gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))` }} label={`Horário de ${day}`} ids={ids} value={value} onChange={onChange}
        render={(id) => <><span className="chip-btn__label">{periods[id].label}</span><span className="chip-btn__sub">{id === 'agora' ? `até ${until}` : `${from(periods[id])} às ${periods[id].end}h`}</span></>} />
      <p className="fine" role="status">{note}</p>
    </section>
  );
}
