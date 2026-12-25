# Arquitetura

## Visão geral

Dois processos locais: uma API Node pequena (porta 8787) e o front React servido pelo Vite (porta 5173, com proxy para `/api` e `/ws`). Em produção (`npm start`) a própria API serve o `dist/`.

```mermaid
sequenceDiagram
  participant U as Navegador
  participant A as API Node
  participant F as Fontes abertas
  U->>A: GET /api/regions
  U->>A: GET /api/conditions?period=agora
  A->>F: Open-Meteo (3 zonas + grade 7x5), Marine, CEMADEN (em paralelo, com cache)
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

- **Sem framework HTTP.** `node:http` resolve 7 rotas; a única dependência é `ws`.
- **Cache com stale-if-error** (`server/lib/cache.js`): se uma fonte cai, o app continua com o último dado bom e marca como desatualizado. Requisições simultâneas compartilham a mesma promessa.
- **fetch com timeout e retry exponencial** só para 429/5xx/rede (`server/lib/http.js`). Erros carregam o nome da fonte, que aparece na interface.
- **Validação na borda:** coordenadas, enums do relato, tamanho do corpo (4 KB), região dentro do retângulo atendido.
- **Atualização periódica:** a cada 5 min o servidor recarrega as fontes e avisa os clientes por WebSocket (`conditions:changed`). Heartbeat a cada 30 s derruba conexões mortas e expira relatos.

### Motor de risco (`server/lib/risk.js`)

Períodos: **Agora** (hora atual e as 2 seguintes, atravessando a meia-noite), Manhã (6h-12h), Tarde (12h-18h) e Noite (18h-24h), hoje ou amanhã conforme o relógio de Santos.

Para cada ponto e período:

1. Pega a previsão da zona do ponto (Orla, Centro, Zona Noroeste).
2. Pico e soma da chuva na janela:
   - alto: pico ≥ 15 mm/h ou soma ≥ 30 mm
   - médio: pico ≥ 8 mm/h ou soma ≥ 15 mm
   - baixo: pico ≥ 3 mm/h ou soma ≥ 5 mm
3. Ponto sensível à maré + maré acima do quartil superior dos próximos dias + chuva ≥ 5 mm: sobe um nível.
4. Probabilidade máxima abaixo de 30%: limita a "baixo".
5. **Agora:** relato recente de "alagado"/"intransitável" a até raio + 150 m, ou pluviômetro a até 3 km com ≥ 20 mm na última hora, marca o ponto como alagado.

Status final: `alagado` > `risco` (médio ou alto) > `normal`.

### Rotas (`server/sources/routing.js`)

1. Rota mais rápida no Valhalla.
2. Se ela cruza um ponto ativo (fora da origem/destino), pede outra rota com `exclude_polygons` para os pontos cruzados e os ativos a até 1,5 km do trajeto, respeitando o limite de perímetro do servidor público.
3. Sem caminho evitando tudo: tenta evitar só os cruzados.
4. Classifica: `livre`, `desvio`, `desvio-longo` (acima de +50% ou +12 min), `sem-desvio`, `ponta-em-risco`.

## Front

- **Layout:** o mapa ocupa a tela inteira (`position: fixed`), tudo flutua sobre ele. No celular, uma folha inferior arrastável com três alturas (espiar, metade, quase cheia; a alça também funciona por clique e teclado). A partir de 900 px, a mesma folha vira painel fixo de 420 px **à direita**, e o centro do mapa é deslocado para o espaço livre (`map.setPadding`). Um único selo no topo (ao vivo, chuva medida, temperatura e vento). Botões redondos de menu, camadas, localização e SOS numa coluna ao lado do painel; Relatar embaixo. Tema, lugares salvos, fontes e "como ler os dados" ficam no menu, que abre pela direita (`SettingsDrawer`, `<dialog>` nativo).
- **Modos:** início ("Para onde?", Casa/Trabalho, chuva, e as listas recolhíveis de pontos e pluviômetros), busca em tela cheia e rota (cabeçalho origem/destino, carro/a pé, período, cards de rota). As camadas do mapa nunca somem; a rota entra por cima com bolhas de tempo ("Mais rápida", "Mais segura") e os dois cards ficam lado a lado.
- **Tema:** tokens CSS em `src/styles.css` (`[data-theme=claro|escuro]`) e paleta do mapa em `src/map/palette.js`. Ao trocar o tema o estilo base é recarregado e as camadas reinstaladas.
- **Ícones próprios** em SVG dois tons (`src/components/Icon.jsx`), coloridos por variável CSS para acompanhar o tema. Ícones do mapa (pontos, relatos, hachura) desenhados em canvas (`src/map/images.js`).
- **Lugares salvos:** `localStorage` (`chuva.places.v1`), sem conta e sem servidor.
- **Mapa:** estilo próprio escrito à mão (`src/map/style.js`) sobre tiles vetoriais OpenMapTiles do OpenFreeMap. As ruas dos pontos vêm pré-geradas de tiles z14 (`scripts/bake-streets.mjs` → `flood-streets.json`, servido em `/api/regions`); se faltar algum ponto, o cliente recorta dos tiles já carregados (`src/map/hazardStreets.js`). A chuva é uma imagem gerada em canvas por interpolação (`src/map/rainField.js`).
- **Estados:** esqueleto ao carregar, mensagem com "Tentar de novo" em erro, texto de orientação no vazio, aviso de dado antigo, indicador de conexão ao vivo/reconectando.
- **Acessibilidade:** combobox WAI-ARIA na busca, grupos de rádio com setas no período e nos cards de rota, `<dialog>` nativo no relato e no SOS, tabela oculta com os números da régua para leitor de tela, foco visível, alvos de toque de 48 px ou mais, `prefers-reduced-motion`. Estados nunca dependem só de cor: alagado tem hachura e ícone de ondas, risco tem tracejado e ícone de alerta, e todo status tem texto. Contraste de texto AA nos dois temas (menor valor: 4,9:1).

## Como adicionar outra cidade de SP

1. Copie `server/regions/santos/` para `server/regions/<cidade>/`.
2. Troque centro, retângulo, zonas, ponto de maré (ou remova o fator maré), códigos IBGE do CEMADEN e os pontos de alagamento.
3. Registre em `server/regions/index.js`.
4. Rode `npm run bake -- <cidade>` para posicionar os pluviômetros e `npm run bake:streets -- <cidade>` para gravar as ruas dos pontos.
