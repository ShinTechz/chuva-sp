import { fileURLToPath } from 'node:url';

// Configuração global do backend. Tudo que é específico de cidade fica em regions/.
export const config = {
  port: Number(process.env.PORT || 8787),
  dataDir: process.env.CHUVA_DATA || fileURLToPath(new URL('./data', import.meta.url)),
  trustProxy: process.env.TRUST_PROXY === '1', // na hospedagem: o IP de quem chama vem num cabeçalho do proxy
  offline: process.env.CHUVA_OFFLINE === '1', // testes: sobe a API sem buscar nada fora sozinha
  userAgent: 'chuva-sp/1.0 (+https://github.com/ShinTechz/chuva-sp)',
  tomtomKey: process.env.TOMTOM_KEY || '', // sem a chave, os tempos são de rua livre e a tela diz isso
  ttl: {
    forecast: 30 * 60_000, // Open-Meteo atualiza o modelo de hora em hora
    tide: 60 * 60_000,
    live: 110_000, // as estações enviam de 10 em 10 min; consultar a cada 2 min mostra a leitura logo que ela sai
    gaugesDay: 10 * 60_000,
    alerts: 10 * 60_000,
    rainGrid: 60 * 60_000,
    stateGrid: 60 * 60_000, // ~270 pontos por consulta: de hora em hora cabe no limite gratuito do Open-Meteo
    geocode: 24 * 60 * 60_000,
    route: 5 * 60_000,
  },
  refreshEveryMs: 5 * 60_000,
  liveEveryMs: 2 * 60_000,
  recordEveryMs: 5 * 60_000, // as estações medem de 10 em 10 min: nenhuma leitura passa em branco no histórico
  reports: {
    ttlMs: 3 * 60 * 60_000, // relato expira em 3 h
    maxPerDevice: 3, // por janela
    maxPerIp: 10,
    maxVotesPerIp: 20,
    windowMs: 15 * 60_000,
    minIntervalMs: 60_000,
  },
  transit: 'https://api.transitous.org/api/v5',
  routing: {
    valhalla: process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de',
    maxExtraRatio: 0.5, // desvio aceitável: até +50% do tempo...
    maxExtraMinutes: 12, // ...ou até 12 min a mais, o que for maior
    maxExcludePerimeterM: 9500, // limite do Valhalla público (FOSSGIS) para exclude_polygons
    maxExcludeVertices: 100,
  },
};
