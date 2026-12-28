/** Dica por cima do mapa enquanto a pessoa marca um ponto. */
export default function PickHint({ pick, onHere, onCancel }) {
  return (
    <div className="pick-hint" role="status">
      <span>{pick === 'report' ? 'Toque onde está a água.' : pick === 'here' ? 'Aproxime e toque onde você está agora.' : 'Toque no mapa para marcar o ponto.'}</span>
      {pick === 'report' && <button type="button" className="link" onClick={onHere}>Usar minha localização</button>}
      <button type="button" className="link" onClick={onCancel}>Cancelar</button>
    </div>
  );
}
