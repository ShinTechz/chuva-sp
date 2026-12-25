import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

const NUMS = [
  ['199', 'Defesa Civil', 'Alagamento, deslizamento, risco'],
  ['193', 'Bombeiros', 'Resgate e pessoas ilhadas'],
  ['192', 'SAMU', 'Emergência médica'],
  ['190', 'Polícia Militar', 'Segurança'],
];

/** SOS simples: ligar para emergência e compartilhar a localização, sem conta. */
export default function SosDialog({ open, onClose, getLocation }) {
  const ref = useRef(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { setMsg(''); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);

  const share = async () => {
    setMsg('Obtendo localização…');
    try {
      const [lon, lat] = await getLocation();
      const url = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`;
      const text = 'Preciso de ajuda. Minha localização:';
      if (navigator.share) { await navigator.share({ title: 'SOS', text, url }); setMsg('Localização compartilhada.'); }
      else { await navigator.clipboard.writeText(`${text} ${url}`); setMsg('Link da localização copiado. Cole numa conversa.'); }
    } catch (e) {
      setMsg(e?.name === 'AbortError' ? '' : 'Não foi possível obter a localização. Ligue e diga o endereço.');
    }
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="sos-title" onClose={onClose} onCancel={onClose}>
      <div className="dialog__form">
        <div className="dialog__top">
          <span className="dialog__badge dialog__badge--sos"><Icon name="sos" size={30} /></span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" size={20} /></button>
        </div>
        <h2 id="sos-title" className="dialog__title">Precisa de ajuda?</h2>
        <p className="dialog__lead">Em risco por alagamento, saia da água e procure um lugar alto. Depois ligue.</p>
        <ul className="sos">
          {NUMS.map(([n, who, what]) => (
            <li key={n}><a className="sos__call" href={`tel:${n}`}><span className="sos__num">{n}</span><span className="row__text"><strong>{who}</strong><span>{what}</span></span><Icon name="phone" size={22} /></a></li>
          ))}
        </ul>
        <button type="button" className="btn btn--primary btn--block" onClick={share}><Icon name="share" size={20} />Compartilhar minha localização</button>
        {msg && <p className="fine" role="status">{msg}</p>}
        <p className="fine">Alertas da Defesa Civil por SMS: envie seu CEP para 40199.</p>
      </div>
    </dialog>
  );
}
