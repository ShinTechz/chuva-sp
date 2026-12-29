import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import Wheel from './Wheel.jsx';
import { TEST_MIN } from '../lib/alarm.js';
import { clock } from '../lib/format.js';
import { native } from '../lib/server.js';

const MODE = { auto: ['car', 'De carro'], transit: ['bus', 'De ônibus e metrô'], pedestrian: ['walk', 'A pé'] };
const AUTOSTART = 'chuva.autostart';

/** O que o Android ou o fabricante ainda segura. Só aparece o que falta liberar. */
function Allow({ status, open }) {
  // o celular não conta ao app se o início automático está ligado: vale o toque da pessoa, até um alarme falhar
  const [auto, setAuto] = useState(() => !!localStorage.getItem(AUTOSTART));
  const todo = [
    !status.battery && ['battery', 'Rodar sem economia de bateria'],
    status.fullScreen === false && ['fullScreen', 'Acender a tela ao tocar'],
    status.autostart && (!auto || status.missedAt) && ['autostart', 'Ligar o início automático'],
    status.xiaomi && (!auto || status.missedAt) && ['lockScreen', 'Mostrar na tela de bloqueio e abrir em segundo plano'],
  ].filter(Boolean);
  if (!todo.length) return null;
  const go = (what) => { if (what === 'autostart') { localStorage.setItem(AUTOSTART, '1'); setAuto(true); } open(what); };
  return (
    <div className="note note--warn allow">
      <p><strong>Falta liberar para tocar com o app fechado</strong></p>
      {todo.map(([what, text]) => <button key={what} type="button" className="btn btn--soft btn--block" onClick={() => go(what)}>{text}<Icon name="chevron" size={20} className="is-next" /></button>)}
    </div>
  );
}

/** Agendar viagem: a rota já foi escolhida, falta a hora de acordar. Com despertador ligado, mostra o que está marcado. */
export default function PlanDialog({ alarm, trip, onClose }) {
  const ref = useRef(null);
  const [wake, setWake] = useState(trip.wake || '06:00');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false); // mudar a hora de um despertador ligado
  const { refresh, status: s } = alarm;
  useLayoutEffect(() => { ref.current.showModal(); }, []); // antes dos efeitos da roleta: fechada, ela não tem altura para rolar
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (what) => {
    setBusy(true); setError('');
    try { await what({ ...trip, wake }); setEdit(false); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const [icon, by] = MODE[trip.mode];
  // o despertador ligado é de outra viagem: esta tela é para marcar a nova no lugar dele
  const other = s?.wakeAt && s.place !== trip.to.title;
  const done = s?.wakeAt && !edit && !other;
  const early = s && Math.round((s.wakeAt - s.ringAt) / 60_000);

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="plan-title" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog__form">
        <div className="dialog__top">
          <h2 id="plan-title" className="dialog__title">{done ? (s.test ? 'Teste marcado' : 'Viagem agendada') : 'Agendar viagem'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" size={20} /></button>
        </div>
        <p className="plan__trip"><Icon name={icon} size={24} /><span>{by}, de <b>{trip.from.title}</b> para <b>{trip.to.title}</b></span></p>
        {s?.missedAt && <div className="note note--error" role="alert"><p><strong>O despertador das {clock(s.missedAt)} não tocou.</strong> O celular impediu o app de rodar fechado. Libere os itens abaixo e teste de novo.</p></div>}

        {done ? (
          <>
            <div className="plan__done" role="status">
              <svg viewBox="0 0 52 52" width="64" height="64" aria-hidden="true"><circle cx="26" cy="26" r="24" pathLength="1" /><path d="M15 27l8 8 15-17" pathLength="1" /></svg>
              <strong>{clock(s.ringAt)}</strong>
              <p>{s.test ? (native ? 'Pode fechar o app e bloquear o celular.' : 'Deixe esta aba aberta.')
                : early > 0 ? `Adiantado ${early} min por causa da chuva. O horário era ${clock(s.wakeAt)}.`
                : s.minutes > 0 ? `Se chover, a melhor rota leva ${s.minutes} min a mais, e o despertador toca às ${clock(s.wakeAt - s.minutes * 60_000)}.`
                : 'Antes de tocar, o app confere a chuva e adianta o despertador se a rota ficar mais longa.'}</p>
            </div>
            {native && <Allow status={s} open={alarm.openSettings} />}
            <button type="button" className="btn btn--primary btn--block" onClick={onClose}>Pronto</button>
            <div className="field__pair">
              {!s.test && <button type="button" className="btn btn--soft" onClick={() => setEdit(true)}>Mudar a hora</button>}
              <button type="button" className="btn btn--soft" disabled={busy} onClick={() => run(alarm.cancel)}>Desligar</button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h3 className="plan__h">Que horas você quer acordar?</h3>
              <Wheel label="Horário do despertador" value={wake} onChange={setWake} />
            </div>
            <p className="plan__rain"><Icon name="rain" size={24} /><span>Se a chuva deixar a rota mais longa, o despertador toca antes, pela diferença. O trânsito não entra na conta.</span></p>
            {other && <p className="fine">Já existe um despertador para {s.place}. Ligar este troca um pelo outro.</p>}
            {error && <p className="note note--error" role="alert">{error}</p>}
            {native ? <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => run(alarm.set)}><Icon name="clock" size={20} />{busy ? 'Calculando a rota…' : `Acordar às ${wake}`}</button>
              : <a className="btn btn--primary btn--block" href="/baixar">Baixar o app para agendar</a>}
            <button type="button" className="link plan__test" disabled={busy} onClick={() => run(alarm.test)}>{busy ? 'Calculando a rota…' : `Testar: tocar em ${TEST_MIN} min com chuva de mentira`}</button>
            {native && s?.missedAt && <Allow status={s} open={alarm.openSettings} />}
          </>
        )}
      </div>
    </dialog>
  );
}
