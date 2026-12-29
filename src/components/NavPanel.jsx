import Icon from './Icon.jsx';
import { clock, km, minutes } from '../lib/format.js';

// código da manobra do Valhalla -> para onde a seta aponta, em graus
const TURN = { 9: 45, 10: 90, 11: 135, 12: 180, 13: 180, 14: -135, 15: -90, 16: -45, 18: 45, 19: -45, 20: 45, 21: -45, 23: 30, 24: -30, 37: 30, 38: -30 };
const near = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : km(Math.round(m)));

function Sign({ type }) {
  if (type === 'ride' || type === 'off') return <Icon name="bus" size={44} />;
  if (type === 'walk') return <Icon name="walk" size={44} />;
  if (type >= 4 && type <= 6) return <Icon name="pin" size={44} />;
  if (type === 26 || type === 27) return <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true"><path d="M12 21v-5M12 16a5 5 0 1 1 5-5M17 11l-2.6-2M17 11l2.4-2.3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true" style={{ transform: `rotate(${TURN[type] || 0}deg)` }}><path d="M12 20V5M12 5l-5.5 5.5M12 5l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/** Tela da navegação: a manobra em cima, a chegada embaixo. `nav` vem de useNavigation. */
export default function NavPanel({ nav }) {
  const { trip, now, busy, error } = nav;
  const step = now?.step || trip.route.steps[0];
  return (
    <>
      <section className="nav-top" aria-label="Próxima manobra">
        {now?.arrived ? <><Sign type={4} /><p><strong>Você chegou</strong><span>{trip.to.title}</span></p></>
          : busy ? <><Icon name="swap" size={44} className="is-turning" /><p role="status"><strong>Recalculando</strong><span>Você saiu da rota</span></p></>
          : <><Sign type={step.type} /><p key={step.text}><strong>{now ? near(now.toNext) : 'Buscando o GPS'}</strong><span>{step.text}</span>{now?.away && <span>Você está fora do trajeto.</span>}</p></>}
      </section>
      {error && <p className="nav-error note note--error" role="alert">{error}</p>}
      <section className="nav-bottom" aria-label="Chegada">
        {!nav.follow && <button type="button" className="pill-btn nav-center" onClick={nav.center}><Icon name="locate" />Centralizar</button>}
        <p>{now?.arrived ? <strong>Fim do percurso</strong> : <>
          <strong>{trip.route.arriveAt || (now ? clock(now.eta) : minutes(trip.route.durationS))}</strong>
          <span>{trip.route.arriveAt ? 'chegada pelo horário programado' : `${now ? `${minutes(now.leftS)} · ${km(Math.round(now.left))} · ` : ''}sem contar o trânsito`}</span></>}
        </p>
        <button type="button" className="btn btn--soft" onClick={nav.toggleVoice} aria-pressed={nav.voice}>{nav.voice ? 'Voz ligada' : 'Voz desligada'}</button>
        <button type="button" className="btn btn--primary" onClick={nav.stop}>{now?.arrived ? 'Fechar' : 'Sair'}</button>
      </section>
    </>
  );
}
