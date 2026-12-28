import { Capacitor, registerPlugin } from '@capacitor/core';

/** Estamos dentro do app Android? No navegador a API fica no mesmo endereço da página. */
export const native = Capacitor.isNativePlatform();
export const serverUrl = () => (native ? import.meta.env.VITE_SERVER : '');
/** Versão, atualização, voz e tela acesa: feito em Java, em DevicePlugin.java. */
export const Device = registerPlugin('Device');
