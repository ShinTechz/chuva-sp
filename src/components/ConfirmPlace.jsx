import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';

const ASK = { from: ['Você sai daqui?', 'Sair daqui'], to: ['É para cá que você vai?', 'Ir para cá'], here: ['Você está aqui?', 'Estou aqui'], home: ['Sua casa é aqui?', 'Salvar casa'], work: ['Seu trabalho é aqui?', 'Salvar trabalho'], new: ['É este o lugar?', 'Salvar lugar'] };

/** Endereço achado na busca, já com o pino no mapa: a pessoa confere antes de valer. Tocar no mapa muda o ponto. */
export default function ConfirmPlace({ place, target, onYes, onBack }) {
  const [title, yes] = ASK[target];
  const ok = useRef(null);
  useEffect(() => { ok.current.focus({ preventScroll: true }); }, []);
  return (
    <section className="gobar confirm" aria-labelledby="confirm-t">
      <h2 id="confirm-t">{title}</h2>
      <div className="confirm__place" role="status"><Icon name={place.icon || 'pin'} size={26} /><p><strong>{place.title}</strong>{place.subtitle && <span>{place.subtitle}</span>}</p></div>
      {place.note && <p className="note note--warn">{place.note}</p>}
      <p className="fine">Não é o ponto certo? Toque no lugar certo do mapa.</p>
      <div className="gobar__btns">
        <button type="button" className="btn btn--soft" onClick={onBack}>Buscar outro</button>
        <button ref={ok} type="button" className="btn btn--primary" onClick={onYes}><Icon name="check" size={22} />{yes}</button>
      </div>
    </section>
  );
}
