import { defineConfig, createLogger } from 'vite';
import react from '@vitejs/plugin-react';

const API = `http://localhost:${process.env.PORT || 8787}`;

// Quando uma aba fecha ou recarrega no meio de uma mensagem do WebSocket, o proxy do Vite
// tenta escrever num socket que o navegador já fechou e registra "ws proxy error: ECONNABORTED".
// É esperado e inofensivo (o cliente reconecta sozinho); só esses casos são silenciados.
const logger = createLogger();
const logError = logger.error.bind(logger);
const CLOSED = /ECONNABORTED|ECONNRESET|EPIPE/;
logger.error = (msg, opts) => {
  if (/ws proxy (socket )?error/.test(msg) && CLOSED.test(`${opts?.error?.code || ''} ${msg}`)) return;
  logError(msg, opts);
};

export default defineConfig({
  plugins: [react()],
  customLogger: logger,
  server: {
    port: 5174, // o portfólio usa a 5173
    strictPort: true,
    proxy: {
      '/api': API,
      '/chuva-sp.apk': API,
      '/ws': { target: API.replace('http', 'ws'), ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1400 },
});
