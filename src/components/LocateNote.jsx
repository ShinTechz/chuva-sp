import Icon from './Icon.jsx';
import { km } from '../lib/format.js';

/** Em que pé está a busca da posição: pedido de permissão, procura, margem ruim ou erro, sempre com uma saída. */
export default function LocateNote({ loc, onRetry, onType, onMap }) {
  const { phase, margin, text, quiet } = loc;
  if (phase === 'off') return <button type="button" className="here-row" onClick={onRetry}><Icon name="locate" size={22} /><span>O app não sabe onde você está</span><strong>Localizar</strong></button>;
  if (phase === 'rough' && quiet) return <button type="button" className="here-row" onClick={onType}><Icon name="locate" size={22} /><span>Localização com margem de {km(margin)}</span><strong>Corrigir</strong></button>;
  if (phase === 'ask' || phase === 'searching') {
    return (
      <div className="note locating" role="status">
        <Icon name="locate" size={24} className="is-turning" />
        <p>{phase === 'ask' ? <><strong>Permita a localização</strong><br />O navegador abriu um pedido no alto da janela.</> : <><strong>Procurando sua localização…</strong>{margin && <><br />Margem até agora: {km(margin)}</>}</>}</p>
      </div>
    );
  }
  return (
    <div className="note note--warn" role="alert">
      <p>{phase === 'rough' ? <><strong>Só chegamos a {km(margin)} de você</strong><br />É o melhor que este aparelho informa, o que é comum em computador sem Wi-Fi nem GPS. Marque o ponto exato uma vez e o app lembra.</> : <><strong>Não achamos sua localização</strong><br />{text}</>}</p>
      <div className="note__row">
        <button type="button" className="btn btn--primary" onClick={onType}><Icon name="search" size={20} />Digitar endereço</button>
        <button type="button" className="btn btn--soft" onClick={onMap}><Icon name="pin" size={20} />Marcar no mapa</button>
        <button type="button" className="btn btn--soft" onClick={onRetry}>Tentar de novo</button>
      </div>
    </div>
  );
}
