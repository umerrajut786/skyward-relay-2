// Headless tests for the Emberline Courier flight model and world.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MISSIONS, WORLD } from '../game/src/config.js';
import {
  createFlight, stepFlight, judgeTouchdown, headingDegrees, distanceToNext,
} from '../game/src/flight.js';
import {
  terrainHeight, isOnRunway, buildRings, riverCentreX, mulberry32,
} from '../game/src/world.js';

const idle = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };

function airborne(mission = MISSIONS[1]) {
  const s = createFlight(mission);
  s.airborne = true;
  s.alt = 420;
  s.speed = 92;
  s.throttle = 0.7;
  s.y = 0;
  return s;
}

test('missions are complete and distinct', () => {
  assert.equal(MISSIONS.length, 3);
  assert.deepEqual(MISSIONS.map((m) => m.rings), [6, 8, 10]);
  assert.ok(MISSIONS[2].fuel < MISSIONS[0].fuel);
  assert.ok(MISSIONS[2].wind > MISSIONS[0].wind);
});

test('terrain is flat at the airfield and rises at the rim', () => {
  assert.ok(terrainHeight(WORLD.runway.x, WORLD.runway.y) < 12);
  assert.ok(terrainHeight(5200, 3000) > 300);
  assert.ok(isOnRunway(0, WORLD.runway.y));
  assert.ok(!isOnRunway(400, WORLD.runway.y));
});

test('river winds and rings form a flyable circuit', () => {
  assert.notEqual(riverCentreX(-1000), riverCentreX(2000));
  for (const mission of MISSIONS) {
    const rings = buildRings(mission);
    assert.equal(rings.length, mission.rings);
    for (const ring of rings) {
      assert.ok(ring.alt > terrainHeight(ring.x, ring.y) + 120, 'ring clears terrain');
      assert.ok(ring.radius >= 44);
    }
  }
});

test('seeded random is deterministic', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test('take-off roll lifts off with speed and pitch', () => {
  const s = createFlight(MISSIONS[0]);
  let lifted = false;
  for (let i = 0; i < 60 * 14 && !lifted; i++) {
    const events = stepFlight(s, { pitch: s.speed > 52 ? 1 : 0, roll: 0, throttleDelta: 1, brake: false }, 1 / 60);
    if (events.includes('takeoff')) lifted = true;
  }
  assert.ok(lifted, 'aircraft should lift off');
  assert.ok(s.airborne);
});

test('bank turns the aircraft, level flight does not', () => {
  const straight = airborne();
  const banked = airborne();
  for (let i = 0; i < 180; i++) {
    stepFlight(straight, idle, 1 / 60);
    stepFlight(banked, { ...idle, roll: 1 }, 1 / 60);
  }
  assert.ok(Math.abs(straight.heading) < 0.02);
  assert.ok(banked.heading > 0.25, 'right bank turns right, got ' + banked.heading);
  assert.ok(headingDegrees(banked) > 14);
});

test('pitch trades speed for height', () => {
  const climber = airborne();
  const diver = airborne();
  for (let i = 0; i < 240; i++) {
    stepFlight(climber, { ...idle, pitch: 1 }, 1 / 60);
    stepFlight(diver, { ...idle, pitch: -1 }, 1 / 60);
  }
  assert.ok(climber.alt > diver.alt + 60);
  assert.ok(diver.speed > climber.speed + 8);
});

test('slow flight stalls and drops the nose', () => {
  const s = airborne();
  s.speed = 26;
  s.throttle = 0;
  s.pitch = 0.3;
  let stalled = false;
  for (let i = 0; i < 120; i++) {
    const events = stepFlight(s, idle, 1 / 60);
    if (events.includes('stall')) stalled = true;
  }
  assert.ok(stalled);
  assert.ok(s.pitch < 0.1, 'nose drops in the stall');
});

test('threading a ring scores, centre hits score more', () => {
  function flyThrough(offset) {
    const s = airborne();
    const ring = s.rings[0];
    s.x = ring.x - Math.sin(ring.heading) * 30 + Math.cos(ring.heading) * offset;
    s.y = ring.y - Math.cos(ring.heading) * 30 - Math.sin(ring.heading) * offset;
    s.alt = ring.alt;
    s.heading = ring.heading;
    s.speed = 95;
    let scored = false;
    for (let i = 0; i < 90 && !scored; i++) {
      const events = stepFlight(s, idle, 1 / 60);
      if (events.includes('ring')) scored = true;
    }
    return { scored, score: s.score, next: s.nextRing };
  }
  const centre = flyThrough(0);
  const edge = flyThrough(38);
  assert.ok(centre.scored && edge.scored);
  assert.equal(centre.next, 1);
  assert.ok(centre.score > edge.score, 'centre ' + centre.score + ' > edge ' + edge.score);
});

test('fuel burns with throttle and empty tank kills thrust', () => {
  const s = airborne();
  const before = s.fuel;
  for (let i = 0; i < 600; i++) stepFlight(s, { ...idle, throttleDelta: 1 }, 1 / 60);
  assert.ok(s.fuel < before - 5);
  s.fuel = 0.01;
  for (let i = 0; i < 120; i++) stepFlight(s, { ...idle, throttleDelta: 1 }, 1 / 60);
  assert.equal(s.throttle, 0);
});

test('touchdown judging: gentle, heavy and crash', () => {
  const base = airborne();
  base.x = 0; base.y = WORLD.runway.y; base.roll = 0; base.speed = 55;
  assert.equal(judgeTouchdown({ ...base, verticalSpeed: -1.6 }, 4).kind, 'landed');
  assert.equal(judgeTouchdown({ ...base, verticalSpeed: -6.5 }, 4).kind, 'heavy');
  assert.equal(judgeTouchdown({ ...base, verticalSpeed: -14 }, 4).kind, 'crash');
  assert.equal(judgeTouchdown({ ...base, x: 900, verticalSpeed: -6 }, 40).kind, 'crash');
});

test('full sortie: rings then landing finishes with a bonus', () => {
  const s = airborne(MISSIONS[0]);
  s.rings.forEach((r) => { r.passed = true; });
  s.nextRing = s.rings.length;
  s.x = 0;
  s.y = WORLD.runway.y - 900;
  s.alt = terrainHeight(0, s.y) + 80;
  s.heading = 0;
  s.pitch = -0.08;
  s.speed = 56;
  s.throttle = 0.22;
  let landed = false;
  for (let i = 0; i < 60 * 30 && !s.finished; i++) {
    const agl = s.alt - terrainHeight(s.x, s.y);
    const targetPitch = agl > 20 ? -0.1 : agl > 8 ? -0.03 : 0.05;
    const pitch = Math.max(-1, Math.min(1, (targetPitch - s.pitch) * 3));
    const events = stepFlight(s, { pitch, roll: 0, throttleDelta: agl < 12 ? -1 : 0, brake: false }, 1 / 60);
    if (events.includes('landed')) landed = true;
  }
  assert.ok(landed, 'should land and finish');
  assert.ok(s.score > 800);
  assert.ok(s.landingGrade.length > 0);
});

test('distance to next beacon shrinks as you approach', () => {
  const s = airborne();
  const ring = s.rings[0];
  s.x = ring.x; s.y = ring.y - 2000; s.alt = ring.alt;
  const far = distanceToNext(s);
  s.y = ring.y - 400;
  assert.ok(distanceToNext(s) < far - 1000);
});
