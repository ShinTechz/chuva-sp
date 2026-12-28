import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floodMentions, streetKey, textOf } from '../../scripts/flood-news.mjs';

test('notícia: tira a via alagada e a referência, e ignora desvio, obra e imóvel', () => {
  const got = floodMentions(textOf(`<p>Há pontos de alagamento nos seguintes locais:</p><p>&ndash; Av. Augusto Severo pr&oacute;ximo &agrave; Rua Indaiatuba</p><p>* Rota alternativa: Rua Gaspar Ricardo</p>
    <p>A Avenida Marechal Deodoro (entre Rua Manoel Paiva e Rua Pero Vaz de Caminha), Avenida Tupiniquins ficaram alagadas nesta manhã, segundo a Secretaria de Mobilidade Urbana da cidade, que acompanha.</p>
    <p>Houve alagamento de imóvel na Rua Franz Maryssael. A obra na Rua Japão vai acabar com o alagamento.</p><p>A Avenida Nossa Senhora de Fátima está alagada, nas proximidades da Rua Ana Santos.</p>`));
  assert.deepEqual(got.map((m) => [m.street, ...m.refs]), [['Av. Augusto Severo', 'Rua Indaiatuba'], ['Avenida Marechal Deodoro', 'Rua Manoel Paiva', 'Rua Pero Vaz de Caminha'], ['Avenida Tupiniquins'], ['Avenida Nossa Senhora de Fátima', 'Rua Ana Santos']]);
});

test('nome de rua sem tipo, título e acento', () => {
  assert.deepEqual(streetKey('Av. Cap. Luiz Antônio Pimenta'), streetKey('Avenida Capitão Luiz Antonio Pimenta'));
  assert.deepEqual(streetKey('Rua XV de Novembro'), streetKey('Rua Quinze de Novembro'));
});
