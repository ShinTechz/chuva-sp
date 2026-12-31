import { useEffect, useRef, useState } from 'react';
import AlarmLog from './AlarmLog.jsx';
import Icon from './Icon.jsx';
import Sources from './Sources.jsx';
import { ZoneKey } from './MapOverlays.jsx';
import { LAYERS } from '../lib/layers.js';
import { native } from '../lib/server.js';

function Switch({ icon, label, on, onChange }) {
  return <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => onChange(!on)}><Icon name={icon} size={22} /><span>{label}</span><i aria-hidden="true" /></button>;
}
function Choice({ label, value, options, onChange }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([v, ic, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} className="seg__opt" onClick={() => onChange(v)}><Icon name={ic} size={20} />{l}</button>)}
    </div>
  );
}

/** Configurações. Fontes e textos sobre o app ficam numa segunda página. <dialog> nativo = foco preso e Esc fecha. */
export default function SettingsDrawer({ open, onClose, theme, onTheme, prefs, onPrefs, places, onRemove, onAdd, onClearRecent, sources, live, log, here, onMoveHere, onForgetHere }) {
  const ref = useRef(null);
  const title = useRef(null);
  const [about, setAbout] = useState(false);
  const go = (v) => { setAbout(v); title.current?.focus(); };
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setAbout(false); d.showModal(); }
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
          {about && <button type="button" className="icon-btn" onClick={() => go(false)} aria-label="Voltar às configurações"><Icon name="back" /></button>}
          <h2 id="drawer-title" ref={title} tabIndex={-1} className="drawer__title">{about ? 'Dados e sobre' : <><Icon name="gear" size={26} />Configurações</>}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar menu"><Icon name="close" size={20} /></button>
        </div>

        {!about && <>
        {!native && <a className="btn btn--primary btn--block" href="/baixar"><Icon name="download" size={20} />Baixar o app para Android</a>}
        <section className="drawer__sec" aria-labelledby="d-tema">
          <h3 id="d-tema" className="drawer__h">Aparência</h3>
          <Choice label="Aparência" value={theme} options={[['claro', 'sun', 'Claro'], ['escuro', 'moon', 'Escuro'], ['auto', 'gear', 'Auto']]} onChange={onTheme} />
        </section>

        <section className="drawer__sec" aria-labelledby="d-mapa">
          <h3 id="d-mapa" className="drawer__h">Mostrar no mapa</h3>
          <div>{LAYERS.map((l) => <Switch key={l.id} icon={l.icon} label={l.label} on={!!prefs.layers[l.id]} onChange={(on) => onPrefs({ layers: { ...prefs.layers, [l.id]: on } })} />)}</div>
          <ZoneKey />
        </section>

        <section className="drawer__sec" aria-labelledby="d-rotas">
          <h3 id="d-rotas" className="drawer__h">Rotas</h3>
          <Switch icon="swap" label="Comparar até 3 rotas" on={prefs.compare} onChange={(compare) => onPrefs({ compare })} />
          <p className="fine">Mostra os outros caminhos no mapa, com tempo, chuva e alagamento de cada um.</p>
        </section>

        {log?.length > 0 && (
          <section className="drawer__sec" aria-labelledby="d-log">
            <h3 id="d-log" className="drawer__h">Histórico do despertador</h3>
            <AlarmLog log={log} />
          </section>
        )}

        <section className="drawer__sec" aria-labelledby="d-aqui">
          <h3 id="d-aqui" className="drawer__h">Minha localização</h3>
          <p className="fine">{here ? `Marcada em ${[here.title, here.subtitle].filter(Boolean).join(', ')}. Vale quando o aparelho não sabe a posição exata.` : 'Computador sem GPS nem Wi-Fi erra por quilômetros. Marque onde você está e o app passa a usar esse ponto.'}</p>
          <button type="button" className="btn btn--soft btn--block" onClick={onMoveHere}><Icon name="locate" size={20} />{here ? 'Mudar o ponto' : 'Marcar onde estou'}</button>
          {here && <button type="button" className="link" onClick={onForgetHere}>Apagar o ponto</button>}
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

        <section className="drawer__sec" aria-labelledby="d-rec">
          <h3 id="d-rec" className="drawer__h">Locais recentes</h3>
          <Switch icon="clock" label="Guardar o que eu pesquiso" on={prefs.recents} onChange={(recents) => { onPrefs({ recents }); if (!recents) onClearRecent(); }} />
          {places.recent.length > 0 && <button type="button" className="btn btn--soft btn--block" onClick={onClearRecent}><Icon name="trash" size={20} />Limpar {places.recent.length === 1 ? '1 local recente' : `${places.recent.length} locais recentes`}</button>}
        </section>

        <section className="drawer__sec">
          <button type="button" className="switch" onClick={() => go(true)}><Icon name="info" size={22} /><span>Dados e sobre</span><Icon name="chevron" size={20} className="is-next" /></button>
        </section>
        </>}

        {about && <>
        <section className="drawer__sec" aria-labelledby="d-fontes">
          <h3 id="d-fontes" className="drawer__h">De onde vêm os dados</h3>
          <Sources sources={sources} live={live} />
        </section>

        <section className="drawer__sec" aria-labelledby="d-sobre">
          <h3 id="d-sobre" className="drawer__h">Sobre</h3>
          <ul className="kinds">
            <li><strong>Medido</strong>: chuva dos pluviômetros e nível dos rios (CEMADEN, SP Águas, SABESP, SAISP e ANA), a cada 10 min, algumas de hora em hora. Não é ao vivo: cada número diz há quanto tempo foi atualizado.</li>
            <li><strong>Relato</strong>: o que alguém marcou na rua. Some em 3 horas.</li>
            <li><strong>Previsão</strong>: chuva por hora, temperatura, vento e maré, calculados pelos modelos do Open-Meteo. A temperatura de agora também vem do modelo, não de um termômetro. A previsão costuma errar o lugar e a força das pancadas de verão.</li>
            <li><strong>Chuva forte</strong>: 10 mm ou mais em uma hora, na classificação da Organização Meteorológica Mundial.</li>
            <li><strong>Zona de calor</strong>: sensação térmica por temperatura e umidade, nas faixas do serviço de meteorologia dos EUA (27°, 32° e 41°).</li>
            <li><strong>Registro de alagamento</strong>: lugar que já alagou (ocorrência ou notícia) ou que um órgão oficial mapeou como área de risco; cada ponto diz qual dos dois é. Vem do Serviço Geológico do Brasil, do Instituto Geológico, da Prefeitura de São Paulo ou de notícia, sempre com o link. O app não calcula se uma rua vai alagar.</li>
          </ul>
          <p className="fine">Nem toda cidade tem registro oficial aberto de alagamento, e não há posição de ônibus aberta. O tempo de carro diz quando conta o trânsito, que vem da TomTom. Horários de ônibus e metrô são os programados. Em emergência, ligue 199.</p>
        </section>
        </>}
      </div>
    </dialog>
  );
}
