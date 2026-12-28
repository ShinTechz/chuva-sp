# Teste com o passado (28/12/2026)

Pergunta: se o app estivesse no ar de setembro a novembro de 2026 na capital, o que ele teria recomendado, e o que aconteceu?

## Como foi feito
- **O que aconteceu (só usado na correção):** os 248 alagamentos que o [CGE](https://www.cgesp.org/v3/alagamentos.jsp) publicou em 32 dos 91 dias, com rua, início e fim. 138 (56%) foram localizados no mapa; os outros ficaram fora das contas por lugar.
- **O que o app sabia:** 660 lugares com registro até 31/08/2026, a chuva medida até a hora da saída e a previsão arquivada do Open-Meteo.
- **Rotas:** 60 trajetos de carro sorteados antes de olhar o resultado (4 a 14 km), saindo em cada uma das 141 horas com alagamento ativo, com o código real do app. A regra não foi mexida para melhorar a nota.

## Resultado
| Pergunta | Chance antiga (best match) | Chance nova (ICON) |
|---|---|---|
| Alagamentos com a regra de chuva ligada na hora cheia antes de começarem | 127 de 138 (92%) | 101 de 138 (73%) |
| Dias com alagamento em que a regra ligou | 31 de 32 | 30 de 32 |
| Dias sem alagamento em que a regra ligou à toa | 53 de 59 (90%) | 24 de 59 (41%) |
| Viagens em que a rota mais rápida pegaria alagamento e a recomendada escapou | 20 de 218 (9%) | 17 de 218 (8%) |
| Custo médio por viagem (amostra de 211) | 0,5 min | 0,4 min |

Em 147 das 218 viagens havia, entre as rotas comparadas, uma sem alagamento. Em 2 das 425 viagens avaliadas a recomendada pegou alagamento que a mais rápida evitava.

**Alerta "já alagou e tem chuva forte":** apareceu perto de 32 dos 138 alagamentos (23%). Das 11.663 combinações de lugar e hora em alerta, só 43 tinham alagamento localizado a até 500 m. Outras 7.278 não dá para julgar: havia ocorrência sem posição na mesma hora.

## Por que erra
O app conhece os lugares errados. Só 21% dos lugares que alagaram ficavam a até 300 m de um registro antigo; uma rua qualquer das rotas fica em 11% dos casos. O histórico do CGE ajudaria: 15 dos 33 lugares que alagaram em novembro (45%) ficavam a até 150 m de um ponto que o CGE já tinha registrado em setembro ou outubro.

## O que mudou no app
A chance de chuva passou a vir do ICON (DWD). Contra os pluviômetros a até 8 km do centro da capital, quando o best match dizia 60 a 80% choveu em 20% das medições; no ICON, em 44%. O ICON também errou menos nas duas metades do período (nota Brier 0,130 e 0,113, contra 0,218 e 0,221; menor é melhor).

## Duração real
Nos 227 alagamentos com fim registrado, a mediana foi 81 min; metade durou entre 31 min e 3 h. É o tempo do ponto alagado, não o tempo parado no trânsito.

## Limites
- Só capital, carro e três meses. As 218 viagens vêm de 30 trajetos em 16 dias, então se repetem muito.
- O sentido da via foi ignorado, e alagamento sem hora de fim contou até meia-noite.
- A escolha do ICON usou o mesmo período do teste. O limite de 2 mm/h foi definido antes com dados do ano todo; só com janeiro a agosto, o salto aparece a partir de 3 mm/h (6% dos dias entre 2 e 3, 38% entre 3 e 5).
- A previsão arquivada junta as rodadas mais recentes de cada hora: pode ser um pouco melhor que a disponível na saída.
