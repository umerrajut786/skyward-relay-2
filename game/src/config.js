// Emberline Courier — mission definitions and shared tuning constants.
// A dusk mail run: thread the beacon rings in order, mind fuel and hull,
// then put the little courier plane back on the home strip.

export const WORLD = {
  runway: { x: 0, y: -1400, length: 720, width: 46, heading: 0 },
  ceiling: 950,
  stallSpeed: 34,
  cruiseSpeed: 92,
  maxSpeed: 168,
  gravity: 9.81,
};

export const MISSIONS = [
  {
    id: 1,
    name: 'First Light Post',
    brief: 'Six dawn beacons over the river fields, then home for tea.',
    rings: 6,
    fuel: 100,
    wind: 2.5,
    palette: 'dawn',
    parTime: 210,
    ringRadius: 58,
  },
  {
    id: 2,
    name: 'Emberline Express',
    brief: 'Eight sunset rings between the pine ridges. Gusts off the lake.',
    rings: 8,
    fuel: 88,
    wind: 5.5,
    palette: 'dusk',
    parTime: 260,
    ringRadius: 50,
  },
  {
    id: 3,
    name: 'Lantern Run',
    brief: 'Ten night beacons, thin fuel, a crosswind on final. Good luck.',
    rings: 10,
    fuel: 76,
    wind: 8.5,
    palette: 'night',
    parTime: 320,
    ringRadius: 44,
  },
];

export const PALETTES = {
  dawn: {
    skyTop: '#2e4a7a', skyMid: '#7fa6c9', skyLow: '#f6c98b', sun: '#fff3c4',
    ground: '#5d7d43', fieldA: '#7d9b4e', fieldB: '#c2a15c', fieldC: '#4e6e3e',
    river: '#4f83a8', ridge: '#54657a', snow: '#eef3f7', fog: 'rgba(246,201,139,0.16)',
    cloud: 'rgba(255,244,224,0.85)', townRoof: '#8a4a38', townWall: '#e8d9b8',
  },
  dusk: {
    skyTop: '#241f4e', skyMid: '#7a4470', skyLow: '#f08a4b', sun: '#ffd98a',
    ground: '#4a5d3a', fieldA: '#66763e', fieldB: '#a87f45', fieldC: '#3d5433',
    river: '#3f6d94', ridge: '#463d5e', snow: '#e8d9e8', fog: 'rgba(240,138,75,0.15)',
    cloud: 'rgba(255,205,170,0.8)', townRoof: '#6e3a30', townWall: '#d9c49c',
  },
  night: {
    skyTop: '#060b24', skyMid: '#16264d', skyLow: '#37507a', sun: '#f4f6ff',
    ground: '#26382c', fieldA: '#2f4632', fieldB: '#4a5638', fieldC: '#1f3328',
    river: '#24466e', ridge: '#1c2742', snow: '#c9d6ea', fog: 'rgba(55,80,122,0.18)',
    cloud: 'rgba(180,198,230,0.36)', townRoof: '#3d2c34', townWall: '#9c8f74',
  },
};

export const SCORE = {
  ringBase: 400,
  ringCentreBonus: 600,
  comboStep: 0.25,
  landingBase: 800,
  gentleBonus: 500,
  fuelBonusPerUnit: 6,
  timeBonusPerSecond: 4,
};
