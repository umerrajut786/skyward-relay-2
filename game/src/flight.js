// Emberline Courier flight model: arcade-honest physics in plain numbers.
// Bank turns the aircraft, pitch trades speed for height, slow flight
// stalls, fuel and hull turn each sortie into decisions. This module is
// pure logic (no DOM), so the test suite can fly it headlessly.

import { WORLD, SCORE } from './config.js';
import { terrainHeight, isOnRunway, clamp, buildRings } from './world.js';

export function createFlight(mission) {
  return {
    mission,
    x: WORLD.runway.x,
    y: WORLD.runway.y - WORLD.runway.length / 2 + 60,
    alt: terrainHeight(WORLD.runway.x, WORLD.runway.y) + 3,
    heading: 0,          // radians, 0 = north, clockwise
    pitch: 0,            // radians, positive = nose up
    roll: 0,             // radians, positive = banked right
    speed: 0,            // metres per second
    verticalSpeed: 0,
    throttle: 0,         // 0..1
    fuel: mission.fuel,
    hull: 100,
    score: 0,
    combo: 0,
    rings: buildRings(mission),
    nextRing: 0,
    time: 0,
    airborne: false,
    landed: false,
    crashed: false,
    finished: false,
    stallWarning: false,
    terrainWarning: false,
    message: '',
    messageTime: 0,
    lastRingQuality: 0,
    landingGrade: '',
    windPhase: mission.id * 1.7,
  };
}

export function headingDegrees(state) {
  const deg = (state.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function windAt(state) {
  // Gusting crosswind, stronger on the later missions.
  const base = state.mission.wind;
  const gust = Math.sin(state.time * 0.55 + state.windPhase) * 0.45
    + Math.sin(state.time * 1.7 + state.windPhase * 2) * 0.2;
  return base * (0.7 + gust);
}

/**
 * Advance the flight by dt seconds.
 * controls: { pitch: -1..1, roll: -1..1, throttleDelta, brake }
 * Returns a list of event names ('ring', 'stall', 'crash', 'landed', ...).
 */
export function stepFlight(state, controls, dt) {
  const events = [];
  if (state.finished) return events;
  dt = Math.min(dt, 0.05);
  state.time += dt;
  if (state.messageTime > 0) state.messageTime -= dt;

  // --- Controls ---------------------------------------------------------
  state.throttle = clamp(state.throttle + (controls.throttleDelta || 0) * dt, 0, 1);
  if (state.fuel <= 0) state.throttle = 0;

  const authority = clamp(state.speed / 70, 0.25, 1);
  const targetRoll = (controls.roll || 0) * 1.05;
  state.roll += (targetRoll - state.roll) * Math.min(1, dt * 3.2) * authority;
  const pitchInput = controls.pitch || 0;
  state.pitch = clamp(state.pitch + pitchInput * dt * 0.85 * authority, -0.62, 0.55);
  if (Math.abs(pitchInput) < 0.05) {
    state.pitch += (0 - state.pitch) * Math.min(1, dt * 0.55);
  }

  // --- Stall ------------------------------------------------------------
  const stalling = state.airborne && state.speed < WORLD.stallSpeed;
  if (stalling && !state.stallWarning) events.push('stall');
  state.stallWarning = stalling;
  if (stalling) state.pitch = clamp(state.pitch - dt * 0.9, -0.62, 0.55);

  // --- Speed: thrust, drag, and trading height for speed ----------------
  const thrust = state.throttle * 26;
  const drag = 0.0016 * state.speed * state.speed + (controls.brake ? 7 : 0);
  const gravityAlongPath = -Math.sin(state.pitch) * WORLD.gravity * 1.55;
  state.speed = clamp(state.speed + (thrust - drag + gravityAlongPath) * dt, 0, WORLD.maxSpeed + 30);
  if (!state.airborne && controls.brake) {
    state.speed = Math.max(0, state.speed - 22 * dt);
  }

  // --- Turn: bank angle bends the flight path ---------------------------
  if (state.airborne && state.speed > 8) {
    const turnRate = (WORLD.gravity * Math.tan(state.roll)) / Math.max(state.speed, 30);
    state.heading += clamp(turnRate, -0.85, 0.85) * dt;
  } else if (!state.airborne && state.speed > 4) {
    state.heading += (controls.roll || 0) * dt * 0.22; // nose-wheel steering
  }

  // --- Move -------------------------------------------------------------
  const wind = windAt(state);
  const climb = state.airborne ? Math.sin(state.pitch) * state.speed : 0;
  // Low power means a glide descent; an engine-out arrival comes down fast.
  const glideSink = state.airborne && state.throttle < 0.4
    ? -(0.4 - state.throttle) * 14 : 0;
  const sink = (stalling ? -7.5 : 0) + glideSink;
  state.verticalSpeed = climb + sink - (state.airborne && state.speed < 48 ? (48 - state.speed) * 0.08 : 0);
  const groundSpeed = Math.cos(state.pitch) * state.speed;
  state.x += (Math.sin(state.heading) * groundSpeed + wind * 0.55) * dt;
  state.y += Math.cos(state.heading) * groundSpeed * dt;
  if (state.airborne) state.alt += state.verticalSpeed * dt;
  state.alt = Math.min(state.alt, WORLD.ceiling);

  // --- Fuel -------------------------------------------------------------
  if (state.throttle > 0.02) {
    state.fuel = Math.max(0, state.fuel - dt * (0.22 + state.throttle * 0.85));
    if (state.fuel <= 0) { events.push('fuel-empty'); say(state, 'Tank dry — glide her home!'); }
  }

  // --- Ground contact ---------------------------------------------------
  const ground = terrainHeight(state.x, state.y);
  const agl = state.alt - ground;
  state.terrainWarning = state.airborne && agl < 55 && state.verticalSpeed < -2;

  if (!state.airborne) {
    state.alt = ground + 3;
    const canLift = state.speed > WORLD.stallSpeed + 9 && state.pitch > 0.045;
    if (canLift) {
      state.airborne = true;
      state.alt = ground + 6;
      events.push('takeoff');
      say(state, 'Airborne — first beacon ahead!');
    } else if (!isOnRunway(state.x, state.y) && state.speed > 26) {
      // Ran off the strip at speed: rough grass, bent gear.
      state.hull -= dt * 26;
      state.speed = Math.max(0, state.speed - dt * 30);
      if (state.hull <= 0) return crash(state, events, 'Gear collapsed in the rough');
    }
  } else if (agl <= 3.2) {
    const verdict = judgeTouchdown(state, ground);
    if (verdict.kind === 'landed') {
      state.airborne = false;
      state.alt = ground + 3;
      state.pitch = 0; state.roll = 0;
      if (state.nextRing >= state.rings.length) {
        return finishLanding(state, events, verdict);
      }
      events.push('touchdown');
      say(state, 'Down safe — beacons still waiting, roll again!');
    } else if (verdict.kind === 'heavy') {
      state.hull -= verdict.damage;
      state.alt = ground + 9;
      state.verticalSpeed = Math.abs(state.verticalSpeed) * 0.35;
      events.push('heavy');
      say(state, 'Heavy arrival! Hull ' + Math.max(0, Math.round(state.hull)) + '%');
      if (state.hull <= 0) return crash(state, events, 'The airframe gave up');
    } else {
      return crash(state, events, verdict.reason);
    }
  }

  // --- Rings ------------------------------------------------------------
  const ring = state.rings[state.nextRing];
  if (ring && state.airborne) {
    const dx = state.x - ring.x;
    const dy = state.y - ring.y;
    const along = dx * Math.sin(ring.heading) + dy * Math.cos(ring.heading);
    const lateral = dx * Math.cos(ring.heading) - dy * Math.sin(ring.heading);
    const vertical = state.alt - ring.alt;
    if (Math.abs(along) < Math.max(14, state.speed * dt * 1.4)) {
      const miss = Math.hypot(lateral, vertical);
      if (miss <= ring.radius) {
        ring.passed = true;
        ring.centreQuality = clamp(1 - miss / ring.radius, 0, 1);
        state.lastRingQuality = ring.centreQuality;
        state.combo += 1;
        const points = Math.round(
          (SCORE.ringBase + SCORE.ringCentreBonus * ring.centreQuality)
          * (1 + SCORE.comboStep * (state.combo - 1)),
        );
        state.score += points;
        state.nextRing += 1;
        events.push('ring');
        say(state, ring.centreQuality > 0.78
          ? 'Dead centre! +' + points
          : 'Beacon ' + state.nextRing + ' of ' + state.rings.length + '  +' + points);
        if (state.nextRing >= state.rings.length) {
          say(state, 'All beacons lit — bring her home to the strip!');
          events.push('rings-done');
        }
      } else if (miss <= ring.radius + 26) {
        // Clipped the rim: sparks, damage, combo lost, ring still counts
        // as missed — circle back and thread it properly.
        state.hull -= 9;
        state.combo = 0;
        events.push('ring-clip');
        say(state, 'Clipped the rim! Circle back and thread it clean.');
        if (state.hull <= 0) return crash(state, events, 'Torn up on a beacon rim');
      }
    }
  }

  return events;
}

export function judgeTouchdown(state, ground) {
  const onStrip = isOnRunway(state.x, state.y);
  const sink = -state.verticalSpeed;
  const bank = Math.abs(state.roll);
  if (!onStrip) {
    if (sink < 2.2 && state.speed < 46 && bank < 0.22 && ground < 60) {
      return { kind: 'landed', gentle: false, offField: true };
    }
    return { kind: 'crash', reason: 'Put down in the rough at speed' };
  }
  if (sink > 9 || bank > 0.5 || state.speed > 118) {
    return { kind: 'crash', reason: sink > 9 ? 'Flew her into the strip' : 'Arrived sideways and fast' };
  }
  if (sink > 4.6 || bank > 0.3) {
    return { kind: 'heavy', damage: Math.round(10 + sink * 2.4) };
  }
  return { kind: 'landed', gentle: sink < 2.4 && bank < 0.14 };
}

function finishLanding(state, events, verdict) {
  state.landed = true;
  state.finished = true;
  state.landingGrade = verdict.gentle ? 'Greased it on' : 'Firm but fair';
  let bonus = SCORE.landingBase + (verdict.gentle ? SCORE.gentleBonus : 0);
  bonus += Math.round(state.fuel * SCORE.fuelBonusPerUnit);
  const underPar = Math.max(0, state.mission.parTime - state.time);
  bonus += Math.round(underPar * SCORE.timeBonusPerSecond);
  bonus += Math.round(state.hull * 3);
  state.score += bonus;
  state.landingBonus = bonus;
  events.push('landed');
  say(state, 'Home! Landing bonus +' + bonus);
  return events;
}

function crash(state, events, reason) {
  state.crashed = true;
  state.finished = true;
  state.crashReason = reason;
  state.hull = Math.max(0, state.hull);
  events.push('crash');
  say(state, reason);
  return events;
}

function say(state, text) {
  state.message = text;
  state.messageTime = 3.4;
}

export function distanceToNext(state) {
  const ring = state.rings[state.nextRing];
  const target = ring || { x: WORLD.runway.x, y: WORLD.runway.y, alt: 40 };
  return Math.hypot(state.x - target.x, state.y - target.y, state.alt - target.alt);
}

export function bearingToNext(state) {
  const ring = state.rings[state.nextRing];
  const target = ring || { x: WORLD.runway.x, y: WORLD.runway.y };
  return Math.atan2(target.x - state.x, target.y - state.y);
}
