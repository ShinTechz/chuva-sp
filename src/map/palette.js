// Paleta do Shinro: Rich Azure #1B4965, Soft Teal #62B6CB, Pale Teal #BEE9E8, branco.
// Cores de estado ficam FORA da família azul-petróleo para saltar no mapa:
// alagado = azul elétrico com hachura, risco = âmbar tracejado.
// Já alagou, sem alerta = Aqua Splash (Pantone 14-4812 TCX, aproximado em tela por #85CED1) com contorno escuro, para saltar nos dois temas.
export const THEMES = {
  claro: {
    land: '#F3F8F8', landuse: '#ECF3F4', park: '#DDF0E6', water: '#BEE9E8', waterLine: '#9fd8d7', waterLabel: '#2f7f8f',
    building: '#E3ECEE', buildingLine: '#d5e1e4',
    road: '#FFFFFF', roadCasing: '#D3DFE3', roadMajor: '#FFFFFF', roadMajorCasing: '#BFD0D6', rail: '#c5d3d8',
    label: '#4A6A7D', labelStrong: '#1B4965', halo: '#FFFFFF',
    route: '#1B4965', routeOther: '#8FB3C4', routeCasing: '#FFFFFF',
    flood: '#2B2EFF', risk: '#E89B0C', riskInk: '#6B4100', known: '#85CED1', knownCasing: '#1B4965', rain: ['rgba(98,182,203,0)', 'rgba(98,182,203,0.42)', 'rgba(46,134,171,0.55)', 'rgba(27,73,101,0.62)'],
    point: '#1B4965', pointFill: '#FFFFFF',
  },
  escuro: {
    land: '#0E1F2B', landuse: '#10232F', park: '#0F2A26', water: '#12354A', waterLine: '#184760', waterLabel: '#7fc3d3',
    building: '#152B39', buildingLine: '#1b3546',
    road: '#26404F', roadCasing: '#0E1F2B', roadMajor: '#335466', roadMajorCasing: '#0E1F2B', rail: '#2b4757',
    label: '#A7C7D3', labelStrong: '#EAF7F7', halo: '#0E1F2B',
    route: '#BEE9E8', routeOther: '#4C7486', routeCasing: '#0E1F2B',
    flood: '#6E73FF', risk: '#F5B53D', riskInk: '#3A2600', known: '#85CED1', knownCasing: '#0E1F2B', rain: ['rgba(98,182,203,0)', 'rgba(98,182,203,0.42)', 'rgba(98,182,203,0.6)', 'rgba(190,233,232,0.62)'],
    point: '#BEE9E8', pointFill: '#0E1F2B',
  },
};
