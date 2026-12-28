# Roteiro de apresentação (5 a 7 minutos)

## 1. Problema (30 s)
Santos alaga com chuva forte somada à maré alta. Os apps de trânsito mostram engarrafamento, não água. A pergunta de quem vai sair é outra: "vai chover no horário em que eu passo, e meu caminho alaga?"

## 2. Demo (3 min)
> Se não estiver chovendo no dia, faça o passo 6 (relato de alagamento na Rua Campos Melo) antes do passo 4: o ponto vira "alagado agora", a rua ganha hachura azul e a rota passa a desviar.

1. Abra o app. Sem tocar em nada, o mapa já mostra onde chove (campo azul contínuo), as ruas em risco pintadas em âmbar e o topo "Ao vivo" pulsando, com temperatura e vento.
2. Na folha, mostre a régua **Agora**: próximas 3 horas, uma coluna por hora com a maré embaixo. Troque para **Noite**: o app sabe se é hoje ou amanhã e o mapa muda junto.
3. Toque em **Para onde?**, busque **Praiamar** (aparece como Shopping, com endereço). Origem: toque no mapa; o app dá o nome da rua. As camadas continuam e a rota entra por cima.
4. Mostre os dois cards lado a lado: "Mais rápida" (passa por pontos de risco) contra "Mais segura" ("Desvia 2 pontos, +1 min"). Toque no outro card: o mapa troca a rota destacada.
   Par que gera desvio no teste: origem perto de -46.325, -23.950 (Vila Mathias) e destino perto de -46.300, -23.985 (Ponta da Praia), via "Escolher no mapa".
5. **Casa e Trabalho**: salve a Casa, volte ao início e mostre que fica no aparelho, sem conta.
6. Em outra aba ou no celular, toque em **Relatar**, marque o ponto como alagado. Aparece na outra aba na hora, a rua ganha hachura e o topo vira "1 ponto alagado".
7. Troque para o **tema escuro** e abra o **SOS** (199 Defesa Civil, compartilhar localização).
8. Abra **Chuva medida agora**: cada pluviômetro tem o gráfico medido nas últimas horas e a linha da previsão.
9. Abra o **menu** (botão de três linhas, ao lado do painel) > **De onde vêm os dados**: cada dado mostra de onde veio e há quanto tempo.

## 3. Dados (1 min)
- Fontes abertas, sem chave: Open-Meteo (previsão por zona, grade de chuva do mapa e maré), CEMADEN (pluviômetros a cada 10 min).
- Radar descartado: o RainViewer gratuito só vai até zoom 7 e o REDEMET pede chave. A grade do Open-Meteo mostra a chuva por bairro.
- O que não deu: INMET exige token e não tem estação em Santos; Overpass caiu nos testes. Mostre como contornei (`bake:lines` lê os tiles OSM em z14 e grava o trecho de rua de cada ponto).
- Honestidade dos dados: pontos históricos com link para a notícia, posição de pluviômetro marcada como aproximada, aviso quando a fonte falha.

## 4. Engenharia (1 min)
- Cache com stale-if-error: se uma fonte cai, o app continua com o último dado válido e avisa no painel de fontes.
- Rotas com polígonos a evitar no Valhalla e regra de desvio aceitável (+50% ou +12 min).
- 88 testes, inclusive da API, e um comando só (`npm run check`) para lint, testes e build. Arquitetura por região: outra cidade é uma pasta de configuração.

## 5. Próximos passos (30 s)
Aviso no celular quando o trajeto salvo entrar em risco, tábua oficial de maré, camada de furtos da SSP-SP, validação dos pontos com a Defesa Civil.

## Perguntas prováveis
- **Por que não ML?** Não há histórico rotulado de alagamentos por rua. Uma regra explicável é mais honesta e testável.
- **E se o Valhalla cair?** A rota falha com mensagem e botão de tentar de novo; previsão, pontos e relatos continuam.
- **Escala?** Cache e relatos iriam para Redis, rotas e tiles para servidores próprios.
