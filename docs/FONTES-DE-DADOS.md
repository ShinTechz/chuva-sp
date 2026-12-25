# Fontes de dados

Tudo abaixo foi testado de verdade em 16/12/2026, a partir do PC de desenvolvimento.

## Usadas

### Open-Meteo, previsão por hora
- `GET https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&hourly=precipitation,precipitation_probability,weather_code&timezone=America/Sao_Paulo&forecast_days=3`
- JSON, sem chave. Aceita várias coordenadas separadas por vírgula numa só chamada; o app usa 3 zonas (Orla, Centro, Zona Noroeste).
- Horários vêm em hora local sem offset. O backend valida que todas as séries têm o mesmo tamanho.
- Modelo "best match" (combina ECMWF, GFS, ICON e outros). Atualiza de hora em hora.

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
- Uma chamada `GET /v1/forecast` com 35 coordenadas (grade 7 x 5 sobre o retângulo da cidade, ~2,7 km entre pontos) e `hourly=precipitation`.
- O servidor resume cada ponto na janela escolhida (pico e soma). O navegador interpola os 35 pontos (e, no período Agora, a última hora dos pluviômetros, com peso maior) com kernel gaussiano num canvas e põe a imagem no mapa (`src/map/rainField.js`). Abaixo de 0,15 mm/h nada é desenhado.
- Substituiu o radar RainViewer da primeira versão (ver tabela abaixo).

### Open-Meteo, tempo agora
- O mesmo `GET /v1/forecast` das zonas pede `current=precipitation,weather_code,temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m`. O topo mostra a zona da Orla.

### Pontos de alagamento
- Não há fonte aberta em tempo real da Prefeitura ou Defesa Civil de Santos, nem lista oficial aberta de ruas que alagam (procurado em dezembro de 2026: portal da Prefeitura, decreto 7.804/2017, GeoSampa, que é só da capital). Existe a carta de suscetibilidade do SGB para Santos, em PDF, que pode virar camada numa próxima etapa.
- O "histórico" de cada rua é a contagem das notícias citadas no próprio ponto, com link. Sem fonte, nada é exibido.
- A geometria da rua de cada ponto vem de `npm run bake:streets` (tiles OpenFreeMap z14, camadas `transportation_name` e `transportation`), gravada em `server/regions/santos/flood-streets.json`. A Praça Washington fica só com o entorno, por não ser rua.
- Base usada: Decreto municipal 7.804/2017 (plano de ressacas e inundações, que cita a Zona Noroeste e a Orla como áreas suscetíveis) e notícias de 2019 e 2025 que citam ruas alagadas (Diário do Litoral, Band).
- Coordenadas obtidas no Nominatim/OSM e conferidas por cruzamento quando a notícia cita um.

### Rotas, busca e mapa
- **Valhalla** público (FOSSGIS, `valhalla1.openstreetmap.de`): `POST /route` com `exclude_polygons`. Limite de perímetro total dos polígonos (~10 km) respeitado no código.
- **Photon** (Komoot): busca de lugares e endereços restrita ao retângulo da cidade, com viés para o centro. Rua sem número vai ao meio do trecho (o ponto do Photon costuma ser a ponta). Número da porta só é exato se o OSM tiver o endereço; senão o app avisa. Reverso (`/reverse`) dá nome à rua de um ponto tocado no mapa ou do GPS. Uso justo, sem chave e sem limite numérico publicado: debounce de 300 ms no cliente e cache de 24 h no servidor.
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
| GeoSampa / CGE | — | São da cidade de São Paulo; servem quando a região SP-capital for adicionada. |
| Trânsito ao vivo | sem fonte aberta para Santos | As APIs conhecidas são pagas ou exigem parceria; a rota usa os pontos de alagamento como indicador de onde o trânsito para. |

## Nenhum scraper

Não foi preciso plano B com scraper: todas as fontes usadas expõem JSON.
