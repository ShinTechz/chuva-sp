// Comércios e serviços: um ícone por tipo. Os dados vêm de /api/poi, já sem o que está há muito tempo sem edição.
// `d` é desenhado em branco numa caixa de 24 x 24 (images.js).
export const POI = {
  restaurante: { label: 'Restaurante', color: '#D9620D', d: 'M7.5 4v4.5a2.5 2.5 0 0 0 5 0V4M10 4v16M17 20V4c-2.4 1.6-2.6 6-1.8 9H17' },
  cafe: { label: 'Café ou sorvete', color: '#B8671C', d: 'M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.5h1.5a2 2 0 0 1 0 4.5H16M8.5 4v2M12.5 4v2' },
  bar: { label: 'Bar', color: '#C2571A', d: 'M5 5h14l-7 8zM12 13v6.5M8 19.5h8' },
  padaria: { label: 'Padaria', color: '#B8671C', d: 'M5 11a3.5 3.5 0 0 1 3-5h8a3.5 3.5 0 0 1 3 5v7H5zM10 10v4M14 10v4' },
  mercado: { label: 'Mercado', color: '#1F6FD1', d: 'M3 5h3l2 9.5h9L19 8H7M9 19h.01M16 19h.01' },
  loja: { label: 'Loja', color: '#3A63D8', d: 'M6 8.5h12l1 11H5zM9 8.5V8a3 3 0 0 1 6 0v.5' },
  beleza: { label: 'Beleza', color: '#B8408F', d: 'M8.5 8.5L19 19M8.5 15.5L19 5M8.6 6.5a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0M8.6 17.5a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0' },
  farmacia: { label: 'Farmácia', color: '#C8324E', d: 'M12 5v14M5 12h14' },
  saude: { label: 'Saúde', color: '#C8324E', d: 'M8 5v14M16 5v14M8 12h8' },
  banco: { label: 'Banco', color: '#4A5FA8', d: 'M4 9l8-4.5L20 9zM6.5 11.5v5M12 11.5v5M17.5 11.5v5M4 19.5h16' },
  posto: { label: 'Posto de combustível', color: '#5A6B78', d: 'M5.5 19.5V5h8v14.5zM5.5 10h8M13.5 12H16v4a1.6 1.6 0 0 0 3.2 0V9L17 6.5' },
  hotel: { label: 'Hospedagem', color: '#A2489B', d: 'M4 6v13M4 15.5h16V19M20 15.5V13a3 3 0 0 0-3-3h-6.5v5.5M7.3 12h.01' },
  escola: { label: 'Ensino', color: '#7A5C3E', d: 'M2.5 9.5L12 5l9.5 4.5L12 14zM6.5 11.5V16c2.5 2.3 8.5 2.3 11 0v-4.5' },
  igreja: { label: 'Templo religioso', color: '#6A6F8C', d: 'M12 4v16M7 9.5h10' },
  parque: { label: 'Parque ou praça', color: '#2E8B57', d: 'M12 20.5V13M12 4a5 5 0 0 1 4.5 9h-9A5 5 0 0 1 12 4z' },
  lazer: { label: 'Cultura e lazer', color: '#158A8A', d: 'M12 4.5l2.3 4.7 5.1.7-3.7 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1-3.7-3.6 5.1-.7z' },
  servico: { label: 'Serviço público', color: '#5A6B78', d: 'M12 11.5v6.5M12 7h.01' },
};

/** Tiles do zoom 13 que cobrem a área visível. */
export function tilesIn([w, s, e, n], z = 13) {
  const k = 2 ** z;
  const X = (lon) => Math.floor(((lon + 180) / 360) * k);
  const Y = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * k);
  const out = [];
  for (let x = X(w); x <= X(e); x++) for (let y = Y(n); y <= Y(s); y++) out.push(`${x}/${y}`);
  return out;
}

export const POI_ZOOM = 14.5;
export const poiLayer = (t) => ({
  id: 'poi', type: 'symbol', source: 'poi', minzoom: POI_ZOOM,
  layout: {
    'icon-image': ['concat', 'poi-', ['get', 'kind']],
    'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8,
    'text-variable-anchor': ['top', 'left', 'right'], 'text-radial-offset': 1.1, 'text-optional': true, 'icon-padding': 3,
  },
  paint: { 'text-color': t.label, 'text-halo-color': t.halo, 'text-halo-width': 1.6 },
});
