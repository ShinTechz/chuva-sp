import Icon from './Icon.jsx';
import { minutes } from '../lib/format.js';

/** Rota escolhida: o próximo passo. `route` é a opção marcada nos cartões. */
export default function GoBar({ route, onGo, onSchedule }) {
  const by = route.legs ? route.legs.filter((l) => !l.walk).map((l) => l.name).join(' + ') : route.via;
  return (
    <section className="gobar" aria-label="Rota escolhida">
      <p key={by + route.durationS}><strong>{minutes(route.durationS)}</strong>{by && <span>por {by}</span>}</p>
      <div className="gobar__btns">
        <button type="button" className="btn btn--primary" onClick={onGo}><Icon name="locate" size={24} /><span>Seguir agora<small>Navegar no mapa</small></span></button>
        <button type="button" className="btn btn--accent" onClick={onSchedule}><Icon name="clock" size={24} /><span>Agendar viagem<small>Com despertador</small></span></button>
      </div>
    </section>
  );
}
