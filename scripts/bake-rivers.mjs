// Cotas oficiais dos rios (atenção, alerta, emergência e transbordamento) das estações do SP Águas.
// Só entram estações com cota de transbordamento e com as outras em ordem: cota solta pode ser de captação, não de cheia.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = 'https://cth.daee.sp.gov.br/sibh/api/v2';
const get = async (p) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${API}/${p}`, { headers: { 'user-agent': 'chuva-app/0.1' }, signal: AbortSignal.timeout(45_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { if (i === 2) throw e; }
  }
};
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return n > 0 ? n : null; };

export function levelsOf(parameters = []) {
  const v = Object.assign({}, ...parameters.map((p) => p.values));
  const all = ['attention', 'alert', 'emergency', 'extravasation'].map((k) => num(v[k]));
  const known = all.filter((x) => x !== null);
  if (all[3] === null || known.some((x, i) => i && x <= known[i - 1])) return null;
  return all;
}

/** A cota serve se, na maioria dos últimos 30 dias, o rio ficou abaixo dela e a menos de 15 m do transbordamento. Senão o zero da régua é outro. */
export function plausible(cota, dailyLevels) {
  const v = dailyLevels.filter(Number.isFinite).sort((a, b) => a - b), mid = v[v.length >> 1];
  return v.length >= 10 && mid < Math.min(...cota.filter((x) => x !== null)) && cota[3] - mid < 1500;
}

/** Tira as cotas que não combinam com o nível medido em cada estação. */
export async function trusted(cotas) {
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const ids = Object.keys(cotas), out = {};
  const groups = Array.from({ length: Math.ceil(ids.length / 5) }, (_, i) => ids.slice(i * 5, i * 5 + 5));
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (groups.length) {
      const g = groups.pop();
      const { measurements } = await get(`measurements?${g.map((id) => `station_prefix_ids[]=${id}`).join('&')}&start_date=${day(-30)}&end_date=${day(1)}&group_type=day`);
      for (const id of g) if (plausible(cotas[id], measurements.filter((m) => m.station_prefix_id === id).map((m) => m.value))) out[id] = cotas[id];
    }
  }));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { measurements } = await get('measurements/now?station_type_id=1&hours=24');
  const ids = [...new Set(measurements.map((m) => m.station_prefix_id))], out = {};
  let failed = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (ids.length) {
      const id = ids.pop();
      const s = await get(`stations/${id}`).catch(() => { failed++; return null; });
      const l = s && levelsOf(s.parameters);
      if (l) out[id] = l;
    }
  }));
  if (failed > 20) throw new Error(`${failed} estações não responderam: arquivo antigo mantido`);
  const good = await trusted(out);
  writeFileSync(new URL('../server/regions/sp/cotas.json', import.meta.url), JSON.stringify(good));
  console.log(`${Object.keys(good).length} rios com cota confiável, de ${Object.keys(out).length} (${failed} falhas)`);
}
