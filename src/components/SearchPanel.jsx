import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import Icon from './Icon.jsx';

const TITLES = { to: 'Para onde?', from: 'De onde você sai?', home: 'Definir Casa', work: 'Definir Trabalho', new: 'Salvar um lugar' };

/** Busca em tela cheia (estilo "Para onde?"), combobox acessível com resultados em lista. */
export default function SearchPanel({ target, region, places, onChoose, onBack, onPickOnMap, onLocate }) {
  const id = useId();
  const listId = `${id}-list`;
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [state, setState] = useState('idle');
  const [err, setErr] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const ctrl = useRef(null);

  useEffect(() => { input.current?.focus(); }, [target]);
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) { setItems([]); setState('idle'); return; }
    const t = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setState('loading');
      try {
        const r = await api(`/api/geocode?region=${region}&q=${encodeURIComponent(text)}`, { signal: ctrl.current.signal });
        setItems(r.results); setActive(0); setState('ok');
      } catch (e) { if (e.name !== 'AbortError') { setErr(e.message); setState('error'); } }
    }, 300);
    return () => clearTimeout(t);
  }, [q, region]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && items[active]) { e.preventDefault(); onChoose(items[active]); }
    else if (e.key === 'Escape') onBack();
  };

  const quick = [
    places.home && target !== 'home' && { key: 'home', icon: 'home', title: 'Casa', subtitle: places.home.title, place: places.home },
    places.work && target !== 'work' && { key: 'work', icon: 'work', title: 'Trabalho', subtitle: places.work.title, place: places.work },
    ...(['to', 'from'].includes(target) ? places.saved.map((p) => ({ key: p.id, icon: 'star', title: p.title, subtitle: p.subtitle, place: p })) : []),
  ].filter(Boolean);

  return (
    <div className="search">
      <div className="search__bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Voltar"><Icon name="back" /></button>
        <label htmlFor={id} className="sr-only">{TITLES[target]}</label>
        <input
          ref={input}
          id={id}
          className="search__input"
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={items.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder={TITLES[target]}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
        />
        {q && <button type="button" className="icon-btn" onClick={() => { setQ(''); input.current?.focus(); }} aria-label="Limpar busca"><Icon name="close" size={20} /></button>}
      </div>

      {state === 'loading' && <p className="search__note" role="status">Buscando…</p>}
      {state === 'error' && <p className="search__note note--error" role="alert">{err}</p>}
      {state === 'ok' && !items.length && <p className="search__note" role="status">Nada encontrado em Santos. O mapa aberto não tem todos os comércios: tente o endereço com número ou escolha no mapa.</p>}

      <ul id={listId} role="listbox" className="rows" aria-label="Resultados">
        {items.map((it, i) => (
          <li key={it.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="row" onPointerDown={(e) => e.preventDefault()} onClick={() => onChoose(it)} onMouseEnter={() => setActive(i)}>
            <span className="row__icon"><Icon name={it.icon || 'pin'} /></span>
            <span className="row__text"><strong>{it.title}</strong><span>{[it.kind, it.subtitle].filter(Boolean).join(' · ')}</span>{it.note && <span className="row__note">Número não encontrado, vamos ao trecho da rua</span>}</span>
          </li>
        ))}
      </ul>

      {!items.length && (
        <ul className="rows">
          {onLocate && (
            <li><button type="button" className="row" onClick={onLocate}><span className="row__icon"><Icon name="locate" /></span><span className="row__text"><strong>Minha localização</strong><span>Usar o GPS do aparelho</span></span></button></li>
          )}
          <li><button type="button" className="row" onClick={onPickOnMap}><span className="row__icon"><Icon name="pin" /></span><span className="row__text"><strong>Escolher no mapa</strong><span>Toque no ponto exato</span></span></button></li>
          {quick.map((x) => (
            <li key={x.key}><button type="button" className="row" onClick={() => onChoose(x.place)}><span className="row__icon"><Icon name={x.icon} /></span><span className="row__text"><strong>{x.title}</strong><span>{x.subtitle}</span></span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
