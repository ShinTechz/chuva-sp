const GOOD_M = 30;

/**
 * Melhor posição em até `maxMs`: a primeira leitura do navegador costuma vir do Wi-Fi ou do IP
 * (margem de quilômetros); esperar alguns segundos dá tempo de o GPS responder.
 * Resolve { coords: [lon, lat], accuracy: metros }. `onRead` recebe a melhor margem até agora.
 */
export function locate(geo = navigator.geolocation, maxMs = 8000, onRead) {
  return new Promise((resolve, reject) => {
    if (!geo) { reject(new Error('sem gps')); return; }
    let best = null, id = null, done = false, late = false;
    // o prazo só vale com uma leitura em mãos: antes disso a pessoa pode estar lendo o pedido de permissão
    const timer = setTimeout(() => { late = true; if (best) finish(); }, maxMs);
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (id !== null) geo.clearWatch(id);
      if (best) resolve(best); else reject(err || new Error('tempo esgotado'));
    };
    const watch = (precise) => {
      id = geo.watchPosition((p) => {
        const { longitude, latitude, accuracy } = p.coords;
        if (!best || accuracy < best.accuracy) best = { coords: [+longitude.toFixed(6), +latitude.toFixed(6)], accuracy: Math.round(accuracy) };
        onRead?.(best.accuracy);
        if (late || best.accuracy <= GOOD_M) finish();
      }, (e) => {
        // sem GPS, alguns aparelhos falham no modo preciso e só respondem no comum (código 1 = permissão negada)
        if (precise && !best && e.code !== 1) { geo.clearWatch(id); watch(false); } else finish(e);
      }, { enableHighAccuracy: precise, timeout: 15_000, maximumAge: 0 });
    };
    watch(true);
    if (done) geo.clearWatch(id); // leitura respondida antes de o id existir
  });
}

/** O motivo da falha, com o que a pessoa pode fazer. */
export function locateError(e, secure = globalThis.isSecureContext) {
  if (secure === false) return 'O navegador só libera a localização em endereço https ou em localhost.';
  if (e?.code === 1) return 'A localização está bloqueada. Clique no ícone ao lado do endereço do site e permita. No Windows, confira também Configurações, Privacidade e segurança, Localização.';
  if (e?.code === 2) return 'O aparelho não conseguiu calcular sua posição. Confira se a localização do sistema está ligada.';
  return 'O aparelho demorou demais para responder.';
}

const KEY = 'chuva.here';
/** Ponto que a pessoa marcou como "estou aqui". Fica só neste aparelho. */
export const savedHere = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const saveHere = (place) => (place ? localStorage.setItem(KEY, JSON.stringify(place)) : localStorage.removeItem(KEY));

/**
 * Posição a usar: a do aparelho quando é boa; senão, o ponto marcado. Computador sem Wi-Fi nem GPS
 * só tem a estimativa pela internet, que pode cair em outra cidade: ela nunca vira ponto de partida.
 */
export async function whereAmI(read = locate, pin = savedHere()) {
  let timer;
  try {
    const p = await (pin ? Promise.race([read(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('demorou')), 4000); })]) : read());
    return isRough(p.accuracy) && pin ? { coords: pin.coords, accuracy: 0, pinned: true } : p;
  } catch (e) {
    if (pin) return { coords: pin.coords, accuracy: 0, pinned: true };
    throw e;
  } finally { clearTimeout(timer); }
}

/** Acima disso o ponto pode estar em outra rua: a interface avisa e oferece ajuste. */
export const isRough = (accuracy) => accuracy > 150;
