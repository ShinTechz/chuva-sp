import maplibregl from 'maplibre-gl';
import { RAIN_LABEL, WATER_LABEL, historyText, relTime, riskShort, updated } from '../lib/format.js';
import { POI } from './poi.js';
import { HEAT_ZONE, RAIN_ZONE, sampleField, zoneLevel } from './zoneField.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STATUS = { alagado: 'Alagado agora, por relato', risco: 'Já alagou e tem chuva forte', normal: 'Já alagou, sem chuva forte' };

/**
 * Cartões que abrem ao tocar no mapa. `data()` devolve os dados na tela, `on` tem vote, go e choice.
 * Com `picking` o toque marca um ponto, então nenhum cartão abre. Devolve a função que desliga tudo.
 */
export function attachPopups(map, { data, on, picking }) {
  const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '280px', className: 'chuva-popup', offset: 14 });
  const html = {
    'hazard-points': (p) => {
      const h = (data().hazards || []).find((x) => x.id === p.id);
      if (!h) return '';
      const hist = historyText(h.evidence);
      const src = h.evidence?.[0];
      return `<span class="pp-tag pp-tag--${h.status}">${h.status === 'normal' && h.poly ? 'Área de risco, sem chuva forte' : STATUS[h.status]}</span><strong>${esc(h.name)}</strong><span>${esc(h.detail)}, ${esc(h.neighborhood)}</span>`
        + (h.status === 'normal' ? '' : `<span>${esc(riskShort(h))}</span>`)
        + (h.line && !/^(Entre|Rua inteira)/.test(h.detail) ? '<span class="pp-meta">Trecho pintado aproximado: 150 m para cada lado.</span>' : '')
        + (hist ? `<span class="pp-meta">Histórico: ${esc(hist)}${/^https?:\/\//.test(src?.url) ? `. <a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.source)}</a>` : ''}</span>` : '');
    },
    gauges: (p) => `<strong>Pluviômetro ${esc(p.name)}</strong><span>${esc(String(p.h1).replace('.', ','))} mm na última hora${p.h24 >= 0 ? `, ${esc(String(p.h24).replace('.', ','))} mm em 24 h` : ''}</span><span class="pp-meta">${esc(p.owner)}, ${esc(updated(p.at))}.${p.approx ? ' Posição aproximada.' : ''}</span>`,
    reports: (p) => `<strong>${esc(WATER_LABEL[p.water])}</strong><span>${esc(RAIN_LABEL[p.rain])}</span><span class="pp-meta">Relato ${esc(relTime(new Date(+p.createdAt).toISOString()))}, some ${esc(relTime(new Date(+p.expiresAt).toISOString()))}${+p.still ? `. Confirmado por ${+p.still}` : ''}</span>`
      + `<span class="pp-ask">Ainda está assim?</span><span class="pp-vote"><button type="button" class="btn btn--soft" data-vote="1" data-id="${esc(p.id)}">Ainda está</button><button type="button" class="btn btn--soft" data-vote="0" data-id="${esc(p.id)}">Já passou</button></span>`,
  };
  // por último: alagamento e relato no mesmo toque têm prioridade
  html.poi = (p, [lon, lat]) => `<strong>${esc(p.name)}</strong><span>${POI[p.kind].label}</span><span class="pp-meta">${p.told ? `Corrigido por você em ${p.seen.split('-').reverse().join('/')}` : `Editado no mapa aberto em ${p.seen.slice(5, 7)}/${p.seen.slice(0, 4)}. Pode ter mudado.`}</span><button type="button" class="btn btn--primary" data-go="${lon},${lat}" data-name="${esc(p.name)}">Ir até aqui</button>`;
  // as ruas pintadas abrem o mesmo cartão do ponto
  html['hazard-risk'] = html['hazard-points'];
  html['hazard-quiet'] = html['hazard-points'];
  html['hazard-known'] = html['hazard-points'];
  html['route-hazard-lines'] = html['hazard-points'];
  html['hazard-flood-casing'] = html['hazard-points'];
  html['route-hazards'] = html['hazard-points'];
  html['flood-zones'] = html['hazard-points'];
  html['route-other'] = (p) => { on.choice(p.i); return ''; };
  const offs = Object.entries(html).map(([layer, fn]) => {
    const click = (e) => {
      if (picking) return;
      const f = e.features?.[0];
      if (e.defaultPrevented) return;
      const body = f && fn(f.properties, f.geometry.coordinates);
      if (layer === 'route-other' && f) e.preventDefault();
      if (body) popup.setLngLat(f.geometry.type === 'Point' ? f.geometry.coordinates : e.lngLat).setHTML(body).addTo(map);
      if (body) e.preventDefault();
    };
    const enter = () => { if (!picking) map.getCanvas().style.cursor = 'pointer'; };
    const leave = () => { if (!picking) map.getCanvas().style.cursor = ''; };
    map.on('click', layer, click); map.on('mouseenter', layer, enter); map.on('mouseleave', layer, leave);
    return () => { map.off('click', layer, click); map.off('mouseenter', layer, enter); map.off('mouseleave', layer, leave); };
  });
  // toque fora de ponto e rua: diz em que zona a pessoa tocou
  const anywhere = (e) => {
    if (picking || e.defaultPrevented) return;
    const d = data();
    const v = sampleField(d.field.points, [e.lngLat.lng, e.lngLat.lat]);
    if (!v) return;
    const { lng, lat } = e.lngLat;
    const near = d.field.points.reduce((a, b) => ((b.coords[0] - lng) ** 2 + (b.coords[1] - lat) ** 2 < (a.coords[0] - lng) ** 2 + (a.coords[1] - lat) ** 2 ? b : a));
    const rows = [d.layers.heat && `${HEAT_ZONE[zoneLevel(v.heat)]}${near.heat != null ? `, sensação de até ${Math.round(near.heat)}°` : ''}`, d.layers.rain && `${RAIN_ZONE[zoneLevel(v.rain)]}, chance de ${near.prob}%`].filter(Boolean);
    if (rows.length) popup.setLngLat(e.lngLat).setHTML(`<strong>Neste ponto</strong>${rows.map((r) => `<span>${esc(r)}</span>`).join('')}<span class="pp-meta">Previsão do Open-Meteo, em áreas de alguns quilômetros.</span>`).addTo(map);
  };
  map.on('click', anywhere);
  const vote = (e) => {
    const g = e.target.closest?.('[data-go]');
    if (g) { popup.remove(); on.go({ title: g.dataset.name, subtitle: '', coords: g.dataset.go.split(',').map((n) => +(+n).toFixed(6)) }); return; }
    const b = e.target.closest?.('[data-vote]');
    if (!b) return;
    popup.remove();
    on.vote(b.dataset.id, b.dataset.vote === '1');
  };
  const box = map.getContainer();
  box.addEventListener('click', vote);
  return () => { offs.forEach((f) => f()); map.off('click', anywhere); box.removeEventListener('click', vote); popup.remove(); };
}
