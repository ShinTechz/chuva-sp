import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import AlarmLog from './AlarmLog.jsx';
import Collapse from './Collapse.jsx';
import Icon from './Icon.jsx';
import Wheel from './Wheel.jsx';
import { TEST_MIN } from '../lib/alarm.js';
import { clock, minutes } from '../lib/format.js';
import { native } from '../lib/server.js';

const MODE = { auto: ['car', 'De carro'], transit: ['bus', 'De ônibus e metrô'], pedestrian: ['walk', 'A pé'] };
const KINDS = [['arrive', 'Hora de chegar'], ['wake', 'Hora de acordar']];
const PREP = [0, 15, 30, 45, 60, 90, 120];
const dayOf = (at) => (new Date(at).toDateString() === new Date().toDateString() ? 'hoje' : 'amanhã');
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

/** Os horários com a previsão de agora, recalculados quando a pessoa muda algo. `plan` null e sem erro = calculando. */
function useEstimate(alarm, trip, active) {
  const [turn, setTurn] = useState(0);
  const [got, setGot] = useState({});
  const { estimate } = alarm;
  const key = JSON.stringify([trip.kind, trip.wake, trip.arrive, trip.prep, turn]);
  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      estimate(trip, false, ctrl.signal).then((plan) => { const now = Date.now(); setGot({ key, plan, late: plan.ringAt < now + 60_000, gone: plan.ringAt + plan.prep * 60_000 < now }); }, (e) => { if (!ctrl.signal.aborted) setGot({ key, error: e.message }); });
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [key, active]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...(got.key === key ? got : {}), retry: () => setTurn((n) => n + 1) };
}

/** Acordar, sair e chegar, com o motivo. */
function Times({ plan: p, late, gone }) {
  const leave = p.ringAt + p.prep * 60_000;
  if (late) return <p className="note note--warn" role="status">{!gone ? `Não dá mais tempo de acordar antes: saia até ${clock(leave)} para chegar às ${clock(p.by)}.` : `Saindo agora, você chega depois das ${clock(p.by)}. Escolha outro horário.`}</p>;
  return (
    <div className="times" role="status">
      <dl>
        <div><dt>Acordar {dayOf(p.ringAt)}</dt><dd>{clock(p.ringAt)}</dd></div>
        {p.by > 0 && <><div><dt>Sair até</dt><dd>{clock(leave)}</dd></div><div><dt>Chegar</dt><dd>{clock(p.by)}</dd></div></>}
      </dl>
      <p><strong>{p.title}.</strong> {p.minutes > 0 ? `Já conta ${p.minutes} min a mais por causa da chuva.` : `Rota de ${minutes(p.base * 60)}, ${p.traffic ? 'com o trânsito previsto para o horário' : 'sem contar o trânsito'}.`}</p>
    </div>
  );
}

/** Agendar viagem: a rota já foi escolhida, falta a hora de chegar ou de acordar. Com despertador ligado, mostra o que está marcado. */
export default function PlanDialog({ alarm, trip, onClose }) {
  const ref = useRef(null);
  const [kind, setKind] = useState(trip.kind || 'arrive');
  const [wake, setWake] = useState(trip.wake || '06:00');
  const [arrive, setArrive] = useState(trip.arrive || '08:00');
  const [prep, setPrep] = useState(trip.prep ?? 45);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false); // mudar a hora de um despertador ligado
  const { refresh, status: s } = alarm;
  useLayoutEffect(() => { ref.current.showModal(); }, []); // antes dos efeitos da roleta: fechada, ela não tem altura para rolar
  useEffect(() => { refresh(); }, [refresh]);

  const run = async (what) => {
    setBusy(true); setError('');
    try { await what(); setEdit(false); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const [icon, by] = MODE[trip.mode];
  // o despertador ligado é de outra viagem: esta tela é para marcar a nova no lugar dele
  const other = s?.wakeAt && s.place !== trip.to.title;
  const done = s?.wakeAt && !edit && !other;
  const early = s && Math.round((s.wakeAt - s.ringAt) / 60_000);
  const next = { ...trip, kind, wake, arrive, prep };
  const est = useEstimate(alarm, next, !done);
  const { late } = est;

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
                : `${s.by ? `Saia até ${clock(s.ringAt + s.prep * 60_000)} para chegar às ${clock(s.by)}. ` : ''}${early > 0 ? `Adiantado ${early} min por causa da chuva. Se ela parar, volta para ${clock(s.wakeAt)}.` : 'Se a chuva for atrasar a viagem, o despertador toca antes.'}`}</p>
            </div>
            {!s.test && native && <p className="plan__rain"><Icon name="rain" size={24} /><span>Confiro a previsão a partir de 4 horas antes. Quando o horário muda, chega uma notificação sem som.</span></p>}
            {s.log?.length > 0 && <Collapse title="Histórico" summary={s.log[0].title} icon={<Icon name="clock" size={26} />}><AlarmLog log={s.log} /></Collapse>}
            {native && <Allow status={s} open={alarm.openSettings} />}
            <button type="button" className="btn btn--primary btn--block" onClick={onClose}>Pronto</button>
            <div className="field__pair">
              {!s.test && <button type="button" className="btn btn--soft" onClick={() => setEdit(true)}>Mudar a hora</button>}
              <button type="button" className="btn btn--soft" disabled={busy} onClick={() => run(alarm.cancel)}>Desligar</button>
            </div>
          </>
        ) : (
          <>
            <div className="seg" role="radiogroup" aria-label="Agendar por" onKeyDown={(e) => { if (/^Arrow/.test(e.key) && e.target.role === 'radio') { e.preventDefault(); setKind(kind === 'arrive' ? 'wake' : 'arrive'); (e.target.nextSibling || e.target.previousSibling).focus(); } }}>
              {KINDS.map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={kind === k} tabIndex={kind === k ? 0 : -1} className="seg__opt" onClick={() => setKind(k)}>{label}</button>)}
            </div>
            <div>
              <h3 className="plan__h">{kind === 'arrive' ? 'Que horas você quer estar lá?' : 'Que horas você quer acordar?'}</h3>
              {kind === 'arrive' ? <Wheel key="arrive" label="Horário de chegada" value={arrive} onChange={setArrive} /> : <Wheel key="wake" label="Horário do despertador" value={wake} onChange={setWake} />}
            </div>
            {kind === 'arrive' && (
              <div className="field plan__prep"><label htmlFor="plan-prep">Tempo entre acordar e sair</label>
                <select id="plan-prep" value={prep} onChange={(e) => setPrep(+e.target.value)}>{PREP.map((m) => <option key={m} value={m}>{m ? minutes(m * 60) : 'Nenhum'}</option>)}</select></div>
            )}
            {est.plan ? <Times plan={est.plan} late={late} gone={est.gone} /> : est.error ? <div className="note note--error" role="alert"><p>{est.error}</p><button type="button" className="btn btn--soft" onClick={est.retry}>Tentar de novo</button></div>
              : <p className="times times--wait" role="status">Calculando com a previsão…</p>}
            <p className="fine">Se a chuva {est.plan?.traffic && 'ou o trânsito '}mudar até a hora, o despertador muda junto. Acidente não dá para prever.</p>
            {other && <p className="fine">Já existe um despertador para {s.place}. Ligar este troca um pelo outro.</p>}
            {error && <p className="note note--error" role="alert">{error}</p>}
            {native ? <button type="button" className="btn btn--primary btn--block" disabled={busy || !est.plan || late} onClick={() => run(() => alarm.set(next, est.plan))}><Icon name="clock" size={20} />{busy ? 'Agendando…' : est.plan && !late ? `Agendar para ${clock(est.plan.ringAt)}` : 'Agendar'}</button>
              : <a className="btn btn--primary btn--block" href="/baixar">Baixar o app para agendar</a>}
            <button type="button" className="link plan__test" disabled={busy} onClick={() => run(() => alarm.test(next))}>{busy ? 'Calculando a rota…' : `Testar: tocar em ${TEST_MIN} min com chuva de mentira`}</button>
            {native && s?.missedAt && <Allow status={s} open={alarm.openSettings} />}
          </>
        )}
      </div>
    </dialog>
  );
}
