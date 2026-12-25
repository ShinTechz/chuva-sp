import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const readJson = (f, fallback) => (existsSync(join(here, f)) ? JSON.parse(readFileSync(join(here, f), 'utf8')) : fallback);

/**
 * Região = tudo que é específico de uma cidade. Para adicionar outra cidade de SP,
 * copie esta pasta, troque coordenadas, códigos IBGE e pontos, e registre em regions/index.js.
 */
export default {
  id: 'santos',
  name: 'Santos',
  uf: 'SP',
  ibge: 3548500,
  timezone: 'America/Sao_Paulo',
  center: [-46.3336, -23.9608],
  zoom: 12.8,
  // Área insular + Zona Noroeste (a área continental fica fora do MVP)
  bbox: [-46.42, -24.01, -46.26, -23.9],
  // Zonas com previsão própria (Open-Meteo aceita várias coordenadas numa chamada)
  zones: [
    { id: 'orla', name: 'Orla', coords: [-46.33, -23.972] },
    { id: 'centro', name: 'Centro e estuário', coords: [-46.326, -23.94] },
    { id: 'noroeste', name: 'Zona Noroeste', coords: [-46.36, -23.935] },
  ],
  // malha da grade de chuva (colunas x linhas sobre o bbox)
  rainGrid: { cols: 7, rows: 5 },
  tide: {
    coords: [-46.3, -23.99], // ponto marinho na entrada do canal do porto
    // Maré "alta" = acima deste quantil da série dos próximos dias
    highQuantile: 0.75,
  },
  cemaden: {
    uf: 'SP',
    // Santos + vizinhos imediatos: chuva medida ao redor também conta
    ibge: [3548500, 3551009, 3518701, 3513504],
    staleAfterMin: 90,
  },
  floodPoints: readJson('flood-points.json', []),
  // Geometria das ruas de cada ponto, gerada por `npm run bake:streets`
  floodStreets: readJson('flood-streets.json', {}),
  stations: readJson('stations.json', {}),
  layers: {
    theft: {
      available: false,
      label: 'Zonas de risco de furto',
      note: 'Baseadas em dados da SSP-SP, podem estar desatualizados.',
    },
  },
};
