import { fetchJson } from '../lib/http.js';
import { searchUrl, parseSearch, reverseUrl, parseReverse } from '../../shared/photon.js';

// Busca e endereço reverso pelo Photon (Komoot), sobre o OpenStreetMap. Sem chave.
// Limite: uso justo do servidor público (sem número fixo; não martelar). Por isso a busca
// tem debounce no cliente e cache de 24 h no servidor.

export async function geocode(region, q) {
  return parseSearch(await fetchJson('Photon', searchUrl(region, q), { timeoutMs: 8000, retries: 1 }), region, q);
}

/** Nome do lugar num ponto do mapa ou do GPS. */
export async function reverse(region, at) {
  return parseReverse(await fetchJson('Photon', reverseUrl(at), { timeoutMs: 6000, retries: 1 }));
}
