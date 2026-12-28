import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { clock } from '../lib/format.js';
import { native } from '../lib/server.js';

const KEY = 'chuva.alarm';
const DEFAULTS = { wake: '06:00', leave: '06:40', early: 10, mode: 'auto' };
const read = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return DEFAULTS; } };
const same = (a, b) => a && b && a.coords.join() === b.coords.join();

function PlaceField({ id, label, options, value, onChange }) {
  return (
    <div className="field"><label htmlFor={id}>{label}</label>
      <select id={id} value={options.findIndex((o) => same(o, value))} onChange={(e) => onChange(options[e.target.value])}>
        <option value={-1} disabled>Escolha</option>
        {options.map((o, i) => <option key={o.coords.join()} value={i}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Despertador que toca antes se chover no caminho. `trip` = rota aberta na tela, que já vem preenchida. */
export default function AlarmDialog({ alarm, places, here, trip, onClose }) {
  const ref = useRef(null);
  const [form, setForm] = useState(() => ({ ...read(), ...(trip.from && trip.to && trip) }));
  const [msg, setMsg] = useState(null); // { bad, text }
  const [busy, setBusy] = useState(false);
  const { refresh } = alarm;
  useEffect(() => { ref.current.showModal(); refresh(); }, [refresh]);

  const named = (p, label = p.title) => ({ title: p.title, coords: p.coords, label: label === p.title ? label : `${label} (${p.title})` });
  const options = [form.from, form.to].filter(Boolean).map((p) => named(p));
  for (const p of [places.home && named(places.home, 'Casa'), places.work && named(places.work, 'Trabalho'), here && named(here, 'Onde estou'), ...places.saved.map((x) => named(x)), ...places.recent.map((x) => named(x))]) {
    if (!p) continue;
    const i = options.findIndex((o) => same(o, p));
    if (i < 0) options.push(p); else if (options[i].label === options[i].title) options[i] = p;
  }
  const change = (part) => setForm((f) => ({ ...f, ...part }));
  const run = async (what, done) => {
    if (!form.from || !form.to || same(form.from, form.to)) { setMsg({ bad: true, text: 'Escolha de onde você sai e para onde vai.' }); return; }
    localStorage.setItem(KEY, JSON.stringify(form));
    setBusy(true); setMsg(null);
    try { setMsg({ text: done(await what(form)) }); } catch (e) { setMsg({ bad: true, text: e.message }); } finally { setBusy(false); }
  };
  const s = alarm.status;

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="alarm-title" onClose={onClose} onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="dialog__form" onSubmit={(e) => { e.preventDefault(); if (native) run(alarm.set, (a) => `Pronto. Toca às ${clock(a.wakeAt)}, ou às ${clock(a.earlyAt)} se chover no caminho.`); }}>
        <div className="dialog__top">
          <h2 id="alarm-title" className="dialog__title">Despertador da chuva</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" size={20} /></button>
        </div>
        <p className="dialog__lead">{native ? 'Pouco antes da hora, o celular confere a chuva e a rota. Se chover no caminho, ele acorda você mais cedo.' : 'O despertador de verdade funciona no app do celular. Aqui dá para testar, com esta aba aberta.'}</p>

        {s?.wakeAt && (
          <div className="note" role="status">
            <p><strong>{s.test ? 'Teste marcado' : 'Despertador ligado'}</strong><br />{s.test ? `Toca às ${clock(s.earlyAt)}, com uma chuva de mentira na rota para ${s.place}.` : `Toca às ${clock(s.wakeAt)}, ou às ${clock(s.earlyAt)} se chover no caminho para ${s.place}.`}</p>
            <button type="button" className="btn btn--soft" onClick={() => alarm.cancel().then(() => setMsg({ text: 'Despertador desligado.' }))}>Desligar</button>
          </div>
        )}
        {s?.muted && <p className="note note--warn" role="alert">O volume de alarme do celular está no zero. Aumente antes de dormir.</p>}
        {s?.fullScreen === false && <div className="note note--warn"><p>O Android não deixa o despertador acender a tela. O som toca do mesmo jeito.</p><button type="button" className="btn btn--soft" onClick={alarm.allowFullScreen}>Permitir</button></div>}

        {options.length < 2 && <p className="note">Pesquise ou salve pelo menos dois lugares no app. Eles aparecem aqui.</p>}
        <PlaceField id="al-from" label="Saio de" options={options} value={form.from} onChange={(from) => change({ from })} />
        <PlaceField id="al-to" label="Vou para" options={options} value={form.to} onChange={(to) => change({ to })} />
        <div className="field"><label htmlFor="al-mode">Vou</label>
          <select id="al-mode" value={form.mode} onChange={(e) => change({ mode: e.target.value })}><option value="auto">De carro</option><option value="pedestrian">A pé</option></select></div>
        {native && <div className="field__pair">
          <div className="field"><label htmlFor="al-wake">Acordar às</label><input id="al-wake" type="time" required value={form.wake} onChange={(e) => change({ wake: e.target.value })} /></div>
          <div className="field"><label htmlFor="al-leave">Sair às</label><input id="al-leave" type="time" required value={form.leave} onChange={(e) => change({ leave: e.target.value })} /></div>
        </div>}
        {native && <div className="field"><label htmlFor="al-early">Se chover, acordar antes</label>
          <select id="al-early" value={form.early} onChange={(e) => change({ early: Number(e.target.value) })}>{[5, 10, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} minutos</option>)}</select>
          <p className="fine">Você escolhe os minutos porque nenhuma fonte aberta diz quanto a chuva atrasa o trânsito.</p></div>}

        {msg && <p className={msg.bad ? 'note note--error' : 'note'} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
        {native && <button type="submit" className="btn btn--primary btn--block" disabled={busy}><Icon name="clock" size={20} />Ligar despertador</button>}
        <button type="button" className={`btn btn--block ${native ? 'btn--soft' : 'btn--primary'}`} disabled={busy} onClick={() => run(alarm.test, (a) => `Sorteado: ${a.minutes} min. O alerta falso toca às ${clock(a.earlyAt)}.${native ? ' Pode bloquear o celular.' : ' Deixe esta aba aberta.'}`)}>Testar com alerta falso</button>
        <p className="fine">O teste sorteia de 1 a 59 minutos e finge chuva forte no caminho. A rota é recalculada de verdade.{native && ' Ligar o teste troca o despertador marcado. O PC com o Chuva SP precisa ficar ligado, sem suspender, e na mesma rede Wi-Fi. Se ele não responder, o celular toca no horário mais cedo.'}</p>
        {s?.last && <p className="fine">Último toque: {clock(s.last.at)}. {s.last.title}.</p>}
      </form>
    </dialog>
  );
}
