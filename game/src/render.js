// Emberline Courier renderer: a hand-rolled perspective projection onto
// Canvas2D. Chase and cockpit cameras look over a recognisable valley —
// patchwork fields, a winding river, pine ridges, a lit town, snow peaks,
// drifting clouds and glowing beacon rings — with the aircraft in frame.

import { PALETTES, WORLD } from './config.js';
import {
  terrainHeight, riverCentreX, fieldKind, treesInCell, clamp, hash2,
} from './world.js';

export function makeCamera(state, view, width, height, time) {
  const back = view === 'cockpit' ? 2 : 46;
  const up = view === 'cockpit' ? 4.5 : 15;
  const heading = state.heading;
  const pitch = state.pitch * (view === 'cockpit' ? 0.92 : 0.55);
  return {
    x: state.x - Math.sin(heading) * back,
    y: state.y - Math.cos(heading) * back,
    alt: state.alt + up,
    heading, pitch,
    roll: state.roll * (view === 'cockpit' ? 0.96 : 0.62),
    cx: width / 2, cy: height * 0.52,
    focal: height * 1.02,
    width, height, time,
  };
}

/** Project a world point; returns null when behind the camera. */
export function project(cam, x, y, alt) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const sinH = Math.sin(cam.heading);
  const cosH = Math.cos(cam.heading);
  const right = dx * cosH - dy * sinH;
  const forward = dx * sinH + dy * cosH;
  if (forward < 6) return null;
  const upRel = alt - cam.alt;
  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  const camY = upRel * cosP - forward * sinP;
  const camZ = upRel * sinP + forward * cosP;
  if (camZ < 6) return null;
  let sx = cam.cx + (cam.focal * right) / camZ;
  let sy = cam.cy - (cam.focal * camY) / camZ;
  // Roll the whole world around the view centre: the horizon banks.
  const rx = sx - cam.cx;
  const ry = sy - cam.cy;
  const cosR = Math.cos(-cam.roll);
  const sinR = Math.sin(-cam.roll);
  sx = cam.cx + rx * cosR - ry * sinR;
  sy = cam.cy + rx * sinR + ry * cosR;
  return { x: sx, y: sy, depth: camZ, scale: cam.focal / camZ };
}

function poly(ctx, points, fill) {
  if (points.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

export function drawSky(ctx, cam, palette, state) {
  const { width, height } = cam;
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.52, palette.skyMid);
  grad.addColorStop(0.78, palette.skyLow);
  grad.addColorStop(1, palette.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Stars fade in on the night mission.
  if (state.mission.palette === 'night') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 130; i++) {
      const sx = hash2(i, 31) * width;
      const sy = hash2(i, 57) * height * 0.5;
      const tw = 0.5 + 0.5 * Math.sin(cam.time * 2 + i);
      ctx.globalAlpha = 0.35 + tw * 0.6;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Sun (or moon) low over the rim, positioned by heading.
  const sunBearing = state.mission.palette === 'dawn' ? 1.15 : -1.9;
  let rel = sunBearing - state.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.35) {
    const sx = cam.cx + Math.tan(rel) * cam.focal;
    const sy = cam.cy - height * 0.16 + Math.sin(cam.pitch) * cam.focal * 0.8;
    const r = state.mission.palette === 'night' ? 30 : 52;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, r * 4.2);
    glow.addColorStop(0, palette.sun);
    glow.addColorStop(0.25, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, sy, r * 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = palette.sun;
    ctx.beginPath(); ctx.arc(sx, sy, r * 0.62, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawPeaks(ctx, cam, palette, peaks) {
  const sorted = peaks
    .map((p) => ({ p, d: Math.hypot(p.x - cam.x, p.y - cam.y) }))
    .sort((a, b) => b.d - a.d);
  for (const { p } of sorted) {
    const baseL = project(cam, p.x - p.radius, p.y, 0);
    const baseR = project(cam, p.x + p.radius, p.y, 0);
    const tip = project(cam, p.x, p.y, p.height);
    if (!baseL || !baseR || !tip) continue;
    poly(ctx, [baseL, tip, baseR], palette.ridge);
    const snowL = project(cam, p.x - p.radius * 0.2, p.y, p.height * 0.8);
    const snowR = project(cam, p.x + p.radius * 0.2, p.y, p.height * 0.8);
    if (snowL && snowR) poly(ctx, [snowL, tip, snowR], palette.snow);
  }
}

export function drawGround(ctx, cam, palette, state) {
  // Base wash below the horizon so no sky ever shows through gaps.
  ctx.fillStyle = palette.ground;
  const horizonY = cam.cy + Math.sin(cam.pitch) * cam.focal + cam.height * 0.02;
  ctx.save();
  ctx.translate(cam.cx, cam.cy);
  ctx.rotate(-cam.roll);
  ctx.fillRect(-cam.width, horizonY - cam.cy, cam.width * 2, cam.height * 1.6);
  ctx.restore();

  // Patchwork field cells around the aircraft, far to near.
  const cell = 300;
  const range = 9;
  const ccx = Math.round(state.x / cell);
  const ccy = Math.round(state.y / cell);
  const cells = [];
  for (let ix = ccx - range; ix <= ccx + range; ix++) {
    for (let iy = ccy - range; iy <= ccy + range; iy++) {
      const wx = ix * cell;
      const wy = iy * cell;
      cells.push({ ix, iy, wx, wy, d: Math.hypot(wx - cam.x, wy - cam.y) });
    }
  }
  cells.sort((a, b) => b.d - a.d);
  const fieldColours = [palette.fieldA, palette.fieldB, palette.fieldC];
  for (const c of cells) {
    if (c.d > 3100) continue;
    const corners = [
      [c.wx, c.wy], [c.wx + cell, c.wy],
      [c.wx + cell, c.wy + cell], [c.wx, c.wy + cell],
    ].map(([x, y]) => project(cam, x, y, terrainHeight(x, y)));
    if (corners.some((p) => !p)) continue;
    const fogMix = clamp(c.d / 3200, 0, 0.75);
    ctx.globalAlpha = 1 - fogMix * 0.55;
    poly(ctx, corners, fieldColours[fieldKind(c.ix, c.iy)]);
    ctx.globalAlpha = 1;
  }
}

export function drawRiver(ctx, cam, palette, state) {
  const step = 220;
  const startY = Math.floor((state.y - 2600) / step) * step;
  const segments = [];
  for (let y = startY; y < state.y + 3000; y += step) {
    segments.push(y);
  }
  segments.sort((a, b) => Math.abs(b - cam.y) - Math.abs(a - cam.y));
  for (const y of segments) {
    const x0 = riverCentreX(y);
    const x1 = riverCentreX(y + step);
    const w = 58;
    const pts = [
      project(cam, x0 - w, y, terrainHeight(x0, y) + 1.5),
      project(cam, x0 + w, y, terrainHeight(x0, y) + 1.5),
      project(cam, x1 + w, y + step, terrainHeight(x1, y + step) + 1.5),
      project(cam, x1 - w, y + step, terrainHeight(x1, y + step) + 1.5),
    ];
    if (pts.some((p) => !p)) continue;
    poly(ctx, pts, palette.river);
    // Sun glitter down the middle of the water.
    const mid0 = project(cam, x0, y, terrainHeight(x0, y) + 2);
    const mid1 = project(cam, x1, y + step, terrainHeight(x1, y + step) + 2);
    if (mid0 && mid1) {
      ctx.strokeStyle = 'rgba(255,230,180,0.35)';
      ctx.lineWidth = Math.max(1, mid0.scale * 7);
      ctx.beginPath(); ctx.moveTo(mid0.x, mid0.y); ctx.lineTo(mid1.x, mid1.y); ctx.stroke();
    }
  }
}

export function drawRunway(ctx, cam, palette, state) {
  const r = WORLD.runway;
  const hw = r.width / 2;
  const hl = r.length / 2;
  const ground = terrainHeight(r.x, r.y) + 1;
  const corners = [
    project(cam, r.x - hw, r.y - hl, ground),
    project(cam, r.x + hw, r.y - hl, ground),
    project(cam, r.x + hw, r.y + hl, ground),
    project(cam, r.x - hw, r.y + hl, ground),
  ];
  if (corners.some((p) => !p)) return;
  poly(ctx, corners, '#3c4048');
  // Threshold bars, centreline dashes and edge lights.
  for (let i = 0; i < 12; i++) {
    const y = r.y - hl + 34 + i * ((r.length - 68) / 11);
    const a = project(cam, r.x, y, ground + 0.4);
    const b = project(cam, r.x, y + 22, ground + 0.4);
    if (a && b) {
      ctx.strokeStyle = 'rgba(245,245,240,0.92)';
      ctx.lineWidth = Math.max(1, a.scale * 3.2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  const blink = 0.65 + 0.35 * Math.sin(cam.time * 4);
  for (let i = 0; i <= 10; i++) {
    const y = r.y - hl + (i / 10) * r.length;
    for (const side of [-1, 1]) {
      const p = project(cam, r.x + side * (hw + 4), y, ground + 2);
      if (!p) continue;
      ctx.fillStyle = 'rgba(255,214,120,' + blink.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 2.4), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Home beacon tower beside the strip.
  const towerBase = project(cam, r.x + 90, r.y + 120, ground);
  const towerTop = project(cam, r.x + 90, r.y + 120, ground + 64);
  if (towerBase && towerTop) {
    ctx.strokeStyle = '#2c2f36';
    ctx.lineWidth = Math.max(1.5, towerBase.scale * 3);
    ctx.beginPath(); ctx.moveTo(towerBase.x, towerBase.y); ctx.lineTo(towerTop.x, towerTop.y); ctx.stroke();
    const sweep = (Math.sin(cam.time * 1.4) > 0) ? '#7dffb0' : '#ffe27a';
    ctx.fillStyle = sweep;
    ctx.beginPath(); ctx.arc(towerTop.x, towerTop.y, Math.max(2, towerTop.scale * 4), 0, Math.PI * 2); ctx.fill();
  }
  void palette; void state;
}

export function drawTownAndTrees(ctx, cam, palette, state, town) {
  const drawables = [];
  for (const house of town) {
    drawables.push({ kind: 'house', item: house, d: Math.hypot(house.x - cam.x, house.y - cam.y) });
  }
  const cell = 260;
  const ccx = Math.round(state.x / cell);
  const ccy = Math.round(state.y / cell);
  for (let ix = ccx - 6; ix <= ccx + 6; ix++) {
    for (let iy = ccy - 6; iy <= ccy + 6; iy++) {
      for (const tree of treesInCell(ix, iy)) {
        drawables.push({ kind: 'tree', item: tree, d: Math.hypot(tree.x - cam.x, tree.y - cam.y) });
      }
    }
  }
  drawables.sort((a, b) => b.d - a.d);
  for (const { kind, item, d } of drawables) {
    if (d > 2400) continue;
    if (kind === 'tree') {
      const base = project(cam, item.x, item.y, item.ground);
      const tip = project(cam, item.x, item.y, item.ground + item.size);
      if (!base || !tip) continue;
      const w = Math.max(1.2, base.scale * item.size * 0.34);
      poly(ctx, [
        { x: base.x - w, y: base.y }, tip, { x: base.x + w, y: base.y },
      ], '#274a2e');
    } else {
      const g = terrainHeight(item.x, item.y);
      const hw = item.w / 2;
      const frontL = project(cam, item.x - hw, item.y, g);
      const frontR = project(cam, item.x + hw, item.y, g);
      const topL = project(cam, item.x - hw, item.y, g + item.h);
      const topR = project(cam, item.x + hw, item.y, g + item.h);
      const ridge = project(cam, item.x, item.y, g + item.h + item.w * 0.34);
      if (!frontL || !frontR || !topL || !topR || !ridge) continue;
      poly(ctx, [frontL, frontR, topR, topL], palette.townWall);
      poly(ctx, [topL, ridge, topR], palette.townRoof);
      if (item.lit && d < 1500) {
        ctx.fillStyle = 'rgba(255,205,110,0.95)';
        const s = Math.max(1.4, frontL.scale * 4.5);
        ctx.fillRect((frontL.x + frontR.x) / 2 - s / 2, (topL.y + frontL.y) / 2, s, s * 1.2);
      }
    }
  }
}

export function drawRings(ctx, cam, state) {
  // Far rings first so the active beacon draws on top.
  const order = state.rings
    .map((ring, i) => ({ ring, i, d: Math.hypot(ring.x - cam.x, ring.y - cam.y) }))
    .sort((a, b) => b.d - a.d);
  for (const { ring, i, d } of order) {
    if (d > 2800 && i !== state.nextRing) continue;
    if (i > state.nextRing + 1) continue;
    const active = i === state.nextRing;
    const done = ring.passed;
    const pulse = active ? 1 + Math.sin(cam.time * 5) * 0.045 : 1;
    const points = [];
    const segments = 42;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const lateral = Math.cos(a) * ring.radius * pulse;
      const vertical = Math.sin(a) * ring.radius * pulse;
      const wx = ring.x + lateral * Math.cos(ring.heading);
      const wy = ring.y - lateral * Math.sin(ring.heading);
      points.push(project(cam, wx, wy, ring.alt + vertical));
    }
    if (points.some((p) => !p)) continue;
    const centre = project(cam, ring.x, ring.y, ring.alt);
    if (!centre) continue;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    if (active) {
      ctx.strokeStyle = 'rgba(255,120,60,0.28)';
      ctx.lineWidth = Math.max(6, centre.scale * 15);
      ctx.stroke();
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = Math.max(2.4, centre.scale * 6.5);
      ctx.stroke();
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = Math.max(1.2, centre.scale * 2.4);
      ctx.stroke();
      // Beacon lamps around the rim.
      for (let s = 0; s < 8; s++) {
        const p = points[Math.floor((s / 8) * segments)];
        ctx.fillStyle = (Math.floor(cam.time * 3) + s) % 2 ? '#ffe27a' : '#ff8a4b';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.8, centre.scale * 3.6), 0, Math.PI * 2);
        ctx.fill();
      }
      // A soft pillar of light so the target reads from far off.
      const groundP = project(cam, ring.x, ring.y, terrainHeight(ring.x, ring.y));
      if (groundP) {
        ctx.strokeStyle = 'rgba(255,179,71,0.30)';
        ctx.lineWidth = Math.max(2, centre.scale * 5);
        ctx.setLineDash([10, 12]);
        ctx.beginPath(); ctx.moveTo(groundP.x, groundP.y); ctx.lineTo(centre.x, centre.y); ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      ctx.strokeStyle = done ? 'rgba(125,255,176,0.55)' : 'rgba(160,190,220,0.5)';
      ctx.lineWidth = Math.max(1.4, centre.scale * 4);
      ctx.stroke();
    }
  }
}

export function drawClouds(ctx, cam, palette, clouds, state) {
  const sorted = clouds
    .map((c) => ({ c, d: Math.hypot(c.x - cam.x, c.y - cam.y) }))
    .sort((a, b) => b.d - a.d);
  for (const { c } of sorted) {
    const p = project(cam, c.x, c.y, c.alt);
    if (!p || p.depth < 120) continue;
    const w = c.scale * p.scale;
    if (w < 8 || w > cam.width * 1.4) continue;
    ctx.fillStyle = palette.cloud;
    for (let i = 0; i < c.puffs; i++) {
      const off = (hash2(Math.floor(c.seed), i) - 0.5) * w * 1.15;
      const r = w * (0.22 + hash2(i, Math.floor(c.seed)) * 0.2);
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + Math.sin(c.seed + i) * r * 0.24, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  void state;
}

/** The courier plane in chase view: banking wings, spinning prop, nav lights. */
export function drawAircraft(ctx, cam, state, time) {
  const cx = cam.cx;
  const cy = cam.cy + cam.height * 0.1;
  const s = cam.height / 1020;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.roll * 0.88);
  ctx.scale(s, s);

  const body = '#e8e2d4';
  const trim = '#c7512f';
  const dark = '#33383f';

  // Tailplane and fin.
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.moveTo(-58, 58); ctx.lineTo(58, 58); ctx.lineTo(40, 76); ctx.lineTo(-40, 76);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-7, 74); ctx.lineTo(0, 18); ctx.lineTo(9, 74); ctx.closePath(); ctx.fill();
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.moveTo(-3, 40); ctx.lineTo(0, 18); ctx.lineTo(5, 40); ctx.closePath(); ctx.fill();

  // Main wing, slight dihedral, ailerons deflect with roll input feel.
  const wing = ctx.createLinearGradient(-215, 0, 215, 0);
  wing.addColorStop(0, '#b8432a');
  wing.addColorStop(0.5, '#e0643c');
  wing.addColorStop(1, '#b8432a');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-218, -6); ctx.lineTo(-30, 16); ctx.lineTo(30, 16); ctx.lineTo(218, -6);
  ctx.lineTo(206, 14); ctx.lineTo(28, 34); ctx.lineTo(-28, 34); ctx.lineTo(-206, 14);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(-196, 2, 44, 7);
  ctx.fillRect(152, 2, 44, 7);

  // Fuselage tapering to the tail.
  const fus = ctx.createLinearGradient(-34, 0, 34, 0);
  fus.addColorStop(0, '#cbbfa5');
  fus.addColorStop(0.5, body);
  fus.addColorStop(1, '#cbbfa5');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(-30, -58);
  ctx.quadraticCurveTo(-36, 6, -15, 62);
  ctx.quadraticCurveTo(0, 82, 15, 62);
  ctx.quadraticCurveTo(36, 6, 30, -58);
  ctx.quadraticCurveTo(0, -74, -30, -58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(-31, 24, 62, 10);

  // Canopy glass with the pilot's helmet inside.
  const glass = ctx.createLinearGradient(-20, -56, 20, -6);
  glass.addColorStop(0, '#9fd4e8');
  glass.addColorStop(0.55, '#3f7ea6');
  glass.addColorStop(1, '#27506e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -30, 21, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.arc(0, -22, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-8, -44, 6, 13, -0.4, 0, Math.PI * 2); ctx.fill();

  // Mail satchel slung under the fuselage.
  ctx.fillStyle = '#7a5230';
  ctx.beginPath();
  ctx.roundRect(-17, 36, 34, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#f6e7c8';
  ctx.fillRect(-11, 43, 22, 11);
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2;
  ctx.strokeRect(-11, 43, 22, 11);

  // Landing gear drops when slow and low.
  const gearDown = !state.airborne || state.speed < 58;
  if (gearDown) {
    ctx.strokeStyle = dark;
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 24, 30); ctx.lineTo(side * 44, 66); ctx.stroke();
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.ellipse(side * 47, 72, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9aa3ad';
      ctx.beginPath(); ctx.arc(side * 47, 72, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Propeller blur disc at the nose.
  const propAlpha = 0.1 + state.throttle * 0.22;
  ctx.fillStyle = 'rgba(40,42,48,' + propAlpha.toFixed(2) + ')';
  ctx.beginPath(); ctx.ellipse(0, -66, 74, 13, 0, 0, Math.PI * 2); ctx.fill();
  const bladeAngle = time * (14 + state.throttle * 60);
  ctx.strokeStyle = 'rgba(30,30,34,0.65)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 2; i++) {
    const a = bladeAngle + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -68, -66 + Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * 68, -66 - Math.sin(a) * 11);
    ctx.stroke();
  }
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.ellipse(0, -66, 11, 9, 0, 0, Math.PI * 2); ctx.fill();

  // Navigation lights and strobe.
  ctx.fillStyle = '#ff4b4b';
  ctx.beginPath(); ctx.arc(-214, 2, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#51ff8a';
  ctx.beginPath(); ctx.arc(214, 2, 5, 0, Math.PI * 2); ctx.fill();
  if (Math.sin(time * 6) > 0.86) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 76, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Cockpit foreground: glareshield, nose, prop arc and window frame. */
export function drawCockpitFrame(ctx, cam, state, time) {
  const { width, height } = cam;
  ctx.save();
  // Nose and cowling.
  const noseGrad = ctx.createLinearGradient(0, height * 0.62, 0, height);
  noseGrad.addColorStop(0, '#e0643c');
  noseGrad.addColorStop(1, '#8f3520');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.moveTo(width * 0.36, height);
  ctx.quadraticCurveTo(width * 0.44, height * 0.66, width * 0.5, height * 0.645);
  ctx.quadraticCurveTo(width * 0.56, height * 0.66, width * 0.64, height);
  ctx.closePath(); ctx.fill();
  // Prop arc.
  ctx.strokeStyle = 'rgba(35,35,40,' + (0.12 + state.throttle * 0.2).toFixed(2) + ')';
  ctx.lineWidth = height * 0.02;
  ctx.beginPath();
  ctx.ellipse(width / 2, height * 0.66, width * 0.17, height * 0.045, 0, 0, Math.PI * 2);
  ctx.stroke();
  const a = time * (16 + state.throttle * 55);
  ctx.strokeStyle = 'rgba(30,30,34,0.55)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(width / 2 - Math.cos(a) * width * 0.16, height * 0.66 - Math.sin(a) * height * 0.04);
  ctx.lineTo(width / 2 + Math.cos(a) * width * 0.16, height * 0.66 + Math.sin(a) * height * 0.04);
  ctx.stroke();
  // Window pillars.
  ctx.fillStyle = '#22262d';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(width * 0.075, 0); ctx.lineTo(width * 0.16, height); ctx.lineTo(0, height);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, 0); ctx.lineTo(width * 0.925, 0); ctx.lineTo(width * 0.84, height); ctx.lineTo(width, height);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, width, height * 0.045);
  ctx.restore();
}

export function paletteFor(state) {
  return PALETTES[state.mission.palette];
}
