// The valley Emberline Courier flies over: a deterministic terrain height
// field, a winding river, patchwork fields, pine ridges, a small town,
// snow peaks on the rim, and the beacon rings each mission threads.
// Everything is generated from seeds — the game ships no assets at all.

import { WORLD } from './config.js';

/** Small deterministic PRNG so every pilot gets the same valley. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export { clamp };

/**
 * Terrain height in metres at world (x east, y north).
 * A flat valley floor around the river and runway rises into pine ridges
 * and a snow rim far out, so altitude always means something.
 */
export function terrainHeight(x, y) {
  const dist = Math.hypot(x, y + 400);
  const rim = clamp((dist - 2600) / 2600, 0, 1);
  const hills =
    Math.sin(x * 0.0016 + 1.7) * Math.cos(y * 0.0013 - 0.6) * 55 +
    Math.sin((x + y) * 0.0007) * 38 +
    Math.sin(x * 0.0041) * Math.sin(y * 0.0037) * 12;
  const valley = clamp((Math.abs(x) - 700) / 1500, 0, 1);
  let h = 6 + hills * (0.12 + valley * 0.88) + rim * rim * 620;
  // Flatten the airfield bowl so take-off and landing are fair.
  const field = Math.hypot(x - WORLD.runway.x, y - WORLD.runway.y);
  const flat = clamp((field - 520) / 700, 0, 1);
  h = h * flat + 4 * (1 - flat);
  // Carve the river channel a little below the fields.
  const riverX = riverCentreX(y);
  const inRiver = clamp(1 - Math.abs(x - riverX) / 90, 0, 1);
  h -= inRiver * inRiver * 7 * flat;
  return Math.max(0, h);
}

/** The river snakes north through the valley, east of the runway. */
export function riverCentreX(y) {
  return 840 + Math.sin(y * 0.00085) * 420 + Math.sin(y * 0.0021 + 2.0) * 130;
}

export function isOnRunway(x, y) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.width / 2 && Math.abs(y - r.y) <= r.length / 2;
}

/** Beacon ring centres for a mission: a varied circuit over the valley. */
export function buildRings(mission) {
  const rand = mulberry32(9100 + mission.id * 733);
  const rings = [];
  let heading = 0.35;
  let x = 0;
  let y = WORLD.runway.y + 500;
  for (let i = 0; i < mission.rings; i++) {
    heading += (rand() - 0.5) * 1.5;
    heading = clamp(heading, -1.25, 1.25);
    const leg = 950 + rand() * 650;
    x += Math.sin(heading) * leg;
    y += Math.cos(heading) * leg;
    x = clamp(x, -2100, 2100);
    y = clamp(y, -900, 3600);
    const ground = terrainHeight(x, y);
    const alt = ground + 190 + rand() * 300;
    rings.push({
      index: i, x, y, alt, heading,
      radius: mission.ringRadius,
      passed: false, centreQuality: 0,
    });
  }
  return rings;
}

/** Houses of the little town west of the strip, windows lit at dusk. */
export function buildTown() {
  const rand = mulberry32(4242);
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const gx = -820 + (i % 8) * 88 + (rand() - 0.5) * 34;
    const gy = -1750 + Math.floor(i / 8) * 118 + (rand() - 0.5) * 40;
    houses.push({
      x: gx, y: gy, w: 34 + rand() * 26, d: 30 + rand() * 22,
      h: 16 + rand() * 22, lit: rand() > 0.35, seed: rand(),
    });
  }
  return houses;
}

/** Snow peaks ringing the horizon. */
export function buildPeaks() {
  const rand = mulberry32(777);
  const peaks = [];
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + rand() * 0.18;
    const dist = 5200 + rand() * 2200;
    peaks.push({
      x: Math.sin(angle) * dist,
      y: Math.cos(angle) * dist - 400,
      height: 780 + rand() * 720,
      radius: 900 + rand() * 900,
    });
  }
  return peaks;
}

/** Cloud puffs drifting at cruising altitude. */
export function buildClouds() {
  const rand = mulberry32(20261220);
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (rand() - 0.5) * 7000,
      y: (rand() - 0.5) * 7000 + 800,
      alt: 560 + rand() * 320,
      scale: 130 + rand() * 240,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 100,
    });
  }
  return clouds;
}

/** Pine trees in a grid cell, present where the ground is wooded. */
export function treesInCell(cx, cy) {
  const trees = [];
  const cell = 260;
  const rand = mulberry32((cx * 73856093) ^ (cy * 19349663) ^ 0x9e3779b9);
  const count = 7;
  for (let i = 0; i < count; i++) {
    const x = cx * cell + rand() * cell;
    const y = cy * cell + rand() * cell;
    const h = terrainHeight(x, y);
    const wooded = hash2(cx, cy) > 0.42 && h > 26 && h < 430;
    if (!wooded || isOnRunway(x, y) || Math.abs(x - riverCentreX(y)) < 80) continue;
    trees.push({ x, y, ground: h, size: 17 + rand() * 15 });
  }
  return trees;
}

/** Field colour choice for a ground cell, patchwork style. */
export function fieldKind(cx, cy) {
  const v = hash2(cx * 3 + 11, cy * 5 + 7);
  if (v < 0.42) return 0;
  if (v < 0.72) return 1;
  return 2;
}
