# Auditoria do que o app afirma (16/12/2026)

Cada afirmação da interface, de onde vem e o que mudou depois da revisão.

| O que aparece | Tipo | Fonte | Situação |
|---|---|---|---|
| "Chovendo agora" no topo | medido | CEMADEN, pluviômetros **da cidade de Santos** | **Corrigido.** Antes contava as 46 estações da Baixada ("Chovendo em 15 pluviômetros"), mas só 2 delas ficam em Santos. |
| Chuva por hora ("Chuva moderada das 15h às 18h") | previsão | Open-Meteo, 3 pontos (Orla, Centro, Zona Noroeste) | Mantido, com rótulo "chuva prevista". A resolução do modelo é de alguns km: diz a tendência do bairro, não da rua. |
| Temperatura e vento no topo | previsão de modelo | Open-Meteo `current` | Mantido. Não é estação meteorológica. |
| Maré ("maré alta às 16h") | previsão de modelo | Open-Meteo Marine, ponto a ~5 km da costa | **Fraco.** A amplitude do modelo (~0,8 m no dia testado) é menor que a da tábua do porto. O horário serve, a altura não. Rótulo "maré prevista". |
| "Pode alagar" numa rua | **estimativa nossa** | previsão de chuva + maré + lista de pontos | **Rebaixado** de "Risco" para "Pode alagar (estimativa)". A maré só pesa quando há chuva moderada até 1 h de uma hora de maré alta (antes bastava ter maré alta em qualquer hora da janela). Não é calibrada com histórico. |
| "Alagado agora" | relato | relatos de quem usa o app | **Corrigido.** Antes um pluviômetro a até 3 km com 20 mm/h marcava a rua como alagada. Pluviômetro não mede água na rua: agora isso só sobe o "pode alagar" e aparece como "medido: X mm a Y km". |
| Lista de pontos que já alagaram | histórico | 3 notícias (Diário do Litoral 2019 e 2025, Band 2025) e o decreto 7.804/2017 | **Conferido**: as três notícias citam as ruas atribuídas a elas. **Removido** o ponto da Av. Rei Pelé (Ponta da Praia): o decreto fala de ressaca, não de alagamento por chuva. Ficam 10 pontos. |
| "Sensível à maré" por ponto | suposição nossa | decreto cita Zona Noroeste e Orla como suscetíveis | Documentado como suposição. Precisa de validação local. |
| Tempo de rota | cálculo | Valhalla sobre OpenStreetMap | **Rótulo novo**: "sem trânsito". Removido "Se alagar, o trânsito para", que não tinha fonte. |
| Desvio "Mais segura" | cálculo + estimativa | Valhalla evitando os pontos marcados como "pode alagar" | Depende da estimativa acima. |
| Gráfico dos pluviômetros | medido (última hora) e média (−6 a −2 h) | CEMADEN só dá acumulados | Mantido, o card explica as médias. |
| Posição dos pluviômetros | aproximada | nome da estação geocodificado | Mantido, marcado como aproximado. 14 de 46 sem posição. |
| Busca de lugares | dado aberto | Photon (OpenStreetMap) | **Limite**: comércio que só existe no Google (ex.: imobiliárias pequenas) não aparece. Número da porta só é exato quando o OSM tem o endereço; senão o app avisa e leva ao trecho da rua. |
