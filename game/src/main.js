// Emberline Courier — game loop and screens.
// A complete original flight game: three mail-run missions over one
// valley, chase and cockpit cameras, beacon rings, fuel and hull
// management, stall/terrain warnings, and a landing to finish.
// Demo scenes for screenshots: ?scene=title|flight|cockpit|landing|victory

import { MISSIONS } from './config.js';
import { createFlight, stepFlight } from './flight.js';
import { buildTown, buildPeaks, buildClouds, terrainHeight } from './world.js';
import {
  makeCamera, project, paletteFor, drawSky, drawPeaks, drawGround,
  drawRiver, drawRunway, drawTownAndTrees, drawRings, drawClouds,
  drawAircraft, drawCockpitFrame,
} from './render.js';
import {
  drawCompass, drawTapes, drawInstrumentPanel, drawMissionCard,
  drawMinimap, drawWarnings, drawTargetMarker, drawTitle,
  drawEndScreen, drawPaused,
} from './hud.js';
import { Controls } from './input.js';
import { CourierAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const town = buildTown();
const peaks = buildPeaks();
const clouds = buildClouds();
const audio = new CourierAudio();

const params = new URLSearchParams(location.search);
const scene = params.get('scene') || params.get('shot') || '';

let mission = MISSIONS[1]; // Emberline Express, the dusk run, by default
let state = createFlight(mission);
let mode = 'title'; // title | flying | paused | ended
let view = 'chase'; // chase | cockpit
let clock = 0;
let stallBuzzAt = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function startMission(next) {
  mission = next;
  state = createFlight(mission);
  mode = 'flying';
  audio.ensure();
  if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
}

const controls = new Controls(canvas, {
  onCamera() { view = view === 'chase' ? 'cockpit' : 'chase'; },
  onPause() {
    if (mode === 'flying') mode = 'paused';
    else if (mode === 'paused') mode = 'flying';
  },
  onMute() { audio.ensure(); audio.toggleMute(); },
  onMission(id) {
    const next = MISSIONS[id - 1];
    if (!next) return;
    if (mode === 'title') { mission = next; state = createFlight(mission); }
    else if (mode === 'ended') startMission(next);
  },
  onConfirm() {
    if (mode === 'title' || mode === 'ended') startMission(mission);
    else { audio.ensure(); if (audio.ctx?.state === 'suspended') audio.ctx.resume(); }
  },
});

// --- Demo scenes: real game states, posed for screenshots ---------------
function poseScene(name) {
  if (name === 'title') {
    mission = MISSIONS[1];
    state = createFlight(mission);
    poseAirborne(state, 2);
    mode = 'title';
  } else if (name === 'flight' || name === 'play') {
    mission = MISSIONS[1];
    state = createFlight(mission);
    poseAirborne(state, 2);
    mode = 'flying';
    view = 'chase';
  } else if (name === 'cockpit') {
    mission = MISSIONS[2];
    state = createFlight(mission);
    poseAirborne(state, 4);
    mode = 'flying';
    view = 'cockpit';
  } else if (name === 'landing' || name === 'end') {
    mission = MISSIONS[0];
    state = createFlight(mission);
    state.rings.forEach((r) => { r.passed = true; });
    state.nextRing = state.rings.length;
    state.x = 230;
    state.y = -2320;
    state.alt = 104;
    state.heading = -0.2;
    state.pitch = -0.055;
    state.roll = 0.1;
    state.speed = 56;
    state.throttle = 0.34;
    state.fuel = 41;
    state.score = 5210;
    state.time = 186;
    state.airborne = true;
    state.message = 'All beacons lit — bring her home to the strip!';
    state.messageTime = 3;
    mode = 'flying';
    view = 'chase';
  } else if (name === 'victory') {
    mission = MISSIONS[1];
    state = createFlight(mission);
    state.rings.forEach((r) => { r.passed = true; });
    state.nextRing = state.rings.length;
    state.landed = true;
    state.finished = true;
    state.landingGrade = 'Greased it on';
    state.score = 8930;
    state.fuel = 34;
    state.hull = 92;
    state.time = 231;
    state.speed = 12;
    state.throttle = 0.08;
    mode = 'ended';
    view = 'chase';
  }
}

function poseAirborne(s, ringsDone) {
  // Sit on the approach to the next beacon so the ring fills the view.
  for (let i = 0; i < ringsDone; i++) s.rings[i].passed = true;
  s.nextRing = ringsDone;
  const ring = s.rings[ringsDone];
  const back = 460;
  s.x = ring.x - Math.sin(ring.heading) * back + 46;
  s.y = ring.y - Math.cos(ring.heading) * back;
  s.alt = ring.alt - 26;
  s.heading = ring.heading + 0.06;
  s.pitch = 0.045;
  s.roll = -0.24;
  s.speed = 96;
  s.throttle = 0.74;
  s.fuel = 63;
  s.hull = 96;
  s.score = 2480 + ringsDone * 640;
  s.combo = ringsDone;
  s.time = 96 + ringsDone * 24;
  s.airborne = true;
  s.message = 'Beacon ' + (ringsDone + 1) + ' ahead — thread it dead centre';
  s.messageTime = 3;
}

if (scene) poseScene(scene);

// --- Rendering ------------------------------------------------------------
function render() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const palette = paletteFor(state);
  const cam = makeCamera(state, view, width, height, clock);
  drawSky(ctx, cam, palette, state);
  drawPeaks(ctx, cam, palette, peaks);
  drawGround(ctx, cam, palette, state);
  drawRiver(ctx, cam, palette, state);
  drawRunway(ctx, cam, palette, state);
  drawTownAndTrees(ctx, cam, palette, state, town);
  drawRings(ctx, cam, state);
  drawClouds(ctx, cam, palette, clouds, state);

  if (view === 'cockpit' && mode !== 'title') drawCockpitFrame(ctx, cam, state, clock);
  else drawAircraft(ctx, cam, state, clock);

  if (mode === 'title') {
    drawTitle(ctx, state, MISSIONS, width, height, clock);
    return;
  }
  drawCompass(ctx, state, width);
  drawTapes(ctx, state, width, height);
  drawMissionCard(ctx, state, width);
  drawMinimap(ctx, state, height);
  drawTargetMarker(ctx, state, cam, project);
  drawInstrumentPanel(ctx, state, width, height, view === 'cockpit');
  drawWarnings(ctx, state, width, height, clock);
  if (mode === 'paused') drawPaused(ctx, width, height);
  if (mode === 'ended') drawEndScreen(ctx, state, width, height);
}

// --- Loop -----------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;

  if (mode === 'title' && !scene) {
    // Gentle autopilot circuit behind the title.
    state.heading += dt * 0.07;
    state.roll = Math.sin(clock * 0.4) * 0.22;
    state.pitch = Math.sin(clock * 0.3) * 0.03;
    state.x += Math.sin(state.heading) * state.speed * dt;
    state.y += Math.cos(state.heading) * state.speed * dt;
    state.alt += Math.sin(clock * 0.5) * dt * 4;
    const floor = terrainHeight(state.x, state.y) + 170;
    if (state.alt < floor) state.alt = floor;
  }

  if (mode === 'flying' && !scene) {
    const input = controls.read(window.innerWidth, window.innerHeight);
    const events = stepFlight(state, input, dt);
    for (const event of events) {
      if (event === 'ring') audio.ring(state.lastRingQuality);
      if (event === 'ring-clip') audio.clip();
      if (event === 'heavy') audio.heavy();
      if (event === 'landed') audio.fanfare();
      if (event === 'crash') audio.heavy();
    }
    if (state.stallWarning && clock - stallBuzzAt > 0.55) {
      stallBuzzAt = clock;
      audio.stall();
    }
    if (state.finished) mode = 'ended';
    audio.update(state);
  }

  render();
  requestAnimationFrame(frame);
}

if (!scene) {
  // Title backdrop: already airborne over the valley.
  poseAirborne(state, 1);
  state.message = '';
  state.messageTime = 0;
}
requestAnimationFrame(frame);
