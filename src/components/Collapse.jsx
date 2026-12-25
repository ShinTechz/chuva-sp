import { useId, useState } from 'react';
import Icon from './Icon.jsx';

/** Bloco recolhível: título + resumo sempre visíveis, conteúdo só quando a pessoa abre. */
export default function Collapse({ title, summary, icon, tone, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className={`fold ${open ? 'is-open' : ''} ${tone ? `fold--${tone}` : ''}`}>
      <h2 className="fold__h">
        <button type="button" className="fold__head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {icon && <span className="fold__icon">{icon}</span>}
          <span className="fold__text">
            <span className="fold__title">{title}</span>
            {summary && <span className="fold__sum">{summary}</span>}
          </span>
          <Icon name="chevron" size={22} className="fold__chev" />
        </button>
      </h2>
      <div className="fold__body" id={id}>
        <div className="fold__inner">{children}</div>
      </div>
    </section>
  );
}
