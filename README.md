# Chuva · Santos

Previsão de chuva por horário, pontos de alagamento e rotas que desviam deles. MVP local, começando por Santos (SP), com arquitetura preparada para outras cidades do estado.

> Foco em chuva, não em trânsito. A pessoa diz para onde vai e em que período do dia, e o app responde três perguntas: vai chover? onde costuma alagar no caminho? existe um desvio que não custe uma volta enorme?

## O que faz

- **Mapa sempre vivo**: a tela inicial já mostra a chuva como um campo contínuo sobre a cidade (previsão da grade + pluviômetros, interpolados), as ruas em risco pintadas inteiras em âmbar e as alagadas agora em azul elétrico com hachura. Ícones só aparecem de perto (zoom 14+). Cada camada liga e desliga no botão de camadas.
- **Uma resposta só, com horário**: "Calor forte até 17h. Sensação de até 38° às 13h. Horário menos quente: amanhã às 5h. Sem chuva prevista nas próximas 24 h.", com o hora a hora embaixo. Usa o pior ponto da cidade em cada hora.
- **Zonas de calor e chuva** no mapa, com os valores escritos, em três faixas de sensação térmica (27°, 32° e 41°).
- **Rota com motivo e melhor hora para sair**: diz o que a rota evita e compara sair agora e nas próximas 3 horas.
- **Relatos com voto**: "Ainda está" renova por 3 h; "Já passou" remove com dois votos a mais ou com o voto de quem relatou.
- **Topo ao vivo**: bolinha verde pulsando enquanto a conexão está ativa, temperatura e sensação do Open-Meteo.
- **Régua de chuva por hora** para Agora (próximas 3 h), manhã, tarde ou noite (hoje ou amanhã, automaticamente), com a maré embaixo de cada hora.
- **"Para onde?" e rotas lado a lado**: "Mais rápida" (com os pontos de risco que cruza) contra "Mais segura" ("Desvia N pontos, +X min"). O desvio só é oferecido se o acréscimo for razoável (até +50% ou +12 min). Quando não há desvio possível, aparece "Única rota" com o aviso.
- **Casa, Trabalho e lugares salvos** no próprio aparelho, sem conta. **SOS** com Defesa Civil (199), Bombeiros, SAMU e PM, e botão de compartilhar a localização.
- **Tema claro e escuro** com a mesma paleta (Rich Azure, Soft Teal, Pale Teal e branco); mobile com folha arrastável, desktop com painel lateral.
- **Chuva medida agora**: cartões por pluviômetro do CEMADEN com gráfico das últimas 6 h (barras) e a previsão das próximas 6 h (linha tracejada).
- **Listas recolhíveis** ("Onde alaga", "Chuva medida agora") fechadas por padrão, e um **menu lateral de Configurações** com tema, lugares salvos e "De onde vêm os dados".
- **Histórico por rua só com fonte**: cada ponto mostra quantos registros em notícias existem e o link. Não há base oficial aberta por rua para Santos, então o app não inventa frequência.
- **Relatos em tempo real** via WebSocket: qualquer pessoa marca se chove e o nível da água; aparece para todos na hora e some em 3 h. Limite por dispositivo contra spam.
- **Fonte e horário visíveis** para cada dado, com aviso quando a fonte falha e o app mostra o último dado válido.

## Como rodar (Windows)

Requisitos: Node.js 22.12 ou mais novo (testado com 24.21).

```powershell
cd chuva-santos
npm install
npm run dev
```

Abra http://localhost:5173. O comando sobe a API (porta 8787) e o front (porta 5173) juntos; `Ctrl+C` encerra os dois.

Outros comandos:

| Comando | O que faz |
|---|---|
| `npm test` | 39 testes (resposta com horário, melhor hora para sair, votos, risco, período Agora, grade de chuva, série dos pluviômetros, ruas dos pontos, CEMADEN, cache, relatos, rotas) |
| `npm run build` e depois `npm start` | Versão de produção num processo só, em http://localhost:8787 |
| `npm run bake -- santos` | Regera a posição aproximada dos pluviômetros (Nominatim, 1 req/s) |
| `npm run bake:streets -- santos` | Regera a geometria das ruas de cada ponto de alagamento a partir dos tiles OSM (zoom 14) |

Não precisa de chave de API nem `.env`. Todas as fontes são abertas.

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
  C --> CEM[CEMADEN pluviômetros]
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
| Previsão por hora (3 zonas da cidade) | Open-Meteo | previsão | cache 15 min |
| Nível do mar / maré | Open-Meteo Marine | previsão de modelo | cache 60 min |
| Chuva medida | CEMADEN (46 estações em Santos, São Vicente, Guarujá e Cubatão) | medido, a cada 10 min | cache 5 min |
| Chuva no mapa | Open-Meteo, grade de 7 x 5 pontos, + pluviômetros no período Agora | previsão + medido, interpolado | cache 15 min |
| Temperatura e vento | Open-Meteo (`current`) | modelo, hora atual | cache 15 min |
| Pontos de alagamento | Curadoria de notícias e Decreto 7.804/2017 | histórico | estático |
| Relatos | Usuários do app | colaborativo | tempo real |
| Mapa base | OpenFreeMap (OpenStreetMap) | — | — |
| Rotas | Valhalla público (FOSSGIS) | — | cache 5 min |
| Busca de lugar e endereço, nome de ponto no mapa | Photon (Komoot), busca e reverso | — | cache 24 h |

O que foi testado em cada fonte, formatos e o que ficou de fora (INMET) estão em [docs/FONTES-DE-DADOS.md](docs/FONTES-DE-DADOS.md).

## Estrutura

```
chuva-santos/
├─ server/                 API Node (sem framework; só a lib "ws")
│  ├─ index.js             rotas HTTP, WebSocket, atualização periódica
│  ├─ config.js            TTLs, limites de relato e de desvio
│  ├─ reports.js           validação, limite por dispositivo, expiração
│  ├─ lib/                 cache, fetch com retry, geometria, motor de risco
│  ├─ sources/             um arquivo por fonte externa
│  ├─ regions/santos/      tudo que é específico da cidade (zonas, pontos, estações)
│  └─ tests/               node:test
├─ src/                    front React
│  ├─ map/                 estilo claro/escuro, paleta, ícones do mapa, ruas pintadas por risco
│  ├─ components/          folha, busca, cards de rota, régua, camadas, SOS, relato, ícones próprios
│  └─ lib/                 cliente da API, WebSocket com reconexão, lugares salvos, tema, formatação
├─ shared/                 consulta ao Photon, usada pelo servidor e pelo front como reserva
├─ scripts/                dev (sobe tudo), bake-region (posição das estações), bake-streets (ruas dos pontos)
└─ docs/                   arquitetura, fontes, decisões, roteiro de apresentação
```

## Limitações conhecidas

- **Pontos de alagamento são históricos**, não há fonte aberta em tempo real da Prefeitura de Santos. Cada ponto tem link para a evidência. A lista é curta (10 pontos) e precisa da validação de quem conhece a cidade.
- **"Alagado agora"** vem só de relatos de usuários. Pluviômetro com chuva muito forte perto (20 mm ou mais na última hora, até 2 km) aumenta o "pode alagar", mas não marca a rua como alagada.
- **"Pode alagar" é estimativa nossa** (previsão + maré nos pontos que já alagaram), não calibrada. Ver [auditoria](docs/AUDITORIA-DADOS.md).
- **Busca depende do OpenStreetMap**: comércios que só existem no Google não aparecem, e o número da porta só é exato quando o OSM tem o endereço.
- **Posição dos pluviômetros é aproximada**: o endpoint público do CEMADEN não traz coordenadas, então o nome da estação é geocodificado (bairro ou morro). 32 de 46 foram localizados.
- **Maré é de modelo** (Open-Meteo Marine, grade de ~5 km), não a tábua oficial da Marinha. Serve para dizer quando a maré está alta, não o valor exato no cais.
- **Risco previsto é uma heurística transparente** (pico e soma de chuva + maré alta em pontos sensíveis), documentada em `server/lib/risk.js`. Não foi calibrada com histórico.
- **Serviços públicos gratuitos** (Valhalla, Photon, OpenFreeMap) têm limite de uso; para produção seria preciso hospedar os próprios.
- **Limite por dispositivo** usa um ID no `localStorage` + IP. Barra spam casual, não um ataque.
- **Chuva no mapa é previsão + medição interpolada**, não radar: o radar aberto disponível (RainViewer) só vai até zoom 7, que não mostra bairro. A grade do Open-Meteo tem ~2,7 km entre pontos; o campo é suavizado com kernel gaussiano, então mostra tendência por bairro, não por quarteirão.
- **Gráfico dos pluviômetros**: o CEMADEN público só dá acumulados (1, 3, 6 h...), não série hora a hora. A última hora é medida; de −6 a −2 h as barras são a média de cada faixa, e isso está escrito no card.
- **Sem trânsito ao vivo**: não há fonte aberta de trânsito para Santos. A rota diz "se alagar, o trânsito para" com base nos pontos que cruza.
- **SOS não envia nada sozinho**: abre a discagem e o compartilhamento do próprio aparelho. Círculos de pessoas e aviso de chegada ficaram para depois.
- **Zonas de risco de furto** (SSP-SP) aparecem como camada desativada, reservada para a próxima etapa.

## Documentação

- [Arquitetura](docs/ARQUITETURA.md)
- [Fontes de dados](docs/FONTES-DE-DADOS.md)
- [Decisões técnicas](docs/DECISOES.md)
- [Roteiro de apresentação](docs/APRESENTACAO.md)
- [Auditoria dos dados](docs/AUDITORIA-DADOS.md): o que é medido, previsão ou estimativa
