/** Condição do tempo pelos códigos da OMM usados no Open-Meteo. */
export function condition(code, day = true) {
  if (code === 0) return ['clear', day ? 'Ensolarado' : 'Céu limpo'];
  if (code === 1) return ['clear', day ? 'Sol com poucas nuvens' : 'Poucas nuvens'];
  if (code === 2) return ['partly', 'Parcialmente nublado'];
  if (code === 3) return ['cloud', 'Nublado'];
  if (code === 45 || code === 48) return ['fog', 'Neblina'];
  if (code >= 51 && code <= 57) return ['drizzle', 'Garoa'];
  if (code === 61 || code === 80) return ['drizzle', 'Chuva fraca'];
  if (code === 65 || code === 82) return ['rain', 'Chuva forte'];
  if (code >= 95) return ['storm', 'Trovoadas'];
  return code == null ? ['cloud', 'Sem dado'] : ['rain', 'Chuva'];
}
