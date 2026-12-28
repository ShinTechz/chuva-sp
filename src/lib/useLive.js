import { useEffect, useRef, useState } from 'react';
import { serverUrl } from './server.js';

/**
 * WebSocket com reconexão exponencial. Entrega eventos ao callback e expõe o estado da conexão.
 */
export function useLive(regionId, onMessage) {
  const [state, setState] = useState('conectando');
  const cb = useRef(onMessage);
  useEffect(() => { cb.current = onMessage; });

  useEffect(() => {
    let ws, timer, attempt = 0, closed = false;
    const connect = () => {
      ws = new WebSocket(`${(serverUrl() || location.origin).replace(/^http/, 'ws')}/ws?region=${regionId}`);
      ws.onopen = () => { attempt = 0; setState('conectado'); };
      ws.onmessage = (e) => { try { cb.current(JSON.parse(e.data)); } catch { /* mensagem malformada: ignora */ } };
      ws.onclose = () => {
        if (closed) return;
        setState('reconectando');
        timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempt++));
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => { closed = true; clearTimeout(timer); ws?.close(); };
  }, [regionId]);

  return state;
}
