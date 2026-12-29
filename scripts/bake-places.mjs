// Empresas e comércios do estado com nome e endereço, da Overture Maps (Meta, Microsoft, Foursquare e outros). Gera server/regions/sp/empresas.db.br.
// Uso: npm run bake:places. Lê só os blocos do estado (~130 MB) direto do bucket público, sem conta. Leva uns 5 minutos.
// Licenças por fonte (CDLA-Permissive-2.0, Apache-2.0, CC0): https://docs.overturemaps.org/attribution/
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { brotliCompressSync, constants } from 'node:zlib';
import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { cityAt, stateBbox } from '../server/regions/index.js';
import { SCHEMA, words } from '../server/sources/companies.js';

/** Abaixo disto a base traz muita empresa que não existe mais. A nota mede a existência do lugar, não se o endereço é o atual. */
const MIN_CONFIDENCE = 0.9;
const BUCKET = 'https://overturemaps-us-west-2.s3.amazonaws.com/';
const list = async (q) => (await fetch(`${BUCKET}?list-type=2&${q}`)).text();
const release = [...(await list('prefix=release/&delimiter=/')).matchAll(/release\/(\d{4}-\d\d-\d\d\.\d+)\//g)].map((m) => m[1]).sort().at(-1);
const files = [...(await list(`prefix=release/${release}/theme=places/type=place/`)).matchAll(/<Key>([^<]+)<\/Key>.*?<Size>(\d+)</g)].map((m) => ({ url: BUCKET + m[1], byteLength: +m[2] }));
const [W, S, E, N] = stateBbox;

const blocks = (await Promise.all(files.map(async (f) => {
  const metadata = await parquetMetadataAsync(await asyncBufferFromUrl(f));
  let rowStart = 0;
  return metadata.row_groups.flatMap((g) => {
    const range = (path) => { const s = g.columns.find((c) => c.meta_data.path_in_schema.join('.') === path).meta_data.statistics; return [s.min_value ?? s.min, s.max_value ?? s.max]; };
    const [x0, x1] = range('bbox.xmin'), [y0, y1] = range('bbox.ymin');
    const block = { f, metadata, rowStart, rowEnd: rowStart += Number(g.num_rows) };
    return x1 >= W && x0 <= E && y1 >= S && y0 <= N ? [block] : [];
  });
}))).flat();
console.log(`Overture ${release}: ${blocks.length} blocos`);

const dir = mkdtempSync(join(tmpdir(), 'empresas-')), file = join(dir, 'e.db');
const db = new DatabaseSync(file);
db.exec(`PRAGMA page_size = 8192; ${SCHEMA} BEGIN`);
const put = db.prepare('INSERT INTO places VALUES (?,?,?,?,?,?)'), index = db.prepare('INSERT INTO names (rowid, name, area) VALUES (?,?,?)');
const cityNames = new Map(JSON.parse(readFileSync(new URL('../server/regions/sp/municipios.json', import.meta.url), 'utf8')).map((c) => [c.id, c.name]));
const seen = new Set();
let n = 0;
async function read({ f, metadata, rowStart, rowEnd }) {
  const rows = await parquetReadObjects({ file: await asyncBufferFromUrl(f), metadata, compressors, rowStart, rowEnd, columns: ['names', 'bbox', 'confidence', 'operating_status', 'addresses'] });
  for (const r of rows) {
    const name = r.names?.primary?.trim(), addr = r.addresses?.[0]?.freeform?.trim();
    const at = [r.bbox.xmin, r.bbox.ymin];
    if (!name || name.length > 80 || !(r.confidence >= MIN_CONFIDENCE) || /closed/.test(r.operating_status || '') || !/\d/.test(addr || '')) continue;
    const key = `${words(name).join(' ')}:${Math.round(at[0] * 500)}:${Math.round(at[1] * 500)}`; // a mesma loja vem de mais de uma fonte
    const city = seen.has(key) ? null : cityAt(at);
    if (!city) continue;
    seen.add(key);
    put.run(++n, name, addr.slice(0, 90), city, Math.round(at[0] * 1e5), Math.round(at[1] * 1e5));
    index.run(n, words(name).join(' '), words(`${addr} ${cityNames.get(city)}`).join(' '));
  }
}
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let b; (b = blocks.shift());) await read(b).catch(() => read(b)); // a rede falha às vezes: o bloco tem uma segunda chance
}));
db.prepare('INSERT INTO info VALUES (?)').run(release);
db.exec("COMMIT; INSERT INTO names (names) VALUES ('optimize'); VACUUM");
db.close();
const packed = brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 } });
writeFileSync(new URL('../server/regions/sp/empresas.db.br', import.meta.url), packed);
rmSync(dir, { recursive: true });
console.log(`${n} empresas, ${(packed.length / 1e6).toFixed(0)} MB`);
