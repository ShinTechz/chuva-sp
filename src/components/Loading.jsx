import Icon from './Icon.jsx';
import { useTheme } from '../lib/places.js';

/** Abertura do app: o esqueleto da tela, um carro na chuva e o porquê da demora. O aviso só entra depois de 3 segundos. */
export default function Loading() {
  const [theme] = useTheme();
  return (
    <main className="boot" data-theme={theme} aria-busy="true">
      <div className="boot__map" aria-hidden="true">
        <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice"><path d="M-10 120H410M-10 260H410M-10 400H410M80-10V510M210-10V510M330-10V510M-10 40L410 470" /><path className="boot__route" d="M80 400V260H210V120H330" pathLength="1" /></svg>
        <span className="skel boot__top" />
      </div>
      <section className="boot__sheet">
        <div className="boot__scene" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => <i key={i} style={{ left: `${8 + i * 10.5}%`, animationDelay: `${(i * 37) % 90}0ms` }} />)}
          <span className="boot__car"><Icon name="car" size={44} /></span>
          <span className="boot__road" />
        </div>
        <div role="status">
          <h1>Preparando seu mapa</h1>
          <p className="late">Este é um projeto de portfólio em servidor gratuito. Quando fica sem uso, ele dorme e pode levar até 1 minuto para acordar.</p>
        </div>
        <div className="boot__bar" aria-hidden="true"><span /></div>
        <div className="boot__skel" aria-hidden="true"><span className="skel skel--title" /><span className="skel skel--strip" /></div>
      </section>
    </main>
  );
}
