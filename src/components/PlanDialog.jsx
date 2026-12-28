import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { TravelMode } from './RouteView.jsx';
import SearchPanel from './SearchPanel.jsx';
import Wheel from './Wheel.jsx';
import { TEST_MIN } from '../lib/alarm.js';
import { clock } from '../lib/format.js';
import { native } from '../lib/server.js';

const KEY = 'chuva.plan';
const read = () => { try { return { wake: '06:00', mode: 'auto', ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { wake: '06:00', mode: 'auto' }; } };
const early = (n) => (n > 0 ? `${n} min` : null);

/** O que o Android ou o fabricante ainda segura. Só aparece o que falta liberar. */
function Allow({ status, open }) {
  const todo = [
    !status.battery && ['battery', 'Deixar rodar sem economia de bateria'],
    status.fullScreen === false && ['fullScreen', 'Deixar acender a tela'],
    status.autostart && ['autostart', 'Ligar o início automático do Chuva SP'],
    status.xiaomi && ['lockScreen', 'Permitir "Mostrar na tela de bloqueio" e "Abrir janelas em segundo plano"'],
  ].filter(Boolean);
  if (!todo.length) return null;
  return (
    <div className="note note--warn">
      <p><strong>Para tocar com o app fechado</strong></p>
      {todo.map(([what, text]) => <button key={what} type="button" className="btn btn--soft btn--block" onClick={() => open(what)}>{text}</button>)}
      {status.autostart && <p className="fine">O celular não conta ao app se o início automático já está ligado, por isso esse botão continua aqui.</p>}
    </div>
  );
}

/** Plano de viagem: de onde, para onde, como e a que horas acordar. O app adianta o despertador se a chuva mudar a rota. */
export default function PlanDialog({ alarm, places, region, at, trip, onMyPlace, onRecent, onClose }) {
  const ref = useRef(null);
  const [form, setForm] = useState(() => ({ ...read(), ...(trip.from && trip.to && trip) }));
  const [target, setTarget] = useState(null); // 'from' | 'to' enquanto escolhe um lugar
  const [msg, setMsg] = useState(null); // { bad, text }
  const [busy, setBusy] = useState('');
  const { refresh } = alarm;
  useLayoutEffect(() => { ref.current.showModal(); }, []); // antes dos efeitos da roleta: fechada, ela não tem altura para rolar
  useEffect(() => { refresh(); }, [refresh]);

  const change = (part) => { setForm((f) => ({ ...f, ...part })); setMsg(null); };
  const choose = (place) => { change({ [target]: { title: place.title, subtitle: place.subtitle, coords: place.coords } }); onRecent(place); setTarget(null); };
  const useMine = async () => {
    setBusy('Buscando sua localização…'); setTarget(null);
    try { change({ from: await onMyPlace() }); } catch { setMsg({ bad: true, text: 'Não deu para saber sua posição exata. Digite o endereço de onde você sai.' }); } finally { setBusy(''); }
  };
  const run = async (what, done) => {
    if (!form.from || !form.to) { setMsg({ bad: true, text: 'Escolha de onde você sai e para onde vai.' }); return; }
    if (form.from.coords.join() === form.to.coords.join()) { setMsg({ bad: true, text: 'A partida e o destino são o mesmo lugar.' }); return; }
    localStorage.setItem(KEY, JSON.stringify(form));
    setBusy('Calculando a rota…'); setMsg(null);
    try { setMsg({ text: done(await what(form)) }); } catch (e) { setMsg({ bad: true, text: e.message }); } finally { setBusy(''); }
  };
  const save = (e) => {
    e.preventDefault();
    if (native) run(alarm.set, (a) => (a.minutes ? `Toca às ${clock(a.wakeAt)}. Se chover, a melhor rota leva ${a.minutes} min a mais e ele toca às ${clock(a.wakeAt - a.minutes * 60_000)}.` : `Toca às ${clock(a.wakeAt)}. Pelo que sabemos hoje, a chuva não muda sua melhor rota; ele confere de novo antes de tocar.`));
  };
  const test = () => run(alarm.test, (a) => `Toca às ${clock(a.ringAt)}${early(a.minutes) ? `, ${a.minutes} min antes do horário de mentira` : ''}.${native ? ' Pode fechar o app e bloquear o celular.' : ' Deixe esta aba aberta.'}`);
  const s = alarm.status;

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="plan-title" onClose={onClose} onCancel={(e) => { if (target) { e.preventDefault(); setTarget(null); } }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {target ? (
        <div className="dialog__form dialog__form--tall">
          <h2 id="plan-title" className="sr-only">Plano de viagem</h2>
          <SearchPanel target={target} region={region} at={at} places={places} recents={places.recent} onChoose={choose} onBack={() => setTarget(null)} onLocate={target === 'from' ? useMine : null} />
        </div>
      ) : (
        <form className="dialog__form" onSubmit={save}>
          <div className="dialog__top">
            <h2 id="plan-title" className="dialog__title">Plano de viagem</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" size={20} /></button>
          </div>

          {s?.missedAt && <div className="note note--error" role="alert"><p><strong>O despertador das {clock(s.missedAt)} não tocou.</strong> O celular impediu o app de rodar fechado. Libere os itens abaixo e teste de novo.</p></div>}
          {s?.wakeAt && (
            <div className="note" role="status">
              <p><strong>{s.test ? `Teste: toca às ${clock(s.ringAt)}` : `Ligado: toca às ${clock(s.ringAt)}`}</strong><br />Rota para {s.place}{!s.test && s.ringAt < s.wakeAt ? `. Adiantado ${Math.round((s.wakeAt - s.ringAt) / 60_000)} min por causa da chuva` : ''}.</p>
              <button type="button" className="btn btn--soft" onClick={() => alarm.cancel().then(() => setMsg({ text: 'Despertador desligado.' }))}>Desligar</button>
            </div>
          )}

          <div className="ends">
            {[['from', 'dot', 'De onde você sai?'], ['to', 'pin', 'Para onde?']].map(([k, ic, empty]) => (
              <button key={k} type="button" className={`route-head__field ${form[k] ? '' : 'is-empty'}`} onClick={() => setTarget(k)} aria-label={`${k === 'from' ? 'Partida' : 'Destino'}: ${form[k]?.title || 'escolher'}`}><Icon name={ic} size={20} /><span>{form[k]?.title || empty}</span></button>
            ))}
          </div>
          <TravelMode mode={form.mode} onMode={(mode) => change({ mode })} />
          <div>
            <h3 className="plan__h">Acordar às</h3>
            <Wheel label="Horário do despertador" value={form.wake} onChange={(wake) => change({ wake })} />
          </div>
          <p className="fine">Antes de tocar, o app confere a chuva das 2 horas seguintes. Se a melhor rota ficar mais longa, ele adianta o despertador pela diferença. Não conta o trânsito, porque não há dado aberto.</p>

          {busy && <p className="note" role="status">{busy}</p>}
          {msg && <p className={msg.bad ? 'note note--error' : 'note'} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
          {native ? <button type="submit" className="btn btn--primary btn--block" disabled={!!busy}><Icon name="clock" size={20} />Ligar despertador</button> : <p className="note">O despertador toca no app do celular. Aqui dá para testar.</p>}
          <button type="button" className={`btn btn--block ${native ? 'btn--soft' : 'btn--primary'}`} disabled={!!busy} onClick={test}>Testar: tocar em {TEST_MIN} min</button>
          <p className="fine">O teste finge chuva forte no caminho.{native && s?.wakeAt && !s.test ? ' Ele troca o despertador ligado.' : ''}</p>
          {native && s && <Allow status={s} open={alarm.openSettings} />}
          {s?.last && <p className="fine">Último toque: {clock(s.last.at)}. {s.last.title}.</p>}
        </form>
      )}
    </dialog>
  );
}
