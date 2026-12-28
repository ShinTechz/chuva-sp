import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';

/** Bipes até alguém parar. Devolve a função que para. */
function beep() {
  const ctx = new AudioContext();
  const one = () => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.25;
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.35);
  };
  one();
  const t = setInterval(one, 800);
  return () => { clearInterval(t); ctx.close(); };
}

/** O teste tocando no navegador. No celular quem mostra o alarme é a tela em Java (AlarmActivity). */
export default function AlarmRinging({ ring, onStop }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); return beep(); }, []);
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="ring-title" onClose={onStop}>
      <div className="dialog__form" role="alert">
        <span className="dialog__badge"><Icon name="rain" size={36} /></span>
        <h2 id="ring-title" className="dialog__title">{ring.title}</h2>
        <p className="dialog__lead">Rota para {ring.place}. {ring.text}</p>
        <button type="button" className="btn btn--primary btn--block" onClick={onStop}>Parar</button>
      </div>
    </dialog>
  );
}
