import Icon from './Icon.jsx';

/** Menu e, fora da rota, a frase da cidade. `title` só aparece no celular; `parts` são os pedaços da segunda linha. */
export default function TopBar({ live, title, parts, status, onMenu }) {
  return (
    <div className="topbar">
      <button type="button" className="fab fab--menu" onClick={onMenu} aria-label="Menu e configurações" aria-haspopup="dialog"><Icon name="menu" size={28} /><span>Menu</span></button>
      {status && (
        <div className="status" role="status">
          {live !== 'conectado' && <span className={`status__live status__live--${live}`} aria-hidden="true" />}
          <span>
            {title && <strong>{title}</strong>}
            <span className="status__sub">{[parts[0], live !== 'conectado' && (live === 'conectando' ? 'Conectando' : 'Reconectando'), parts[1]].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
      )}
    </div>
  );
}
