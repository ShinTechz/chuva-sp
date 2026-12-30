# Fontes de dados

Tudo abaixo foi testado de verdade em 16/12/2026, a partir do PC de desenvolvimento.

## Usadas

### Open-Meteo, previsão por hora
- `GET https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&hourly=precipitation,precipitation_probability,weather_code&timezone=America/Sao_Paulo&forecast_days=3`
- JSON, sem chave. Aceita várias coordenadas separadas por vírgula numa só chamada; o app usa 3 zonas (Orla, Centro, Zona Noroeste).
- Horários vêm em hora local sem offset. O backend valida que todas as séries têm o mesmo tamanho.
- Modelo "best match" (combina ECMWF, GFS, ICON e outros). A chance de chuva vem só do ICON, que errou menos contra os pluviômetros ([teste](TESTE-COM-O-PASSADO.md)). Atualiza de hora em hora.

### Open-Meteo Marine, nível do mar
- `GET https://marine-api.open-meteo.com/v1/marine?...&hourly=sea_level_height_msl`
- Inclui maré astronômica e efeitos de modelo, grade de cerca de 5 km (o ponto mais próximo do canal do porto caiu em -24.04, -46.29).
- "Maré alta" = acima do quartil superior da série dos próximos 3 dias.
- Alternativa oficial: tábua da Marinha/IO-USP para o porto de Santos, só em PDF. Fica como evolução (importar a tábua anual).

### CEMADEN, pluviômetros
- `GET https://resources.cemaden.gov.br/graficos/interativo/getJson2.php?uf=SP` (endpoint usado pelo mapa interativo público).
- Lista com 810 estações de SP: `idestacao, codibge, cidade, nomeestacao, ultimovalor, datahoraUltimovalor, acc1hr...acc96hr`.
- `datahoraUltimovalor` vem como `dd/mm/aa HH:MM` em **UTC** (confirmado comparando com o relógio).
- `"-"` nos acumulados significa sem chuva registrada na janela.
- Muitas estações ficam sem transmitir: em Santos e vizinhos, 21 de 46 estavam ativas no teste. O app descarta as que estão há mais de 90 min sem leitura.
- **Sem série horária.** Só acumulados. O gráfico de cada estação usa: última hora = `acc1hr`; −3 a −2 h = média de (`acc3hr` − `acc1hr`); −6 a −4 h = média de (`acc6hr` − `acc3hr`) (`server/lib/series.js`). A previsão das próximas 6 h vem do ponto mais próximo da grade do Open-Meteo.
- **Sem coordenadas.** O endpoint de estações do geoportal do SGB não traz as de SP. Solução: `npm run bake` geocodifica o nome da estação no Nominatim e rejeita resultados cujo nome não confere. Posição marcada como aproximada.

### Open-Meteo, grade de chuva no mapa
- Uma chamada `GET /v1/forecast` com 35 coordenadas (grade 7 x 5 sobre o retângulo da cidade) e outra com 242 pontos do estado (~30 km entre eles): chuva, probabilidade, temperatura e umidade por hora. Cada coordenada conta no limite gratuito (600 por minuto, 10 mil por dia), daí o cache de 60 min em disco.
- O servidor resume cada ponto na janela escolhida e dá a nota de chuva e de calor. O navegador interpola (com os pluviômetros no período Agora) e pinta em faixas num canvas recortado no contorno do estado (`src/map/zoneField.js`).
- Substituiu o radar RainViewer da primeira versão (ver tabela abaixo).

### Open-Meteo, tempo agora
- O mesmo `GET /v1/forecast` das zonas pede `current=precipitation,weather_code,temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m`. O topo mostra a primeira zona da cidade.

### Municípios, pontos oficiais e avisos (estado todo)
- **IBGE**, malha dos 645 municípios: contorno simplificado, usado para saber em que cidade cai uma coordenada.
- **SGB (Serviço Geológico do Brasil)**, setores de risco: filtrados os de inundação, enchente, enxurrada e alagamento, com o contorno simplificado. O levantamento tem anos diferentes por cidade (o ano aparece no ponto).
- **GeoSampa** (Prefeitura de São Paulo, WFS): áreas de risco hidrológico com contorno (`risco_hidrologico`) e ocorrências de alagamento e inundação, agrupadas por proximidade. As ocorrências vêm sem nome de rua; o nome é o da rua mais próxima no Photon. Conferir a licença antes de publicar: terceiros a descrevem de formas diferentes.
- **ARTESP**, [ocorrências em rodovias](https://dadosabertos.artesp.sp.gov.br/dataset/ocorrencias) (CC BY, base atualizada todo dia): alagamentos registrados pelas concessionárias desde 2020, com km e coordenada. `npm run bake:artesp` junta os da mesma rodovia a até 300 m e guarda os que alagaram em dois dias ou mais (699 trechos em 189 cidades em 29/12/2026). Só cobre rodovia concedida, por isso não conta como dado das ruas da cidade.
- **CGE** (alagamentos ao vivo da capital): a página não informa licença nem oferece API, então não é usada. Não achei fonte aberta ao vivo.
- **INMET** `apiprevmet3.inmet.gov.br/avisos/ativos`: avisos por município (código IBGE). O app mostra os de chuva, tempestade, granizo, vendaval, calor e afins.

### Pontos de alagamento de Santos
- Não há fonte aberta em tempo real da Prefeitura ou Defesa Civil de Santos, nem lista oficial aberta de ruas que alagam (procurado em dezembro de 2026: portal da Prefeitura, decreto 7.804/2017, GeoSampa, que é só da capital). Existe a carta de suscetibilidade do SGB para Santos, em PDF, que pode virar camada numa próxima etapa.
- O "histórico" de cada rua é a contagem das notícias citadas no próprio ponto, com link. Sem fonte, nada é exibido.
- A geometria da rua de cada ponto vem de `npm run bake:lines` (tiles OpenFreeMap z14, camadas `transportation_name` e `transportation`), gravada em `server/regions/sp/trechos.json`. A Praça Washington fica só com o entorno, por não ser rua.
- Base usada: Decreto municipal 7.804/2017 (plano de ressacas e inundações, que cita a Zona Noroeste e a Orla como áreas suscetíveis) e notícias de 2019 e 2025 que citam ruas alagadas (Diário do Litoral, Band).
- Coordenadas obtidas no Nominatim/OSM e conferidas por cruzamento quando a notícia cita um.

### Rotas, busca e mapa
- **Valhalla** público (FOSSGIS, `valhalla1.openstreetmap.de`): `POST /route` com `alternates` e `exclude_polygons`. Limites dos polígonos somados respeitados no código: ~10 km de perímetro e 100 vértices.
- **MET Norway** (Locationforecast 2.0, sem chave): previsão reserva por hora, cerca de dois dias. Testado em 30/12/2026 em Santos: traz milímetros, temperatura, umidade e vento, sem chance de chuva para cá. Até 18 pontos por viagem, porque o limite é de 20 pedidos por segundo. [Licença](https://api.met.no/doc/License) CC BY 4.0, [regras de uso](https://api.met.no/doc/TermsOfService).
- **Photon** (Komoot): busca de lugares e endereços restrita ao estado, com viés para o centro da cidade escolhida. Rua sem número vai ao meio do trecho (o ponto do Photon costuma ser a ponta). Número da porta só é exato se o OSM tiver o endereço; senão o app avisa. Reverso (`/reverse`) dá nome à rua de um ponto tocado no mapa ou do GPS. Uso justo, sem chave e sem limite numérico publicado: debounce de 300 ms no cliente e cache de 24 h no servidor.
- **Overture Maps** (tema places, sem conta): cerca de meio milhão de empresas do estado com nome, endereço e posição, para completar o Photon. Lido do bucket público por `npm run bake:places` e guardado em `server/regions/sp/empresas.db.br`. Dados da Meta e da Microsoft (CDLA-Permissive-2.0), AllThePlaces (CC0) e Foursquare (Apache-2.0, Copyright 2024 Foursquare Labs, Inc.), convertidos para o formato da Overture e filtrados aqui. [Atribuição](https://docs.overturemaps.org/attribution/).
- Nominatim foi testado e não entrou: a política de uso proíbe busca enquanto se digita, e para Santos ele não achou nada que o Photon não achasse.
- A rota termina na rua mais próxima do destino; uma linha pontilhada liga esse ponto à porta do lugar.
- **OpenFreeMap**: tiles vetoriais OpenMapTiles e fontes, sem chave.

## Testadas e não usadas

| Fonte | Resultado | Motivo |
|---|---|---|
| INMET `apitempo.inmet.gov.br/estacao/...` | lista de estações abre; dados horários devolvem 204 sem token | API de dados exige token. Além disso não há estação automática em Santos (a mais próxima é Bertioga, A765). |
| CEMADEN `MapaInterativoWS/resources/horario/{ibge}/{h}` | responde, mas com acumulados nulos e sem estação | Pouco útil sem identificar a estação. |
| RainViewer (radar) | funciona, sem chave | Plano gratuito vai só até zoom 7: mostra a região, não o bairro. No zoom do app virava um borrão sem informação. |
| REDEMET (radar da FAB) | exige chave de API | Fora do escopo de "sem chave" do MVP. |
| Overpass API | 502 por capacidade em várias tentativas | Instável para uso em tempo real. Trocado por recorte das ruas a partir dos tiles. |
| Transitous (`api.transitous.org`, MOTIS) | **em uso** para ônibus, metrô e trem: horários programados da ARTESP e da SPTrans | Projeto comunitário e sem garantia. Pede uso não comercial, projeto de código aberto, contato no User-Agent, crédito visível e poucas consultas por dia. |
| CGE (alagamentos da capital, quase em tempo real) | página pública | Sem API nem licença clara; precisa de autorização antes de usar. |
| TomTom Routing (trânsito) | **opcional**, com `TOMTOM_KEY` | Não há fonte aberta. [Plano gratuito](https://docs.tomtom.com/pricing) de 20.000 consultas de rota por mês, conferido em 30/12/2026; cada rota comparada gasta uma. Os [termos](https://docs.tomtom.com/legal/terms-and-conditions) tratam o plano gratuito como avaliação, proíbem guardar respostas para vários usuários e deixam de fora a navegação passo a passo. O Brasil tem trânsito em tempo real; o típico por horário não está confirmado na documentação. Testado só com respostas simuladas até haver chave. |

## Nenhum scraper

Não foi preciso plano B com scraper: todas as fontes usadas expõem JSON.


## O que é real e o que não é (28/12/2026)

**Medido, com atraso (não é ao vivo; estações medem a cada 10 min, algumas de hora em hora):** chuva dos pluviômetros (CEMADEN direto; SP Águas, SABESP, SAISP e ANA pelo SIBH) e nível dos rios (SIBH). Avisos oficiais do INMET. Relatos das pessoas.
**Modelo, não medição, e escrito assim na tela:** chuva por hora, temperatura, vento e maré do Open-Meteo.
**Registro real, mas antigo:** GeoSampa, SGB, Instituto Geológico (2005 a 2014) e notícias desde 2024. Todos os pontos têm link da fonte.

**Limites usados, todos publicados:** chuva fraca, moderada (2,5 mm/h), forte (10 mm/h) e violenta (50 mm/h) da OMM; sensação térmica do NWS; cotas dos rios do SP Águas.

**Retirado em 28/12/2026 por não ter fonte:** "pode alagar" calculado por nós; pesos da rota; efeito da maré no risco; "melhor hora para sair" com nota própria; velocidade, espera e preço de ônibus, metrô e trem (voltaram no mesmo dia com horário programado do Transitous, sem preço); barras médias no gráfico do pluviômetro; mistura de chuva medida com prevista na pintura do mapa.

**Regras de produto (decisão nossa, não dado):** na rota, com 2 mm/h ou mais ou chance de chuva de 60%, cada registro de alagamento evitado vale até 5 min de desvio, no máximo 12 min; desvio de até +50% ou +12 min; passo a pé de 4,5 km/h (ajustado em 28/12/2026 comparando 6 trajetos em Santos com o Google Maps); aviso a 5 km da pessoa ou 2 km da rota; relato some em 3 h.
**Aproximado, com aviso na tela:** trecho pintado de 150 m quando a fonte não diz o trecho; posição de parte das estações do CEMADEN.
**Digitado à mão, com fonte:** 11 pontos de Santos e 12 da Baixada (lidos em notícias, com link), correções de lojas ditas pelo usuário.
**Não existe no app:** água medida na rua e ocorrência ao vivo da CET ou da CGE.

### SIBH (SP Águas)

- `https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=1`: chuva somada na janela, sem chave. `station_type_id=1`: nível, em cm.
- Conferência em 28/12: 332 de 343 estações do CEMADEN com o mesmo acumulado de 24 h nas duas fontes.
- Idade mediana da leitura: 7 min em SP Águas, SAISP e SABESP; CEMADEN 17 min; ANA 27 min ou mais. Nenhuma fonte gratuita testada é segundo a segundo.
- Armadilhas: `show_all=true` devolve leitura de meses atrás; "Precipitação Radar" não é pluviômetro; a mesma estação aparece em dois órgãos; há cota em unidade ou zero de régua diferente do nível (filtrado em `bake:rivers`); sensor de nível dá pico falso (vale o menor valor dos últimos 30 min).
- CEMADEN: 36 estações com relógio adiantado de 8 a 38 min no teste. Ficam fora.
- Radar RainViewer: cobre SP, quadro a cada 10 min, uso pessoal com crédito, detalhe só até zoom 7. Testado, não usado.
