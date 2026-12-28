// Extração de lugares alagados do texto de notícias. Só funções puras: a coleta fica em bake-news.mjs.
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MARK = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', cedil: '\u0327' };
const entities = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&nbsp;/g, ' ').replace(/&[nm]dash;/g, '–').replace(/&amp;/g, '&')
  .replace(/&(\w)(acute|grave|circ|tilde|cedil);/g, (_, c, t) => (c + MARK[t]).normalize('NFC')).replace(/&\w+;/g, ' ');
export const textOf = (html) => entities(html.replace(/<(script|style|figure|blockquote)[\s\S]*?<\/\1>/g, '').replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/g, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ');

const TYPE = '(?:Avenida|Av\\.?|Rua|R\\.|Viaduto|Estrada|Rodovia|Praça|Alameda|Marginal|Túnel|Ponte)';
const WORD = "(?:[A-ZÀ-Ý][\\wÀ-ÿ'’.]*|\\d{1,2})";
const LINK = '(?:(?:d[aeo]s?|e)\\s+)?';
const NAME = new RegExp(`(?<![\\wÀ-ÿ])${TYPE}\\s+${LINK}${WORD}(?:\\s+${LINK}(?!${TYPE}\\s)${WORD}){0,5}`, 'g');
const WET = /alag|submers|debaixo d.?água|tomad[ao]s? pela água|intransit|transbord|inunda/i;
// desvios, obras, imóveis e negativas citam ruas que não alagaram
const NOT = /rota alternativa|desvi|acess[aeo]|\bobras?\b|investiment|drenagem|licita|constru|piscin[ãa]o|programa|projeto|não (há|houve|registr)|sem (registro|pontos)|limpeza|desassore|válvula|comporta|imóve|imóvel|erosão|risco de|bloqueada|manutenção|recuperação|eleitor|simulad/i;

/** Trechos citados como alagados: a via principal e as que situam o ponto ("Av. A, próximo à Rua B" ou "entre B e C"). */
export function floodMentions(body) {
  const out = [];
  let list = false; // linhas depois de "pontos de alagamento:" valem mesmo sem repetir a palavra
  for (const line of body.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const item = /^[-–•*·]/.test(line) || line.length < 140;
    for (const s of line.split(/(?<=[a-zà-ÿ)]{2}[.!?])\s+(?=[A-ZÀ-Ý–-])/)) {
      if (!(WET.test(s) || (list && item)) || NOT.test(s)) continue;
      for (const part of s.split(/;|\),|,\s+(?=n[ao]s?\s(?!proximidade|altura|esquina|cruzamento|região|trecho|sentido))|,\s+(?=(?:Avenida|Av\.?|Rua)\s)/)) {
        const names = [...new Set((part.match(NAME) || []).map((n) => n.replace(/[.,]$/, '')))];
        if (names.length) out.push({ street: names[0], refs: names.slice(1), between: names.length === 3 && /\bentre\b/i.test(part), text: s.slice(0, 200) });
      }
    }
    if (WET.test(line) && line.endsWith(':')) list = true; else if (!item) list = false;
  }
  return out;
}

const SKIP = new Set('avenida av rua r viaduto estrada rodovia praca alameda marginal tunel ponte da de do das dos e doutor doutora dr dra professor professora prof capitao cap marechal mal governador gov presidente pres general gen engenheiro eng dom coronel cel brigadeiro brig senador sen deputado dep vereador ver padre pe'.split(' '));
const NUMBER = { xv: 'quinze', 15: 'quinze', 7: 'sete', 9: 'nove', 13: 'treze' };
/** Palavras que identificam a rua, sem tipo, título e acento. */
export const streetKey = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w && !SKIP.has(w)).map((w) => NUMBER[w] || w);

/** O link é do próprio jornal e em https? Ele vira um link clicável no mapa, então não vale qualquer endereço que a resposta trouxer. */
export const from = (site, link) => {
  const u = URL.canParse(link) ? new URL(link) : null, bare = (h) => h.replace(/^www\./, '');
  return u?.protocol === 'https:' && bare(u.hostname) === bare(site);
};
