import { useEffect, useId, useRef, useState } from 'react';
import { km } from '../lib/format.js';
import { searchPlaces } from '../lib/geocode.js';
import Icon from './Icon.jsx';

const TITLES = { to: 'Para onde?', from: 'De onde você sai?', here: 'Onde você está agora?', home: 'Definir Casa', work: 'Definir Trabalho', new: 'Salvar um lugar' };

/** `onFound`: resultado da busca, a conferir no mapa; `onChoose`: lugar que a pessoa já usou. `onLocate` só vem na partida: "minha localização" não é destino. Busca em tela cheia (estilo "Para onde?"), combobox acessível com resultados em lista. */
export default function SearchPanel({ target, region, at, places, recents, onChoose, onFound, onBack, onPickOnMap, onLocate }) {
  const id = useId();
  const listId = `${id}-list`;
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [state, setState] = useState('idle');
  const [err, setErr] = useState('');
  const [asked, setAsked] = useState(null); // texto que a pessoa mandou buscar de novo
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const ctrl = useRef(null);
  const pasted = useRef(false); // endereço colado é um pedido, não uma sugestão enquanto digita: já vai com a busca reserva

  useEffect(() => { input.current?.focus(); }, [target]);
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) return;
    const t = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setState('loading');
      try {
        const r = await searchPlaces({ region, q: text, at, asked: asked?.q === q || pasted.current || /\b\d{5}-?\d{3}\b/.test(text), signal: ctrl.current.signal });
        setItems(r.results); setActive(0); setState(r.partial ? 'partial' : 'ok');
      } catch (e) { if (e.name !== 'AbortError') { setErr(e.message); setState('error'); } }
    }, 300);
    return () => clearTimeout(t);
  }, [q, region, at, asked]);

  const type = (text) => {
    setQ(text);
    if (text.trim().length < 3) { ctrl.current?.abort(); setItems([]); setState('idle'); }
  };

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && items[active]) { e.preventDefault(); onFound(items[active]); }
    else if (e.key === 'Enter' && q.trim().length > 2 && state !== 'ok') { e.preventDefault(); setAsked({ q }); }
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
          onChange={(e) => { pasted.current = e.nativeEvent.inputType === 'insertFromPaste'; type(e.target.value); }}
          onKeyDown={onKey}
        />
        {q && <button type="button" className="icon-btn" onClick={() => { type(''); input.current?.focus(); }} aria-label="Limpar busca"><Icon name="close" size={20} /></button>}
      </div>

      {state === 'loading' && <p className="search__note" role="status">Buscando…</p>}
      {state === 'error' && <div className="note note--error" role="alert"><p>{err}</p><button type="button" className="btn btn--soft" onClick={() => setAsked({ q })}>Buscar</button></div>}
      {state === 'ok' && !items.length && <p className="search__note" role="status">Nada encontrado no estado de São Paulo. As bases abertas não têm todas as empresas: tente o endereço com número ou escolha no mapa.</p>}

      <ul id={listId} role="listbox" className="rows" aria-label="Resultados">
        {items.map((it, i) => (
          <li key={it.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="row" onPointerDown={(e) => e.preventDefault()} onClick={() => onFound(it)} onMouseEnter={() => setActive(i)}>
            <span className="row__icon"><Icon name={it.icon || 'pin'} /></span>
            <span className="row__text"><strong>{it.title}</strong><span>{[it.km != null && km(Math.round(it.km * 1000)), it.kind, it.subtitle].filter(Boolean).join(' · ')}</span>{it.note && <span className="row__note">Número não encontrado, vamos ao trecho da rua</span>}</span>
          </li>
        ))}
      </ul>

      {state === 'partial' && <button type="button" className="btn btn--soft btn--block" onClick={() => setAsked({ q })}>Buscar também ruas e endereços</button>}

      {!items.length && (
        <ul className="rows">
          {onLocate && (
            <li><button type="button" className="row" onClick={onLocate}><span className="row__icon"><Icon name="locate" /></span><span className="row__text"><strong>Minha localização</strong><span>Usar a localização do aparelho</span></span></button></li>
          )}
          {onPickOnMap && <li><button type="button" className="row" onClick={onPickOnMap}><span className="row__icon"><Icon name="pin" /></span><span className="row__text"><strong>Escolher no mapa</strong><span>Toque no ponto exato</span></span></button></li>}
          {quick.map((x) => (
            <li key={x.key}><button type="button" className="row" onClick={() => onChoose(x.place)}><span className="row__icon"><Icon name={x.icon} /></span><span className="row__text"><strong>{x.title}</strong><span>{x.subtitle}</span></span></button></li>
          ))}
        </ul>
      )}
      {!items.length && q.trim().length < 3 && recents.length > 0 && (
        <section aria-labelledby={`${id}-rec`}>
          <h2 id={`${id}-rec`} className="search__h">Recentes</h2>
          <ul className="rows">
            {recents.map((p) => (
              <li key={p.title + p.subtitle}><button type="button" className="row" onClick={() => onChoose(p)}><span className="row__icon"><Icon name="clock" /></span><span className="row__text"><strong>{p.title}</strong><span>{p.subtitle}</span></span></button></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
