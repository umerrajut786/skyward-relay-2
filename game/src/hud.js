// Instruments and overlays for Emberline Courier: compass strip, speed
// and altitude tapes, a lit gauge panel, mission card, valley minimap,
// warnings, and the title / victory / crash screens. Altitude, speed and
// heading are always on screen, in both cameras.

import { WORLD } from './config.js';
import { headingDegrees, distanceToNext, bearingToNext, windAt } from './flight.js';
import { terrainHeight, riverCentreX, clamp } from './world.js';

const INK = '#f4ead2';
const PANEL = 'rgba(18,22,30,0.78)';
const AMBER = '#ffb347';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = '600') {
  ctx.fillStyle = colour;
  ctx.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function drawCompass(ctx, state, width) {
  const w = Math.min(520, width * 0.46);
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 44, 10);
  const heading = headingDegrees(state);
  const pxPerDeg = w / 120;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, 36, 8); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const bearing = ((Math.round((heading + d) / 5) * 5) % 360 + 360) % 360;
    const offset = ((bearing - heading + 540) % 360) - 180;
    const sx = width / 2 + offset * pxPerDeg;
    if (sx < x + 8 || sx > x + w - 8) continue;
    const major = bearing % 30 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(244,234,210,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, y + 30);
    ctx.lineTo(sx, y + (major ? 18 : 24));
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[bearing] || String(bearing / 10).padStart(2, '0');
      text(ctx, label, sx, y + 11, 13, bearing % 90 === 0 ? AMBER : INK, 'center', '700');
    }
  }
  // Target bug: where the next beacon sits on the strip.
  const targetBearing = ((bearingToNext(state) * 180) / Math.PI + 360) % 360;
  const rel = ((targetBearing - heading + 540) % 360) - 180;
  if (Math.abs(rel) <= 58) {
    const sx = width / 2 + rel * pxPerDeg;
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath();
    ctx.moveTo(sx, y + 40); ctx.lineTo(sx - 6, y + 31); ctx.lineTo(sx + 6, y + 31);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ff7a3c';
  ctx.beginPath();
  ctx.moveTo(width / 2, y + 2); ctx.lineTo(width / 2 - 7, y - 6 + 8); ctx.lineTo(width / 2 + 7, y - 6 + 8);
  ctx.closePath(); ctx.fill();
  text(ctx, String(Math.round(heading)).padStart(3, '0') + '°', width / 2, y + 56, 15, AMBER, 'center', '800');
}

function tape(ctx, x, y, h, value, step, format, label, colour, pxPerUnit = 2.1) {
  panel(ctx, x, y, 86, h, 10);
  text(ctx, label, x + 43, y + 16, 11, 'rgba(244,234,210,0.75)', 'center', '700');
  const midY = y + h / 2 + 8;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 26, 78, h - 32, 8); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 6; v <= base + step * 6; v += step) {
    if (v < 0) continue;
    const sy = midY - (v - value) * pxPerUnit;
    if (sy < y + 30 || sy > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(244,234,210,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 58, sy); ctx.lineTo(x + 76, sy); ctx.stroke();
    text(ctx, format(v), x + 52, sy, 12, INK, 'right');
  }
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x + 8, midY - 15, 70, 30, 7);
  ctx.fill();
  text(ctx, format(Math.round(value)), x + 43, midY, 19, '#1c1408', 'center', '800');
}

export function drawTapes(ctx, state, width, height) {
  const knots = state.speed * 1.15;
  tape(ctx, 16, height * 0.24, height * 0.42, knots, 20, (v) => String(v), 'SPEED KT', AMBER);
  tape(ctx, width - 102, height * 0.24, height * 0.42, state.alt * 3.281, 200,
    (v) => String(v), 'ALT FT', '#8fd0ff', 0.5);
  const agl = Math.max(0, Math.round((state.alt - terrainHeight(state.x, state.y)) * 3.281));
  text(ctx, 'AGL ' + agl + ' ft', width - 59, height * 0.24 + height * 0.42 + 18, 13, INK, 'center', '700');
  const vs = Math.round(state.verticalSpeed * 196.85);
  text(ctx, (vs >= 0 ? '▲ ' : '▼ ') + Math.abs(vs) + ' fpm', width - 59,
    height * 0.24 + height * 0.42 + 40, 13, vs < -700 ? '#ff7a6b' : INK, 'center', '700');
}

function gauge(ctx, cx, cy, r, fraction, label, value, colour) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#141a23';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(244,234,210,0.75)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13));
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * (r - 12), cy + Math.sin(needle) * (r - 12));
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
  text(ctx, label, cx, cy + r * 0.62, 10.5, 'rgba(244,234,210,0.85)', 'center', '700');
  text(ctx, value, cx, cy + r * 0.3, 14, INK, 'center', '800');
}

function attitude(ctx, cx, cy, r, state) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  const pitchPx = clamp(state.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#4f83a8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,179,71,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy);
  ctx.moveTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.62, cy);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'ATTITUDE', cx, cy + r * 0.66, 10.5, 'rgba(244,234,210,0.9)', 'center', '700');
}

export function drawInstrumentPanel(ctx, state, width, height, cockpit) {
  const panelH = cockpit ? 178 : 150;
  const y = height - panelH - 12;
  const w = Math.min(width * 0.72, 780);
  const x = width / 2 - w / 2;
  panel(ctx, x, y, w, panelH, 16);
  const cy = y + panelH / 2 - 16;
  const r = cockpit ? 56 : 44;
  const slots = 6;
  const slotW = w / slots;
  const at = (i) => x + slotW * (i + 0.5);
  gauge(ctx, at(0), cy, r, state.speed / WORLD.maxSpeed, 'AIRSPEED',
    String(Math.round(state.speed * 1.15)), AMBER);
  attitude(ctx, at(1), cy, r, state);
  gauge(ctx, at(2), cy, r, (state.alt * 3.281) / 4000, 'ALTIMETER',
    String(Math.round(state.alt * 3.281)), '#8fd0ff');
  gauge(ctx, at(3), cy, r, headingDegrees(state) / 360, 'HEADING',
    String(Math.round(headingDegrees(state))).padStart(3, '0') + '°', '#7dffb0');
  gauge(ctx, at(4), cy, r, state.fuel / 100, 'FUEL',
    String(Math.round(state.fuel)), state.fuel < 18 ? '#ff7a6b' : AMBER);
  gauge(ctx, at(5), cy, r, state.throttle, 'THROTTLE',
    Math.round(state.throttle * 100) + '%', '#ffb347');
  // Hull bar under the gauges.
  const barW = w - 48;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x + 24, y + panelH - 22, barW, 9, 4); ctx.fill();
  ctx.fillStyle = state.hull > 45 ? '#7dffb0' : state.hull > 20 ? AMBER : '#ff7a6b';
  ctx.beginPath();
  ctx.roundRect(x + 24, y + panelH - 22, barW * clamp(state.hull / 100, 0, 1), 9, 4);
  ctx.fill();
  text(ctx, 'HULL ' + Math.max(0, Math.round(state.hull)) + '%', x + 24, y + panelH - 34, 11,
    'rgba(244,234,210,0.85)', 'left', '700');
  text(ctx, 'WIND ' + Math.round(Math.abs(windAt(state)) * 1.944) + ' kt',
    x + w - 24, y + panelH - 34, 11, 'rgba(244,234,210,0.85)', 'right', '700');
}

export function drawMissionCard(ctx, state, width) {
  const w = 252;
  const x = width - w - 16;
  const y = 14;
  panel(ctx, x, y, w, 134, 12);
  text(ctx, state.mission.name.toUpperCase(), x + 16, y + 22, 14, AMBER, 'left', '800');
  const done = state.nextRing;
  const total = state.rings.length;
  text(ctx, done >= total ? 'Return home' : 'Beacon ' + (done + 1) + ' of ' + total,
    x + 16, y + 48, 16, INK, 'left', '700');
  // Ring pips.
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(x + 22 + i * 21, y + 72, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < done ? '#7dffb0' : i === done ? AMBER : 'rgba(255,255,255,0.22)';
    ctx.fill();
  }
  const dist = Math.round(distanceToNext(state));
  text(ctx, dist + ' m', x + w - 16, y + 48, 16, INK, 'right', '800');
  const mins = Math.floor(state.time / 60);
  const secs = String(Math.floor(state.time % 60)).padStart(2, '0');
  text(ctx, 'SCORE ' + state.score.toLocaleString('en-GB'), x + 16, y + 98, 15, INK, 'left', '800');
  text(ctx, mins + ':' + secs, x + w - 16, y + 98, 15, 'rgba(244,234,210,0.85)', 'right', '700');
  if (state.combo > 1) {
    text(ctx, 'COMBO ×' + (1 + 0.25 * (state.combo - 1)).toFixed(2), x + 16, y + 120, 13, AMBER, 'left', '800');
  }
}

export function drawMinimap(ctx, state, height) {
  const size = 168;
  const x = 16;
  const y = height - size - 16;
  panel(ctx, x, y, size, size, 12);
  const scale = size / 7600;
  const toMap = (wx, wy) => [x + size / 2 + wx * scale, y + size / 2 - (wy - 700) * scale];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, size - 8, size - 8, 9); ctx.clip();
  ctx.fillStyle = 'rgba(38,56,44,0.9)';
  ctx.fillRect(x, y, size, size);
  // River.
  ctx.strokeStyle = '#4f83a8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let wy = -2800; wy <= 4200; wy += 200) {
    const [mx, my] = toMap(riverCentreX(wy), wy);
    if (wy === -2800) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  // Runway.
  const [rx, ry] = toMap(WORLD.runway.x, WORLD.runway.y);
  ctx.fillStyle = '#e8e2d4';
  ctx.fillRect(rx - 2.5, ry - WORLD.runway.length * scale / 2, 5, WORLD.runway.length * scale);
  text(ctx, 'HOME', rx + 8, ry, 9, INK, 'left', '700');
  // Rings.
  state.rings.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.y);
    ctx.beginPath();
    ctx.arc(mx, my, i === state.nextRing ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = ring.passed ? '#7dffb0' : i === state.nextRing ? AMBER : 'rgba(255,255,255,0.55)';
    ctx.fill();
  });
  // Aircraft arrow.
  const [ax, ay] = toMap(state.x, state.y);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(state.heading);
  ctx.fillStyle = '#ff7a3c';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'VALLEY', x + size / 2, y + 14, 10.5, 'rgba(244,234,210,0.8)', 'center', '700');
}

export function drawWarnings(ctx, state, width, height, time) {
  const warnings = [];
  if (state.stallWarning) warnings.push(['STALL — nose down, add power', '#ff7a6b']);
  if (state.terrainWarning) warnings.push(['TERRAIN — pull up', '#ff7a6b']);
  if (state.speed > 150) warnings.push(['OVERSPEED — throttle back', AMBER]);
  if (state.fuel > 0 && state.fuel < 16) warnings.push(['LOW FUEL', AMBER]);
  if (state.fuel <= 0 && state.airborne) warnings.push(['ENGINE OUT — glide home', '#ff7a6b']);
  warnings.forEach(([msg, colour], i) => {
    if (Math.sin(time * 7) < -0.55) return;
    const y = height * 0.2 + i * 38;
    panel(ctx, width / 2 - 190, y - 16, 380, 32, 9);
    text(ctx, msg, width / 2, y, 16, colour, 'center', '800');
  });
  if (state.messageTime > 0 && state.message) {
    const alpha = clamp(state.messageTime / 0.7, 0, 1);
    ctx.globalAlpha = alpha;
    panel(ctx, width / 2 - 270, height * 0.145 - 19, 540, 38, 10);
    text(ctx, state.message, width / 2, height * 0.145, 18, INK, 'center', '700');
    ctx.globalAlpha = 1;
  }
}

export function drawTargetMarker(ctx, state, cam, projectFn) {
  const ring = state.rings[state.nextRing];
  const target = ring || { x: WORLD.runway.x, y: WORLD.runway.y, alt: 60 };
  const p = projectFn(cam, target.x, target.y, target.alt);
  const label = ring ? 'BEACON ' + (state.nextRing + 1) : 'HOME STRIP';
  const dist = Math.round(distanceToNext(state)) + ' m';
  if (p && p.x > 30 && p.x < cam.width - 30 && p.y > 30 && p.y < cam.height - 30) {
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 26); ctx.lineTo(p.x + 13, p.y - 44); ctx.lineTo(p.x - 13, p.y - 44);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,179,71,0.9)';
    ctx.fill();
    text(ctx, label + ' · ' + dist, p.x, p.y - 96, 13, AMBER, 'center', '800');
  } else {
    // Off-screen edge arrow pointing toward the target.
    const rel = bearingToNext(state) - state.heading;
    const ex = cam.cx + Math.sin(rel) * cam.width * 0.4;
    const ey = cam.cy - Math.cos(rel) * cam.height * 0.32;
    ctx.save();
    ctx.translate(clamp(ex, 60, cam.width - 60), clamp(ey, 80, cam.height - 190));
    ctx.rotate(rel);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, label + ' · ' + dist, clamp(ex, 90, cam.width - 90),
      clamp(ey, 80, cam.height - 190) + 30, 13, AMBER, 'center', '800');
  }
}

export function drawTitle(ctx, state, missions, width, height, time) {
  ctx.fillStyle = 'rgba(10,14,24,0.42)';
  ctx.fillRect(0, 0, width, height);
  const cx = width / 2;
  text(ctx, 'EMBERLINE COURIER', cx, height * 0.16, 64, '#fff3d6', 'center', '900');
  text(ctx, 'Thread the beacon rings. Mind the fuel. Land the mail.', cx, height * 0.16 + 52, 21, INK, 'center', '600');
  const cardW = Math.min(300, width * 0.27);
  missions.forEach((mission, i) => {
    const x = cx + (i - 1) * (cardW + 22) - cardW / 2;
    const y = height * 0.36;
    const selected = state.mission.id === mission.id;
    panel(ctx, x, y, cardW, 196, 16);
    if (selected) {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(x, y, cardW, 196, 16); ctx.stroke();
    }
    text(ctx, 'MISSION ' + mission.id, x + cardW / 2, y + 30, 13, AMBER, 'center', '800');
    text(ctx, mission.name, x + cardW / 2, y + 62, 24, INK, 'center', '800');
    wrapText(ctx, mission.brief, x + cardW / 2, y + 96, cardW - 36, 16, 21);
    text(ctx, mission.rings + ' beacons · fuel ' + mission.fuel, x + cardW / 2, y + 160, 14,
      'rgba(244,234,210,0.85)', 'center', '700');
    text(ctx, 'press ' + mission.id, x + cardW / 2, y + 182, 12, 'rgba(244,234,210,0.6)', 'center', '600');
  });
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click to take off', cx, height * 0.8, 24, AMBER, 'center', '800');
  ctx.globalAlpha = 1;
  text(ctx, 'Arrows / WASD or mouse-drag to fly · Shift/Ctrl throttle · B brake · C cockpit · P pause · M mute',
    cx, height - 34, 15, 'rgba(244,234,210,0.9)', 'center', '600');
}

function wrapText(ctx, str, cx, y, maxWidth, size, lineHeight) {
  ctx.font = '600 ' + size + 'px "Segoe UI", system-ui, sans-serif';
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, cx, ly, size, INK, 'center', '600');
      line = word;
      ly += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, cx, ly, size, INK, 'center', '600');
}

export function drawEndScreen(ctx, state, width, height) {
  ctx.fillStyle = state.landed ? 'rgba(10,26,18,0.55)' : 'rgba(34,12,10,0.58)';
  ctx.fillRect(0, 0, width, height);
  const cx = width / 2;
  const w = Math.min(560, width * 0.8);
  const x = cx - w / 2;
  const y = height * 0.22;
  panel(ctx, x, y, w, 330, 18);
  text(ctx, state.landed ? 'MAIL DELIVERED' : 'SORTIE LOST', cx, y + 52, 42,
    state.landed ? '#7dffb0' : '#ff7a6b', 'center', '900');
  text(ctx, state.landed ? state.landingGrade + ' on the home strip.' : state.crashReason + '.',
    cx, y + 98, 19, INK, 'center', '600');
  const mins = Math.floor(state.time / 60);
  const secs = String(Math.floor(state.time % 60)).padStart(2, '0');
  const rows = [
    ['Beacons lit', state.nextRing + ' / ' + state.rings.length],
    ['Flight time', mins + ':' + secs],
    ['Fuel remaining', Math.round(state.fuel) + ''],
    ['Hull', Math.max(0, Math.round(state.hull)) + '%'],
    ['Final score', state.score.toLocaleString('en-GB')],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 142 + i * 34;
    text(ctx, label, x + 52, ry, 17, 'rgba(244,234,210,0.8)', 'left', '600');
    text(ctx, value, x + w - 52, ry, 18, i === rows.length - 1 ? AMBER : INK, 'right', '800');
  });
  text(ctx, 'Press ENTER to fly again · 1/2/3 choose mission', cx, y + 330 - 24, 16, AMBER, 'center', '700');
}

export function drawPaused(ctx, width, height) {
  ctx.fillStyle = 'rgba(8,10,18,0.55)';
  ctx.fillRect(0, 0, width, height);
  text(ctx, 'PAUSED', width / 2, height / 2 - 16, 48, INK, 'center', '900');
  text(ctx, 'P to resume · the mail can wait a moment', width / 2, height / 2 + 30, 18, AMBER, 'center', '600');
}
