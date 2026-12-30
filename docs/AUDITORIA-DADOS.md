# Auditoria do que o app afirma (16/12/2026)

Cada afirmação da interface, de onde vem e o que mudou depois da revisão.

| O que aparece | Tipo | Fonte | Situação |
|---|---|---|---|
| "Chovendo agora" no topo | medido | CEMADEN, pluviômetros **da cidade de Santos** | **Corrigido.** Antes contava as 46 estações da Baixada ("Chovendo em 15 pluviômetros"), mas só 2 delas ficam em Santos. |
| Chuva por hora ("Chuva moderada das 15h às 18h") | previsão | Open-Meteo, 3 pontos (Orla, Centro, Zona Noroeste) | Mantido, com rótulo "chuva prevista". A resolução do modelo é de alguns km: diz a tendência do bairro, não da rua. |
| Temperatura e vento no topo | previsão de modelo | Open-Meteo `current` | Mantido. Não é estação meteorológica. |
| Maré ("maré alta às 16h") | previsão de modelo | Open-Meteo Marine, ponto a ~5 km da costa | **Fraco.** A amplitude do modelo (~0,8 m no dia testado) é menor que a da tábua do porto. O horário serve, a altura não. Rótulo "maré prevista". |
| "Pode alagar" numa rua | **estimativa nossa** | previsão de chuva + maré + lista de pontos | **Rebaixado** de "Risco" para "Pode alagar (estimativa)". A maré só pesa quando há chuva moderada até 1 h de uma hora de maré alta (antes bastava ter maré alta em qualquer hora da janela). Limites recalibrados em 24/12/2026, ver o fim. |
| "Alagado agora" | relato | relatos de quem usa o app | **Corrigido.** Antes um pluviômetro a até 3 km com 20 mm/h marcava a rua como alagada. Pluviômetro não mede água na rua: agora isso só sobe o "pode alagar" e aparece como "medido: X mm a Y km". |
| Lista de pontos que já alagaram | histórico | 3 notícias (Diário do Litoral 2019 e 2025, Band 2025) e o decreto 7.804/2017 | **Conferido**: as três notícias citam as ruas atribuídas a elas. **Removido** o ponto da Av. Rei Pelé (Ponta da Praia): o decreto fala de ressaca, não de alagamento por chuva. Ficam 10 pontos. |
| "Sensível à maré" por ponto | suposição nossa | decreto cita Zona Noroeste e Orla como suscetíveis | Documentado como suposição. Precisa de validação local. |
| Tempo de rota | cálculo | Valhalla sobre OpenStreetMap; com `TOMTOM_KEY`, previsão da TomTom | **Rótulo**: "sem contar o trânsito", ou o crédito à TomTom quando conta. Removido "Se alagar, o trânsito para", que não tinha fonte. |
| Desvio "Mais segura" | cálculo + estimativa | Valhalla evitando os pontos marcados como "pode alagar" | Depende da estimativa acima. |
| Gráfico dos pluviômetros | medido (última hora) e média (−6 a −2 h) | CEMADEN só dá acumulados | Mantido, o card explica as médias. |
| Posição dos pluviômetros | aproximada | nome da estação geocodificado | Mantido, marcado como aproximado. 14 de 46 sem posição. |
| Busca de lugares | dado aberto | Photon (OpenStreetMap) e Overture Maps | **Limite**: empresa que só existe no Google não aparece, e uma que mudou pode vir com o endereço antigo. Número da porta só é exato quando o OSM tem o endereço; senão o app avisa e leva ao trecho da rua. |

## Conferência de 24/12/2026

**Previsão contra medição.** 196 pluviômetros do CEMADEN com posição, últimas 24 h e 72 h:

| Medido | Estações | Previstas pelo modelo em uso |
|---|---|---|
| 5 mm ou mais em 24 h | 32 | 0 |
| 15 mm ou mais em 72 h | 56 | 3 |

O modelo GEM acertaria 16 das 32, mas com 50 alarmes falsos. A probabilidade de chuva foi o que melhor separou onde choveu, por isso entrou na nota. Amostra de um dia: não vale como taxa geral de acerto.

**"Pode alagar" contra ocorrências.** 689 ocorrências da Prefeitura de São Paulo (04/01 a 27/11/2026) contra a previsão arquivada do Open-Meteo em 6 pontos da capital. Parte dos dias com 3 ou mais ocorrências, por pico de chuva:

| Pico (mm/h) | 0 a 1 | 1 a 2 | 2 a 3 | 3 a 5 | 5 a 8 | 8 a 15 | 15 ou mais (4 dias) |
|---|---|---|---|---|---|---|---|
| Dias | 4% | 3% | 24% | 29% | 34% | 61% | 50% |

Daí os limites 2, 5 e 8 mm/h. Ressalvas: os limites foram ajustados e medidos nos mesmos dados, a conta é da cidade inteira por dia (não por rua) e a data pode ser a da ligação do cidadão.

**Sem calibração:** limites dos pluviômetros, pesos da rota e tudo fora da capital.

## Fontes testadas para achar onde alaga (28/12/2026)

Pergunta: a fonte marca os lugares que alagaram mais do que marca uma rua qualquer (pontos de ônibus do OpenStreetMap)?

| Fonte | Onde alagou | Rua qualquer | Decisão |
|---|---|---|---|
| Carta de suscetibilidade do SGB/IPT, classes alta e média, Santos | 81% de 11 | 83% de 383 | Não usar: marca quase a cidade toda |
| A mesma, capital | 11% de 377 | 9% de 18.011 | Não usar |
| Relevo: rua 10 m ou mais abaixo do entorno de 400 m, capital | 33% de 365 | 13% de 18.011 | Tem sinal, mas não situa a rua e não funciona em Santos, que é plana. Fora por enquanto |
| Solos do IPA (estado) | | | Área urbana sem dado |
| Notícias desde 2024, só com posição confirmada no mapa de ruas | é o próprio registro | | Usar |

As amostras de Santos e da Baixada são pequenas. O que os jornais não noticiam, ou citam sem dizer o trecho, continua de fora.

## Regra da rota (28/12/2026)

Pedido do usuário: com chance alta de chuva, preferir o caminho com menos registros de alagamento; sem ela, o tempo.

| Número | De onde vem |
|---|---|
| 2 mm/h | Tabela acima: 3 ou mais ocorrências em 3 a 4% dos dias abaixo disso, 24% ou mais a partir daí. Só capital, cidade inteira por dia |
| 60% de chance | "Provável" (likely) na escala do serviço de meteorologia dos EUA. É chance de qualquer chuva, não de chuva forte |
| 5 min por registro, máximo 12 | Decisão do app, a partir do exemplo do usuário. **Não é medida** |

**Tempo parado no trânsito: não há número aberto.** O que existe é a duração do alagamento: a [busca por data do CGE](https://www.cgesp.org/v3/alagamentos.jsp) publica rua, início e fim. De setembro a novembro de 2026 a mediana foi 81 min. Detalhes em [TESTE-COM-O-PASSADO.md](TESTE-COM-O-PASSADO.md). Uma [monografia da USP](https://maysaclaudino.github.io/tcc/monografia.pdf) adota 2 h na simulação dela, com registros da CET de 2023.
