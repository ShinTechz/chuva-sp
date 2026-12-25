import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';
import Sources from './Sources.jsx';

/** Menu lateral: tema, lugares salvos e de onde vêm os dados. <dialog> nativo = foco preso e Esc fecha. */
export default function SettingsDrawer({ open, onClose, theme, onTheme, places, onRemove, onAdd, sources, live }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const saved = [
    places.home && { key: 'home', icon: 'home', title: 'Casa', sub: places.home.title },
    places.work && { key: 'work', icon: 'work', title: 'Trabalho', sub: places.work.title },
    ...places.saved.map((p) => ({ key: p.id, icon: 'star', title: p.title, sub: p.subtitle })),
  ].filter(Boolean);
  return (
    <dialog ref={ref} className="drawer" aria-labelledby="drawer-title" onClose={onClose} onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="drawer__in">
        <div className="drawer__top">
          <h2 id="drawer-title" className="drawer__title"><Icon name="gear" size={26} />Configurações</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar menu"><Icon name="close" size={20} /></button>
        </div>

        <section className="drawer__sec" aria-labelledby="d-tema">
          <h3 id="d-tema" className="drawer__h">Aparência</h3>
          <div className="seg" role="radiogroup" aria-labelledby="d-tema">
            {[['claro', 'sun', 'Claro'], ['escuro', 'moon', 'Escuro']].map(([v, ic, l]) => (
              <button key={v} type="button" role="radio" aria-checked={theme === v} className="seg__opt" onClick={() => onTheme(v)}><Icon name={ic} size={22} />{l}</button>
            ))}
          </div>
        </section>

        <section className="drawer__sec" aria-labelledby="d-lugares">
          <h3 id="d-lugares" className="drawer__h">Lugares salvos</h3>
          {saved.length ? (
            <ul className="rows">
              {saved.map((x) => (
                <li key={x.key} className="row row--static"><span className="row__icon"><Icon name={x.icon} /></span><span className="row__text"><strong>{x.title}</strong><span>{x.sub}</span></span>
                  <button type="button" className="icon-btn" onClick={() => onRemove(x.key)} aria-label={`Apagar ${x.title}`}><Icon name="trash" size={20} /></button></li>
              ))}
            </ul>
          ) : <p className="fine">Nenhum lugar salvo ainda.</p>}
          <button type="button" className="btn btn--soft btn--block" onClick={onAdd}><Icon name="plus" size={20} />Adicionar lugar</button>
          <p className="fine">Ficam só neste aparelho, sem conta.</p>
        </section>

        <section className="drawer__sec" aria-labelledby="d-fontes">
          <h3 id="d-fontes" className="drawer__h">De onde vêm os dados</h3>
          <Sources sources={sources} live={live} />
        </section>

        <section className="drawer__sec" aria-labelledby="d-sobre">
          <h3 id="d-sobre" className="drawer__h">Sobre</h3>
          <ul className="kinds">
            <li><strong>Medido</strong>: chuva dos pluviômetros do CEMADEN e relatos de quem está na rua.</li>
            <li><strong>Previsão</strong>: chuva por hora, sensação térmica, temperatura e maré (modelos do Open-Meteo).</li>
            <li><strong>Estimativa nossa</strong>: "pode alagar". Junta a previsão com a maré nos pontos que já alagaram segundo notícias. Não é calibrada com histórico.</li>
          </ul>
          <p className="fine">Não existe lista oficial aberta de ruas que alagam em Santos nem trânsito ao vivo aberto. Em emergência, ligue 199.</p>
        </section>
      </div>
    </dialog>
  );
}
