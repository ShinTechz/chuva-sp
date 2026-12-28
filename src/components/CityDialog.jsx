import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';

const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Troca de cidade: os 645 municípios de SP, com filtro. */
export default function CityDialog({ open, cities, current, onPick, onLocate, onClose }) {
  const ref = useRef(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { setQ(''); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);
  const found = useMemo(() => {
    const k = fold(q.trim());
    if (!k) return cities;
    return cities.filter((c) => fold(c.name).includes(k)).sort((a, b) => Number(fold(b.name).startsWith(k)) - Number(fold(a.name).startsWith(k)));
  }, [q, cities]);

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="city-title" onClose={onClose} onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="dialog__form" onSubmit={(e) => { e.preventDefault(); if (q.trim() && found[0]) onPick(found[0].id); }}>
        <div className="dialog__top">
          <h2 id="city-title" className="dialog__title">Qual cidade?</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" size={20} /></button>
        </div>
        <button type="button" className="btn btn--soft btn--block" onClick={onLocate}><Icon name="locate" size={20} />Usar minha localização</button>
        <div className="search__bar">
          <label htmlFor="city-q" className="sr-only">Buscar cidade</label>
          <input id="city-q" className="search__input city__input" autoComplete="off" placeholder="Buscar município de SP" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <ul className="rows city__list" aria-label="Cidades">
          {found.map((c) => (
            <li key={c.id}><button type="button" className="row" aria-current={c.id === current || undefined} onClick={() => onPick(c.id)}><span className="row__text"><strong>{c.name}</strong></span>{c.id === current && <Icon name="check" size={20} />}</button></li>
          ))}
        </ul>
        {!found.length && <p className="search__note" role="status">Nenhum município de SP com esse nome.</p>}
      </form>
    </dialog>
  );
}
