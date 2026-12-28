/**
 * Dois modelos no mesmo pedido: tudo vem do "best match" do Open-Meteo, menos a chance de chuva, que vem do ICON (DWD, serviço alemão).
 * Contra os pluviômetros da capital (set a nov de 2026), quando o best match dizia 60 a 80% choveu em 20% das horas; no ICON, em 44%.
 * Medido em docs/TESTE-COM-O-PASSADO.md.
 */
export const MODELS = '&models=best_match,icon_seamless';

/** Junta os dois modelos num bloco só, com os nomes de sempre. Onde o ICON não chega (dias à frente), fica o best match. */
export function mergeModels(block) {
  if (!block) return block;
  const out = {};
  for (const [k, v] of Object.entries(block)) if (!k.endsWith('_icon_seamless')) out[k.replace(/_best_match$/, '')] = v;
  const icon = block.precipitation_probability_icon_seamless;
  if (icon) out.precipitation_probability = icon.map((v, i) => v ?? out.precipitation_probability?.[i] ?? null);
  return out;
}
