import Icon from './Icon.jsx';

/** Espera da rota: um carro (ou pessoa) percorre o caminho enquanto o servidor calcula. */
export default function RouteSearching({ mode }) {
  return (
    <div className="seeking" role="status">
      <div className="seeking__track" aria-hidden="true">
        <span className="seeking__line" />
        <span className="seeking__end" />
        <span className="seeking__end seeking__end--to" />
        <span className="seeking__move"><Icon name={{ pedestrian: 'walk', transit: 'bus' }[mode] || 'car'} size={26} /></span>
      </div>
      <strong>Procurando o melhor caminho</strong>
      <span className="fine">{mode === 'transit' ? 'Comparando horários, chuva e pontos de alagamento.' : 'Comparando as ruas com a chuva e os pontos de alagamento.'}</span>
    </div>
  );
}
