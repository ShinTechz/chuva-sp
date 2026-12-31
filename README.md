# Chuva SP

[![testes](https://github.com/ShinTechz/chuva-sp/actions/workflows/testes.yml/badge.svg)](https://github.com/ShinTechz/chuva-sp/actions/workflows/testes.yml)

Previsão de chuva por horário, pontos de alagamento e rotas que desviam deles. Cobre os 645 municípios do estado de São Paulo. Começou por Santos, que continua com curadoria própria (a pasta manteve o nome).

**[Abrir o app](https://chuva-santos.onrender.com)** (servidor gratuito: a primeira abertura pode levar até 1 minuto)

![Quatro telas do app: mapa de Santos, comparação de rotas, horários da viagem e viagem agendada](docs/media/telas.webp)

<details>
<summary>Ver em movimento: da busca ao despertador (20 s)</summary>

![Demonstração: buscar um lugar, confirmar no mapa, comparar rotas e agendar a viagem](docs/media/demo.webp)

</details>

> O foco é a chuva. A pessoa diz para onde vai e em que período do dia, e o app responde três perguntas: vai chover? onde costuma alagar no caminho? existe um desvio que não custe uma volta enorme?

## Testado contra o passado

Antes de confiar na regra, rodei o código do app sobre os 248 alagamentos que a prefeitura de São Paulo publicou de setembro a novembro de 2026 e comparei dois modelos de previsão.

| Pergunta | Modelo anterior | Modelo em uso (ICON) |
|---|---|---|
| Dias com alagamento em que o alerta de chuva ligou | 31 de 32 | 30 de 32 |
| Alagamentos com o alerta já ligado na hora em que começaram | 127 de 138 (92%) | 101 de 138 (73%) |
| Dias sem alagamento em que ele ligou à toa | 53 de 59 (90%) | 24 de 59 (41%) |
| Viagens que pegariam alagamento e a rota recomendada evitou | 20 de 218 (9%) | 17 de 218 (8%) |

A troca de modelo derrubou os alarmes falsos de 90% para 41% dos dias, e o preço foi pegar menos alagamentos na hora exata: de 92% para 73%. Valeu a troca porque um alerta que liga quase todo dia não diz nada; a chance de chuva do ICON também errou menos contra os pluviômetros (Brier 0,122 contra 0,220). O alerta é de chuva: o app não prevê qual rua vai alagar. O ponto fraco também ficou claro: a rota ainda desvia pouco, porque só 21% dos lugares que alagaram ficavam perto de um registro antigo. Método, limites e números completos em [Teste com o passado](docs/TESTE-COM-O-PASSADO.md).

**Feito com** React, MapLibre, Node.js sem framework, SQLite e Capacitor (Android), sobre mais de dez fontes públicas de dados.

## O que faz

- **Estado de SP inteiro**: abre na cidade da pessoa (com permissão de localização) ou na última usada; "Trocar cidade" busca entre os 645 municípios. A rota pode ir de uma cidade a outra.
- **Avisos do INMET**: aviso oficial de chuva, tempestade ou onda de calor para a cidade, em vigor ou que começa em até 48 h.
- **Localização que não inventa**: usa a leitura do aparelho só quando a margem é de até 150 m. Se for pior (computador sem GPS nem Wi-Fi), pede para marcar "onde você está" uma vez e lembra neste aparelho.
- **Zonas no mapa, como na TV**: faixas de chuva prevista (fraca, moderada, forte, pela classificação da OMM) e de calor (27°, 32°, 41° de sensação) no estado todo e em detalhe na cidade. Onde há as duas, aparece a mais grave; o toque mostra ambas. A sensação ou a chuva de cada ponto vem escrita no mapa. Áreas de risco com o contorno oficial: cinza sem chuva forte, âmbar com 10 mm em 1 h medidos ou previstos, azul com relato.
- **Topo com a idade do dado**: "Sem chuva, atualizado há 9 min (14:20)", com a hora da medição. Conta só leituras de até 20 min (mais as que mediram chuva) e mostra a idade da mais antiga delas. Não é ao vivo: as estações medem a cada 10 min.
- **Resposta das próximas 24 h**: o que atrapalha (calor ou chuva), e até quando (`src/lib/outlook.js`). Usa o ponto da malha mais perto da pessoa, ou o centro da cidade; em cima, o que o pluviômetro mais perto mediu.
- **Régua de chuva por hora** no destino da rota: para Agora (próximas 3 h) ou o resto do dia, com Hoje e Amanhã em abas separadas; só aparece quando há chuva prevista, com a maré embaixo de cada hora nas cidades do litoral.
- **Até 3 rotas para comparar**: escolha por cartão, linha ou balão no mapa; cada uma mostra tempo, chuva, lugares com registro de alagamento (em alerta ou não) e cidades sem dados. Liga e desliga em Configurações.
- **"Para onde?" e o porquê da rota**: compara a mais rápida, até duas alternativas e um desvio dos pontos de risco, pesando tempo, chuva e alagamento. Primeiro foge de rua com relato de alagamento e de lugar com registro de alagamento e chuva forte. Com 2 mm/h ou mais, ou chance de 60%, cada registro evitado vale até 5 min de desvio (máximo 12). Sem isso, vale o tempo. O motivo aparece em uma frase. Mostra os minutos sob chuva saindo agora ou em até 3 horas. O desvio só é oferecido se o acréscimo for razoável (até +50% ou +12 min).
- **Seguir agora ou agendar**: com a rota escolhida, a mesma barra inicia o percurso guiado ou marca o despertador que adianta se a chuva alongar o caminho. A viagem marcada aparece na tela inicial.
- **Rodovias que alagam**: trechos com alagamento em dois dias ou mais desde 2020, pelos registros da ARTESP (`npm run bake:artesp`).
- **Relatos com voto**: "Ainda está" renova o prazo; "Já passou" tira do mapa com 2 votos de vantagem ou se vier de quem criou.
- **Casa, Trabalho e lugares salvos** no próprio aparelho, sem conta.
- **Tema claro e escuro** com a mesma paleta (Rich Azure, Soft Teal, Pale Teal e branco); mobile com folha arrastável, desktop com painel lateral.
- **Previsto x choveu**: para cada hora, o que o app previa antes de ela começar e o que os pluviômetros da cidade mediram. Sai do banco, e só acumula enquanto o servidor está ligado.
- **Medições de chuva e rios**: onde choveu na última hora, ranking dos pluviômetros, rios com cota oficial de transbordamento e relatos, na cidade ou no estado. Cada linha mostra a hora em que a estação mediu. As medições chegam pelo WebSocket quando mudam.
- **Aviso de chuva apertando**: quando a chuva medida sobe de classe a até 5 km da pessoa ou 2 km da rota aberta, com milímetros, estação, distância e hora. A conta é feita no aparelho; a posição não vai para o servidor.
- **Listas recolhíveis** ("Onde alaga", "Medições de chuva e rios") fechadas por padrão, e um **menu lateral de Configurações** com tema, camadas e cores do mapa, comparação de rotas, lugares salvos e recentes. As fontes ficam em "Dados e sobre".
- **Comércios e serviços no mapa** a partir do zoom de bairro, com um ícone por tipo e liga e desliga. Só entram os editados no OpenStreetMap nos últimos 12 meses (escolas, parques e afins entram sempre). Edição recente não garante que a loja ainda existe: correções à mão ficam em `server/regions/place-fixes.json`.
- **Busca perto primeiro**: ordena pela posição da pessoa (arredondada a ~1 km antes de sair para o Photon) ou pelo centro da cidade, e mostra a distância.
- **Histórico por rua só com fonte**: em Santos, cada ponto mostra as notícias e o link; nas outras cidades, o órgão e o ano do registro. Cidade sem registro aberto diz isso na tela, o app não inventa ponto.
- **Relatos em tempo real** via WebSocket: qualquer pessoa marca se chove e o nível da água; aparece para todos na hora e some em 3 h. Limite por dispositivo contra spam.
- **Fonte e horário visíveis** para cada dado, com aviso quando a fonte falha e o app mostra o último dado válido.

## Como rodar (Windows)

Requisitos: Node.js 22.13 ou mais novo (testado com 24.21).

```powershell
git clone https://github.com/ShinTechz/chuva-sp.git
cd chuva-sp
npm install
npm run dev
```

Abra http://localhost:5174. O comando sobe a API (porta 8787) e o front (porta 5174) juntos; `Ctrl+C` encerra os dois.

Outros comandos:

| Comando | O que faz |
|---|---|
| `npm run check` | Lint, testes e build, nesta ordem. Rode antes de cada commit |
| `npm test` | 124 testes (API, viagem, resumo da cidade, resposta das 24 h, valores do mapa, municípios, avisos, localização, risco, zonas, calor, período Agora, grade de chuva, medições e idade da leitura, cotas dos rios, banco de dados, aviso de chuva, ruas dos pontos, CEMADEN, cache, relatos e votos, rotas) |
| `npm run build` e depois `npm start` | Versão de produção num processo só, em http://localhost:8787 |
| `npm run bake:state` | Regera os municípios (IBGE) e os pontos oficiais de alagamento (SGB e GeoSampa). Leva alguns minutos |
| `npm run bake` | Regera a posição aproximada dos pluviômetros do estado (Nominatim, 1 req/s). Rodar depois do anterior |
| `npm run bake:lines` | Regera o trecho de rua pintado em cada ponto de alagamento (blocos OSM, zoom 14) |
| `npm run bake:rivers` | Regera as cotas oficiais dos rios (SP Águas) e tira as que não combinam com 30 dias de nível medido. Leva alguns minutos |
| `npm run bake:places` | Regera a base de empresas da busca com a versão mais nova da Overture Maps. Leva uns 5 minutos |
| `npm run bake:news` | Coleta agora as ruas citadas como alagadas em jornais. O servidor já faz isso ao subir e uma vez por dia |

Não precisa de chave de API nem `.env`. A única opcional é a do trânsito: com a variável de ambiente `TOMTOM_KEY` no servidor, os tempos de carro passam a contar o trânsito; sem ela, valem para rua livre e o app escreve isso. A chave nunca vai para o aparelho nem para o repositório.

## App Android

A mesma tela, dentro do Capacitor, mais o que um site não consegue fazer, em Java (`android/app/src/main/java/br/app/chuvasp`): acordar o celular bloqueado, falar as manobras, manter a tela acesa e instalar a versão nova. O app fala com o servidor publicado (`https://chuva-santos.onrender.com`), não com o PC.

**Plano de viagem (despertador)**

1. A pessoa busca o destino, escolhe a rota, toca em "Agendar viagem" e gira a roleta até a hora de acordar.
2. Desde 65 minutos antes, a cada 15, o celular chama `GET /api/alarm`, que calcula a rota com a chuva das 2 horas seguintes ao despertador.
3. Se a melhor rota com chuva demora N minutos a mais que a mais rápida, ele toca N minutos antes (até 60). Sem resposta do servidor, usa a diferença calculada ao marcar.

**Testar** toca em 2 minutos e finge chuva no caminho (`&test=1`). No navegador o teste também funciona, com a aba aberta.

**Montar o APK** (Android SDK 37 e JDK 21, com `ANDROID_HOME` e `JAVA_HOME` definidos):

```bash
npm run android                             # só monta
npm run android -- --nova "O que mudou"     # versão nova: os celulares pedem para atualizar
```

O APK sai em `release/`, e o servidor o publica em `/chuva-sp.apk`, com a página de download em `/baixar`. Ao abrir, o app compara a versão com `release/app.json`. A atualização só instala se for assinada com a mesma chave (`~/.android/debug.keystore` do PC que montou): guarde uma cópia dela.

Para testar com o servidor do PC: `VITE_SERVER=http://localhost:8787 npm run android` e `adb reverse tcp:8787 tcp:8787`.

## Publicar

`render.yaml` descreve o serviço no Render: cada envio para a branch `main` do GitHub publica sozinho. No plano gratuito o servidor dorme após 15 minutos sem uso (acordar leva até 1 minuto) e o disco é apagado a cada reinício: relatos e histórico de chuva se perdem.

## Banco de dados

SQLite (`node:sqlite`, já vem no Node), em `server/data/chuva.db`, criado na primeira execução. Esquema e consultas em `server/db.js`.

| Tabela | Guarda |
|---|---|
| `reports` | relatos de alagamento, inclusive os que já saíram do mapa (o identificador do aparelho e os votos são apagados quando o relato sai do mapa; o IP nunca é gravado) |
| `readings` | chuva medida por estação e horário |
| `forecasts` | chance e milímetros previstos antes de cada hora começar |

## Arquitetura

```mermaid
flowchart LR
  subgraph Navegador
    UI[React + MapLibre GL]
  end
  subgraph API Node local :8787
    H[HTTP /api/*] --> C[Cache com stale-if-error]
    W[WebSocket /ws]
    R[Motor de risco]
    S[Relatos + limite por dispositivo]
  end
  UI -- REST --> H
  UI <-- eventos --> W
  C --> OM[Open-Meteo previsão]
  C --> MAR[Open-Meteo Marine maré]
  C --> CEM[CEMADEN e SP Águas: pluviômetros e rios]
  C --> GR[Open-Meteo grade de chuva]
  H --> PH[Photon busca de endereço]
  H --> VH[Valhalla rotas]
  UI --> OFM[OpenFreeMap tiles OSM]
  R --> H
  S --> W
```

Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Fontes de dados

| Dado | Fonte | Tipo | Atualização no app |
|---|---|---|---|
| Previsão por hora (até 5 zonas por cidade) | Open-Meteo | previsão | cache 30 min |
| Nível do mar / maré | Open-Meteo Marine | previsão de modelo | cache 60 min |
| Chuva medida | CEMADEN e SIBH do SP Águas (SP Águas, SABESP, SAISP e ANA): mais de 800 estações transmitindo no estado | medido, a cada 10 min (parte de hora em hora) | consulta a cada 2 min, só com alguém no app |
| Nível dos rios | SIBH do SP Águas, com a cota oficial de transbordamento | medido | consulta a cada 2 min |
| Zonas de chuva e calor | Open-Meteo, 242 pontos no estado e 7 x 5 na cidade | previsão, interpolada | cache 60 min |
| Temperatura e vento | Open-Meteo (`current`) | modelo, hora atual | cache 30 min |
| Pontos de alagamento | SGB (setores de risco), GeoSampa (ocorrências na capital) e, em Santos, notícias e Decreto 7.804/2017 | histórico | estático, `npm run bake:state` |
| Avisos de tempo severo | INMET | aviso oficial | cache 10 min |
| Contorno dos municípios | IBGE | — | estático |
| Relatos | Usuários do app | colaborativo | tempo real |
| Mapa base | OpenFreeMap (OpenStreetMap) | — | — |
| Rotas | Valhalla público (FOSSGIS) | — | cache 5 min |
| Trânsito nas rotas de carro (opcional) | TomTom Routing, com `TOMTOM_KEY` | previsão | a cada consulta, sem guardar |
| Busca de lugar e endereço, nome de ponto no mapa | Photon (Komoot), busca e reverso; Nominatim só quando a pessoa aperta Buscar, se o Photon cair | — | cache 24 h |
| Empresas na busca | Overture Maps (Meta, Microsoft, Foursquare e outros), só as com nota de confiança de 0,9 ou mais | CDLA-Permissive-2.0, Apache-2.0 e CC0, por fonte | `npm run bake:places` |
| Previsão reserva (rotas, despertador e tempo agora) | MET Norway, só quando o Open-Meteo não responde nem ao servidor nem ao aparelho. Não traz chance de chuva, só milímetros | CC BY 4.0 | cache 30 min |
| Áreas de inundação (41 cidades) | Instituto Geológico de SP, DataGEO | Ver termos do DataGEO | `npm run bake:ig` |
| Ruas que alagaram desde 2024 | Dez jornais e prefeituras da região (busca aberta), com link e data em cada ponto | Citação de fatos, com link | Automática, uma vez por dia (`server/news.js`); os da Baixada conferidos à mão ficam em `regions/sp/noticias.json` |
| Comércios e serviços | OpenStreetMap pelo Overpass, com a data da edição | — | cache 24 h |

O que foi testado em cada fonte, formatos e o que ficou de fora estão em [docs/FONTES-DE-DADOS.md](docs/FONTES-DE-DADOS.md).

## Estrutura

```
chuva-sp/
├─ server/                 API Node (sem framework; só a lib "ws")
│  ├─ index.js             sobe o servidor
│  ├─ routes.js            uma função por rota da API
│  ├─ conditions.js        junta as fontes na situação de uma cidade
│  ├─ trip.js              compara as rotas entre dois pontos
│  ├─ live.js              WebSocket, leitura periódica e histórico
│  ├─ store.js, db.js      cache, banco e relatos
│  ├─ respond.js           resposta JSON, leitura do corpo, arquivos do build
│  ├─ config.js            TTLs, limites de relato e de desvio
│  ├─ reports.js           validação, limite por dispositivo, expiração
│  ├─ lib/                 cache, fetch com retry, geometria, motor de risco
│  ├─ sources/             um arquivo por fonte externa
│  ├─ regions/sp/          dados gerados do estado (municípios, pontos oficiais, estações)
│  ├─ regions/santos/      curadoria de Santos, que tem prioridade sobre a gerada
│  └─ tests/               node:test
├─ src/                    front React
│  ├─ App.jsx              navegação entre início, busca e rota
│  ├─ map/                 mapa, camadas, cartões ao tocar, estilo claro/escuro, ruas pintadas por risco
│  ├─ components/          painéis de início e rota, busca, cards de rota, régua, legenda, relato, ícones próprios
│  └─ lib/                 hooks de dados (cidade, rota, medições, localização), cliente da API, WebSocket com reconexão, lugares salvos, tema, formatação
├─ scripts/                dev (sobe tudo), bake-state (municípios e pontos), bake-region (posição das estações), bake-streets (ruas dos pontos)
└─ docs/                   arquitetura, fontes, decisões, roteiro de apresentação
```

## Limitações conhecidas

- **Pontos de alagamento são históricos**, sem fonte aberta em tempo real. São 1.244 registros oficiais em 92 municípios (801 na capital): 867 são áreas que o SGB ou a prefeitura mapeou como de risco, com contorno, e 377 são ocorrências atendidas, agrupadas por lugar. Somam-se 467 áreas de inundação do Instituto Geológico em 41 cidades, 11 pontos de Santos e 699 trechos de rodovia da ARTESP; nos demais municípios só há previsão, pluviômetro, aviso e relato.
- **Rota longa** considera também os pontos das cidades no meio do caminho, com a previsão da malha do estado (um ponto a cada ~30 km, mais grossa que a da cidade).
- **"Alagado agora"** vem só de relatos de usuários. Pluviômetro a até 3 km com chuva forte (10 mm em 1 h) põe o ponto em alerta, mas não marca a rua como alagada.
- **O app não calcula se uma rua vai alagar.** Alerta = lugar com registro de alagamento e chuva forte (10 mm em 1 h, classificação da OMM) medida ou prevista.
- **Ônibus e metrô pelo horário programado** (Transitous): sem atraso, posição ao vivo nem preço. Onde a fonte não tem linha, o app diz que não achou.
- **Navegação só com o app aberto na tela**: em segundo plano o GPS da página para.
- **Leitura de estação com relógio adiantado fica de fora**, porque não dá para dizer a idade dela.
- **Busca depende do OpenStreetMap**: comércios que só existem no Google não aparecem, e o número da porta só é exato quando o OSM tem o endereço.
- **Posição dos pluviômetros**: exata nas estações que o SP Águas publica; no resto do CEMADEN é aproximada pelo nome, e o mapa avisa. Estação sem posição não aparece.
- **Maré é de modelo** (Open-Meteo Marine, grade de ~5 km), não a tábua oficial da Marinha. Serve para dizer quando a maré está alta, não o valor exato no cais.
- **A previsão erra pancadas de verão**: na conferência com 196 pluviômetros ela não acertou nenhuma das 32 estações com 5 mm ou mais em 24 h (um dia só de amostra).
- **Serviços públicos gratuitos** (Open-Meteo, Valhalla, Photon, OpenFreeMap) têm limite de uso; a previsão fica em `server/data/cache.json` para reiniciar sem gastar o limite. Para produção seria preciso hospedar os próprios ou contratar.
- **Limite por dispositivo** usa um ID no `localStorage` + a rede (IP). O voto vale um por rede, então vizinhos no mesmo Wi-Fi contam como um. Barra spam casual, não um ataque, e atrás do proxy do Render o IP vem do cabeçalho dele (`TRUST_PROXY=1`).
- **Chuva pintada no mapa é só previsão**, interpolada. A medida aparece nos pluviômetros (camada própria) e no painel.
- **Trânsito só com chave da TomTom**: não há fonte aberta. Sem a chave, com a cota esgotada (o servidor para em 640 consultas por dia) ou com a TomTom fora do ar, o tempo vale para rua livre e o app escreve isso ao lado do número. Com ela, os pontos do trajeto são enviados à TomTom pelo servidor, sem identificar a pessoa. A navegação passo a passo não usa trânsito, porque os termos do plano não permitem. O plano gratuito é para avaliação: uso aberto ao público pede contrato.
- **Aviso no celular antes de sair** (Casa e Trabalho) ainda não existe.

## Documentação

- [Arquitetura](docs/ARQUITETURA.md)
- [Fontes de dados](docs/FONTES-DE-DADOS.md)
- [Decisões técnicas](docs/DECISOES.md)
- [Roteiro de apresentação](docs/APRESENTACAO.md)
- [Auditoria dos dados](docs/AUDITORIA-DADOS.md): o que é medido, previsão ou estimativa

## Licença

Código sob [MIT](LICENSE). Os dados seguem a licença de cada fonte, listada em [docs/FONTES-DE-DADOS.md](docs/FONTES-DE-DADOS.md).
