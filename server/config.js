// Configuração global do backend. Tudo que é específico de cidade fica em regions/.
export const config = {
  port: Number(process.env.PORT || 8787),
  trustProxy: process.env.TRUST_PROXY === '1',
  userAgent: 'chuva-santos-mvp/0.1 (projeto de portfolio; uso local)',
  ttl: {
    forecast: 15 * 60_000, // Open-Meteo atualiza o modelo de hora em hora
    tide: 60 * 60_000,
    gauges: 5 * 60_000, // CEMADEN publica a cada 10 min
    radar: 5 * 60_000,
    rainGrid: 15 * 60_000,
    geocode: 24 * 60 * 60_000,
    route: 5 * 60_000,
  },
  refreshEveryMs: 5 * 60_000,
  reports: {
    ttlMs: 3 * 60 * 60_000, // relato expira em 3 h
    maxPerDevice: 3, // por janela
    maxPerIp: 10,
    maxVotesPerIp: 30,
    windowMs: 15 * 60_000,
    minIntervalMs: 60_000,
  },
  routing: {
    valhalla: process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de',
    maxExtraRatio: 0.5, // desvio aceitável: até +50% do tempo...
    maxExtraMinutes: 12, // ...ou até 12 min a mais, o que for maior
    maxExcludePerimeterM: 9500, // limite do Valhalla público (FOSSGIS) para exclude_polygons
  },
};
