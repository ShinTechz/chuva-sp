import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

const RAIN = [['nao', 'Não'], ['fraca', 'Fraca'], ['forte', 'Forte']];
const WATER = [['seco', 'Seca'], ['pocas', 'Poças'], ['alagado', 'Alagada'], ['intransitavel', 'Intransitável']];

function Choice({ name, legend, options, value, onChange }) {
  return (
    <fieldset className="choice">
      <legend className="choice__legend">{legend}</legend>
      <div className="choice__opts">
        {options.map(([v, l]) => (
          <label key={v} className={`opt opt--${v}`}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            <span>{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function ReportDialog({ open, point, onClose, onSubmit, onRepick }) {
  const ref = useRef(null);
  const [rain, setRain] = useState(null);
  const [water, setWater] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { d.showModal(); setErr(''); }
    if (!open && d.open) d.close();
  }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    if (!rain || !water) { setErr('Marque as duas respostas.'); return; }
    setBusy(true); setErr('');
    try { await onSubmit({ rain, water }); setRain(null); setWater(null); }
    catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="rep-title" onClose={onClose} onCancel={onClose}>
      <form onSubmit={submit} className="dialog__form">
        <div className="dialog__top">
          <span className="dialog__badge"><Icon name="report" size={30} /></span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" size={20} /></button>
        </div>
        <h2 id="rep-title" className="dialog__title">Como está a rua aí?</h2>
        <p className="dialog__lead">{point ? 'Ponto marcado no mapa.' : 'Nenhum ponto marcado.'} <button type="button" className="link" onClick={onRepick}>Mudar ponto</button></p>
        <Choice name="rain" legend="Está chovendo?" options={RAIN} value={rain} onChange={setRain} />
        <Choice name="water" legend="Água na rua" options={WATER} value={water} onChange={setWater} />
        <p className="fine">Aparece para todos na hora e some sozinho em 3 horas. Até 3 relatos a cada 15 min.</p>
        {err && <p className="note note--error" role="alert">{err}</p>}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy || !point}>{busy ? 'Enviando…' : 'Enviar relato'}</button>
      </form>
    </dialog>
  );
}
