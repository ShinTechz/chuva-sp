import { useCallback, useState } from 'react';
import { api } from './api.js';
import { isRough, locate, locateError, saveHere, savedHere, whereAmI } from './locate.js';

export const regionAt = async (coords) => (await api(`/api/region?at=${coords.join(',')}`)).region;
/** Nome do lugar num ponto (mapa ou GPS), ou null sem resposta. */
export const nameAt = async (coords, regionId) => {
  try { return (await api(`/api/reverse?region=${regionId}&at=${coords.join(',')}`, { timeoutMs: 7000 })).place; } catch { return null; }
};

/** Onde a pessoa está: pelo aparelho, ou pelo ponto que ela marcou (`here`). */
export function useLocation() {
  const [loc, setLoc] = useState(null); // busca da posição: { phase: off | ask | searching | rough | error, margin, text, quiet }
  const [me, setMe] = useState(null);
  const [here, setHere] = useState(savedHere);

  const getLocation = useCallback(async (quiet = false) => {
    let perm = null;
    try { perm = await navigator.permissions.query({ name: 'geolocation' }); } catch { /* navegador sem essa consulta */ }
    setLoc({ phase: perm?.state === 'prompt' ? 'ask' : 'searching' });
    const answered = () => setLoc((l) => (l?.phase === 'ask' ? { phase: 'searching' } : l));
    perm?.addEventListener('change', answered);
    try {
      const p = await whereAmI(() => locate(undefined, undefined, (margin) => setLoc({ phase: 'searching', margin })));
      setMe(p);
      setLoc(isRough(p.accuracy) ? { phase: 'rough', margin: p.accuracy, quiet } : null);
      return p;
    } catch (e) {
      setLoc(quiet ? { phase: 'off' } : { phase: 'error', text: locateError(e) });
      throw e;
    } finally { perm?.removeEventListener('change', answered); }
  }, []);

  /** Posição confiável e a cidade dela. Erro com `shown`: o painel já explica a falha (LocateNote), sem repetir no aviso flutuante. */
  const myPlace = async (quiet) => {
    let p;
    try { p = await getLocation(quiet); } catch (e) { throw Object.assign(new Error(locateError(e)), { shown: true }); }
    if (isRough(p.accuracy)) throw Object.assign(new Error('Localização imprecisa.'), { shown: true });
    return { place: { title: 'Minha localização', ...p }, city: await regionAt(p.coords) }; // fora do estado: erro com a mensagem do servidor
  };
  const pin = ({ title, subtitle, coords }) => {
    const p = { title, subtitle, coords };
    saveHere(p); setHere(p); setLoc(null); setMe({ coords, accuracy: 0, pinned: true });
  };
  const forget = () => { saveHere(null); setHere(null); setMe(null); };

  // a previsão do cartão é a do ponto da pessoa, quando ele é confiável
  const at = (me && !isRough(me.accuracy) ? me : here)?.coords?.join(',') || '';
  return { loc, setLoc, me, here, at, myPlace, pin, forget };
}
