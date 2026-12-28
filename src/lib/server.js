import { Capacitor } from '@capacitor/core';

const KEY = 'chuva.server';
/** Estamos dentro do app Android? No navegador a API fica no mesmo endereço da página. */
export const native = Capacitor.isNativePlatform();
/** Onde está a API: vazio no navegador; no app, o endereço do PC (o que a pessoa digitou ou o da montagem). */
export const serverUrl = () => (native ? localStorage.getItem(KEY) || import.meta.env.VITE_SERVER || '' : '');
/** Rede de casa: só ali aceitamos http sem s, porque o pedido leva a origem e o destino da pessoa. */
const HOME = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+$|\.local$/i;
/** "192.168.0.10" vira "http://192.168.0.10:8787"; fora da rede de casa, só https. */
export const tidyServer = (text) => {
  const m = /^(?:(https?):\/\/)?([\w.-]+)(?::(\d+))?\/*$/i.exec(text.trim());
  return m && (m[1]?.toLowerCase() === 'https' || HOME.test(m[2])) ? `${(m[1] || 'http').toLowerCase()}://${m[2]}${m[3] ? `:${m[3]}` : m[1]?.toLowerCase() === 'https' ? '' : ':8787'}` : null;
};
export const saveServer = (url) => localStorage.setItem(KEY, url);
