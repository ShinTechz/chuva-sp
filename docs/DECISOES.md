# Decisões técnicas

| Decisão | Alternativas | Por quê |
|---|---|---|
| Node puro (`node:http`) + `ws` | Express, Fastify | 7 rotas não justificam framework. Menos dependências, menos superfície. |
| React + Vite | Next, Svelte | Mesma stack do portfólio; o app é uma tela só, sem SSR. |
| MapLibre GL 5 com estilo próprio | Leaflet, Google Maps, MapLibre 6 | Vetorial, estilo totalmente controlável, sem chave. Fiquei na linha 5 por ser a API madura que conheço bem; a 6 saiu em julho/2026. |
| OpenFreeMap | MapTiler, Stadia | Gratuito e sem chave, ideal para rodar local e mostrar em entrevista. |
| Valhalla | OSRM, OpenRouteService | Aceita polígonos a evitar no servidor público sem chave. OSRM não tem "avoid areas"; ORS pede chave. |
| Ruas dos pontos pré-geradas dos tiles z14 (`bake:lines`) | Overpass, recorte só no navegador | Overpass caiu nos testes. O recorte no navegador dependia dos tiles na tela: em zoom de cidade (z12) o OpenFreeMap quase não traz nomes de rua, e só apareciam trechos curtos. O script lê os mesmos tiles em z14 uma vez e grava a rua inteira; o recorte no navegador ficou como reserva. |
| Campo de chuva interpolado (canvas) | Heatmap do MapLibre, círculos | O heatmap soma pontos e desenha "bolinhas em fila" sobre uma grade regular. Um kernel gaussiano normalizado gera uma superfície contínua, mistura grade e pluviômetros e vira uma imagem só no mapa. |
| Série do pluviômetro derivada dos acumulados | Série horária de outra fonte | O endpoint público do CEMADEN só dá acumulados. Derivar médias por faixa é honesto se estiver escrito no card; inventar a curva não seria. |
| Histórico só com notícia citada | Frequência estimada, "sempre alaga" | Não há base oficial aberta por rua em Santos. Mostrar "N registros em notícias de AAAA a AAAA" com link é verificável. |
| Cache em memória com stale-if-error | Redis | Um processo local. Redis entra quando houver mais de uma instância. |
| Relatos em memória + arquivo JSON | SQLite, Postgres | Dados efêmeros (3 h). Arquivo só para não perder relatos ao reiniciar. |
| Relato entra por POST, sai por WebSocket | Só WebSocket | POST dá validação, status HTTP e limite por dispositivo de forma simples; WS fica só para difusão. |
| Heurística de risco explícita | Modelo de ML | Sem histórico rotulado de alagamentos. Regra simples, testada e explicável na interface ("pico de 8 mm/h, maré alta"). |
| Sem Neo4j | Grafo de ruas próprio | O motor de rotas já resolve; um grafo próprio seria custo sem ganho no MVP. |
| Grade de chuva do Open-Meteo no mapa | Radar RainViewer, REDEMET | O radar aberto só vai até zoom 7 (não mostra bairro) e o REDEMET pede chave. A grade 7x5 sai numa chamada e mostra onde vai chover na cidade. |
| Folha inferior + painel lateral | Duas colunas fixas | Mapa sempre visível no celular, padrão que as pessoas já conhecem de apps de navegação; no desktop a folha vira painel sem mudar o conteúdo. |
| Lugares salvos no aparelho | Conta de usuário | Casa e Trabalho resolvem o uso diário sem login, sem dado pessoal no servidor. |
| Aparelho busca a previsão quando o servidor é recusado | Pagar o Open-Meteo, trocar de hospedagem | O limite gratuito do Open-Meteo conta por endereço, e no Render o endereço é dividido com outros sites (HTTP 429). O aparelho pergunta com o endereço dele, em coordenadas arredondadas a cerca de 1 km, e o servidor faz a conta. Vale para a cidade, as rotas, o despertador e as zonas do mapa. O que ele manda só vale para a própria resposta, nunca entra no cache. |
| MET Norway como previsão reserva | Ler a página do Google ("tempo agora") | O `robots.txt` do Google proíbe robôs em `/search`, a página muda sem aviso e não traz a chuva hora a hora ao longo da rota. O MET Norway é uma API aberta, com licença e formato estável. Entra só quando a principal falha, e o app diz que é a reserva. |
| Empresas da Overture Maps no servidor | API paga (Google, HERE), só o OpenStreetMap | Faltavam empresas na busca. A base é aberta, sem chave e sem consulta de rede. Ela não diz quando a empresa foi vista e pode trazer endereço antigo: por isso entram só as de confiança alta, o endereço aparece na lista e a pessoa confere o pino no mapa antes de usar. |
| Chuva conta como atraso no despertador | Contar só o desvio da rota | Quase nenhuma viagem muda de rota por chuva, mas toda viagem fica mais lenta. Usamos o maior valor da faixa publicada pela [FHWA](https://ops.fhwa.dot.gov/weather/q1_roadimpact.htm) (EUA) para via expressa: 13% a menos de velocidade com chuva fraca e 16% com forte. É estimativa, não medição daqui, e só vale para carro. |
| Trânsito da TomTom sobre as rotas do Valhalla | Rotas da própria TomTom | O desvio de alagamento continua sendo nosso; a TomTom só mede o tempo de cada caminho. Rota que ela não reconhece (comprimento mais de 10% diferente) sai da comparação, e se ela falhar todas voltam ao tempo de rua livre, porque tempos com e sem trânsito não se comparam. |
| Conferência desde 4 horas antes do despertador | Só na última hora | A chuva da madrugada aparece cedo, e o horário vai e volta com ela. De 30 em 30 minutos, e de 15 em 15 na última hora e pouco. O aviso de mudança chega sem som, para não acordar antes da hora. |
| Previsão em 3 zonas | 1 ponto, grade fina | Santos tem comportamento diferente na orla, centro e Zona Noroeste; 3 pontos numa chamada só. |
| Região como pasta de configuração | Constantes no código | Atende o requisito de servir o estado inteiro sem reescrever nada. |

## Tipografia, cor e forma

- **Rubik** (variável) em tudo: cantos arredondados que combinam com a proposta amigável, boa leitura em tamanhos pequenos e algarismos tabulares nas horas e minutos.
- **Paleta** escolhida pelo Shinro, usada nos dois temas: Rich Azure `#1B4965` para texto e botões principais, Soft Teal `#62B6CB` só em ícones e detalhes (2,3:1 no branco, não passa como texto), Pale Teal `#BEE9E8` em superfícies e branco. No escuro os papéis se invertem: fundo `#0B1A24`, texto `#EAF7F7`, botão principal em Pale Teal.
- **Estados fora da família azul-petróleo** para saltar no mapa: alagado em azul elétrico (`#2B2EFF` / `#6E73FF`) com hachura, risco em âmbar (`#E89B0C` / `#F5B53D`) tracejado. A chuva usa o próprio Soft Teal em mancha translúcida, então nunca se confunde com os estados.
- **Forma amigável:** cartões com 26 px de raio, botões de 52 px de altura, chips e cards de rota grossos, botões redondos flutuantes. Referência de tom: apps de navegação e de família, sem copiar ícones nem identidade.
- Movimento com função: a folha sobe, as listas abrem com altura animada, os cards entram em sequência curta ao trocar de tela, botões respondem ao toque e a bolinha "ao vivo" pulsa. Tudo some com `prefers-reduced-motion`.
