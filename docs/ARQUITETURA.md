# Arquitetura

## Visão geral

Dois processos locais: uma API Node pequena (porta 8787) e o front React servido pelo Vite (porta 5174, com proxy para `/api` e `/ws`). Em produção (`npm start`) a própria API serve o `dist/`.

```mermaid
sequenceDiagram
  participant U as Navegador
  participant A as API Node
  participant F as Fontes abertas
  U->>A: GET /api/regions (lista de cidades)
  U->>A: GET /api/region?region=campinas (ou ?at=lon,lat)
  U->>A: GET /api/conditions?region=campinas&period=agora
  A->>F: Open-Meteo (zonas + grade 7x5), Marine (litoral), CEMADEN, INMET (em paralelo, com cache)
  A-->>U: janelas por zona + grade de chuva + maré + pluviômetros + status de cada ponto + fontes
  U->>A: WS /ws?region=santos
  A-->>U: hello (relatos ativos)
  U->>A: GET /api/route?from&to&mode&period
  A->>F: Valhalla (rota mais rápida)
  A->>F: Valhalla com exclude_polygons (se cruzar ponto ativo)
  A-->>U: principal + alternativa + resultado
  U->>A: POST /api/reports
  A-->>U: 201
  A-->>U: WS report:new para todos
```

## Backend

- **Um arquivo por assunto.** `routes.js` valida o pedido e responde; `conditions.js` e `trip.js` fazem a conta; `live.js` cuida do que roda sozinho; `store.js` guarda cache, banco e relatos. Só a busca de endereço, os comércios e o tempo no ponto saem da rota direto para a fonte, pelo cache.
- **Despertador:** `lib/wake.js` diz quantos minutos antes acordar; o celular só pergunta (`GET /api/alarm`) e obedece. Assim a regra fica num lugar só, com teste. A origem `https://localhost` (telas dentro do app) é a única liberada no CORS.
- **Busca de endereço em dois caminhos:** o Photon recusa conexões do servidor publicado. Quando isso acontece, a API devolve os endereços da consulta (`direct`), o aparelho pergunta e o servidor só ordena.
- **Navegação:** `src/lib/nav.js` é a conta pura (onde estou no traçado, próxima manobra, o que falar), com teste; `useNavigation.js` liga GPS, voz e recálculo.
- **Sem framework HTTP.** `node:http` resolve as rotas da API (tabela `ROUTES`); a única dependência do servidor é `ws`.
- **Banco SQLite** (`node:sqlite`, `server/db.js`): relatos, chuva medida e previsões, em `server/data/chuva.db`. A cada 5 min o servidor grava o histórico.
- **Cache com stale-if-error** (`server/lib/cache.js`): se uma fonte cai, o app continua com o último dado bom e marca como desatualizado. Requisições simultâneas compartilham a mesma promessa.
- **fetch com timeout e retry exponencial** só para 429/5xx/rede (`server/lib/http.js`). Erros carregam o nome da fonte, que aparece na interface.
- **Validação na borda:** coordenadas, enums do relato, tamanho do corpo (4 KB), região dentro do retângulo atendido.
- **Atualização periódica:** a cada 5 min o servidor recarrega as fontes e avisa os clientes por WebSocket (`conditions:changed`). Heartbeat a cada 30 s derruba conexões mortas e expira relatos.

### Motor de risco (`server/lib/risk.js`)

Períodos: **Agora** (hora atual e as 2 seguintes, atravessando a meia-noite), Manhã (6h-12h), Tarde (12h-18h) e Noite (18h-24h), hoje ou amanhã conforme o relógio de Santos.

Para cada ponto e período:

1. Pega a previsão da zona do ponto (Orla, Centro, Zona Noroeste).
2. Pico e soma da chuva na janela:
   - alto: pico ≥ 8 mm/h ou soma ≥ 30 mm
   - médio: pico ≥ 5 mm/h ou soma ≥ 10 mm
   - baixo: pico ≥ 2 mm/h, soma ≥ 5 mm ou probabilidade ≥ 60%
3. Ponto sensível à maré + maré acima do quartil superior dos próximos dias + chuva ≥ 5 mm: sobe um nível.
4. Probabilidade máxima abaixo de 30%: limita a "baixo".
5. **Agora:** relato recente de "alagado"/"intransitável" a até raio + 150 m marca o ponto como alagado. Pluviômetro a até 3 km com chuva forte (10 mm em 1 h ou 15 mm em 3 h) sobe para médio; muito forte (20 ou 30 mm), para alto.

A mesma nota contínua (`server/lib/zones.js`) pinta as zonas do mapa, então mapa, pontos e rota não se contradizem. Calor: índice do NWS (temperatura + umidade).

Status final: `alagado` > `risco` (médio ou alto) > `normal`.

### Rotas (`server/sources/routing.js`)

1. Rota mais rápida no Valhalla e até duas alternativas.
2. Se ela cruza um ponto ativo (fora da origem/destino), pede outra com `exclude_polygons` para os pontos cruzados e os ativos a até 1,5 km, com o contorno simplificado para caber nos limites do servidor público (~10 km de perímetro e 100 vértices).
3. Sem caminho evitando tudo: tenta evitar só os cruzados.
4. Mede cada rota: pontos cruzados e minutos sob chuva, chuva forte e calor na hora em que a pessoa passa. Vence a que passa por menos ruas com relato de alagamento, depois por menos lugares que já alagaram e têm chuva forte; depois vale a regra de `RULE` (`server/lib/zones.js`): com chuva, cada registro evitado compensa até 5 min; sem chuva, a mais rápida.
5. Classifica: `livre`, `desvio`, `desvio-longo` (acima de +50% ou +12 min), `sem-desvio`, `ponta-em-risco`, e devolve os motivos (`why`) e a comparação de horários (`departures`).

## Qualidade

`npm run check` roda lint (`oxlint`, sem avisos), testes (`node:test`) e build. O teste da API sobe o servidor de verdade com `CHUVA_DATA` (pasta temporária) e `CHUVA_OFFLINE=1` (não busca nada fora sozinho), para nunca tocar no banco real. Os componentes de tela não têm teste automático: foram conferidos no navegador.

## Front

- **Dados separados da tela.** Cada hook em `src/lib/` cuida de um assunto (`useConditions`, `useRoute`, `useMeasurements`, `useLocation`); `cityNow` resume a cidade numa função pura, com teste. `App.jsx` só junta os hooks com a navegação, e os painéis (`HomePanel`, `RoutePanel`) só mostram.
- **Mapa em três partes:** `MapView.jsx` (ciclo de vida e animações), `layers.js` (camadas) e `popups.js` (cartões ao tocar).

- **Layout:** o mapa ocupa a tela inteira (`position: fixed`), tudo flutua sobre ele. No celular, uma folha inferior arrastável com três alturas (espiar, metade, quase cheia; a alça também funciona por clique e teclado). A partir de 900 px, a mesma folha vira painel fixo de 420 px **à direita**, e o centro do mapa é deslocado para o espaço livre (`map.setPadding`). Um único selo no topo (temperatura, chuva medida e há quanto tempo). Botão "Menu" em destaque no canto superior esquerdo; camadas só nas Configurações. Botão redondo de localização ao lado do painel; Relatar embaixo. Tema, lugares salvos, fontes e "como ler os dados" ficam no menu, que abre pela esquerda, do lado do botão (`SettingsDrawer`, `<dialog>` nativo).
- **Modos:** início ("Para onde?", Casa/Trabalho, chuva, e as listas recolhíveis de pontos e pluviômetros), busca em tela cheia e rota (cabeçalho origem/destino, transporte, cards de rota e a barra fixa "Seguir agora" / "Agendar viagem", `GoBar`). O Voltar do celular fecha uma camada por vez (`useBack`). `/baixar` é a página de download e não carrega o mapa. As camadas do mapa nunca somem; a rota entra por cima com bolhas de tempo ("Mais rápida", "Mais segura") e os dois cards ficam lado a lado.
- **Tema:** tokens CSS em `src/styles.css` (`[data-theme=claro|escuro]`) e paleta do mapa em `src/map/palette.js`. Ao trocar o tema o estilo base é recarregado e as camadas reinstaladas.
- **Ícones próprios** em SVG dois tons (`src/components/Icon.jsx`), coloridos por variável CSS para acompanhar o tema. Ícones do mapa (pontos, relatos, hachura) desenhados em canvas (`src/map/images.js`).
- **Lugares salvos:** `localStorage` (`chuva.places.v1`), sem conta e sem servidor.
- **Mapa:** estilo próprio escrito à mão (`src/map/style.js`) sobre tiles vetoriais OpenMapTiles do OpenFreeMap. As ruas dos pontos vêm pré-geradas de tiles z14 (`scripts/bake-lines.mjs` → `sp/trechos.json`, servido em `/api/region`); se faltar algum ponto, o cliente recorta dos tiles já carregados (`src/map/hazardStreets.js`). A chuva é uma imagem gerada em canvas por interpolação (`src/map/zoneField.js`).
- **Estados:** esqueleto ao carregar, mensagem com "Tentar de novo" em erro, texto de orientação no vazio, aviso de dado antigo, indicador de conexão ao vivo/reconectando.
- **Acessibilidade:** combobox WAI-ARIA na busca, grupos de rádio com setas no período e nos cards de rota, `<dialog>` nativo no relato e nas configurações, tabela oculta com os números da régua para leitor de tela, foco visível, alvos de toque de 48 px ou mais, `prefers-reduced-motion`. Estados nunca dependem só de cor: alagado tem hachura e ícone de ondas, risco tem tracejado e ícone de alerta, e todo status tem texto. Contraste de texto AA nos dois temas (menor valor: 4,9:1).

## Cidades

`server/regions/index.js` monta a região de cada município sob demanda, a partir de `server/regions/sp/` (contorno do IBGE, pontos oficiais e estações). Para dar curadoria própria a uma cidade, siga `server/regions/santos/`: zonas, pontos com evidência e ruas pré-geradas (`npm run bake:streets -- <cidade>`) têm prioridade sobre o que foi gerado.
