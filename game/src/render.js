// Chase-view renderer: painted sky, polygon terrain, lit instruments.
// Everything is drawn from the game's own state — no image assets at all.
import {
  WORLD, ISLANDS, TREES, HOUSES, LAMPS, LANDMARKS,
  heightAt, terrainKind, headingDeg, wrapAngle,
} from './world.js';
import { targetOf, distanceTo, RING_RADIUS, clamp } from './game.js';

export const W = 1280, H = 720;
const FOCAL = 760;

const PALETTE = {
  sea: ['#247b9c', '#2a87a8', '#2f92b2'],
  sand: ['#e8cf9a', '#efd9a8', '#e2c488'],
  meadow: ['#7fae56', '#8fbc62', '#6f9c4a'],
  field: ['#c9a94e', '#d8ba5e', '#b8943e'],
  forest: ['#3f7a44', '#4c8a4e', '#356b3c'],
  rock: ['#7d7a72', '#8d897e', '#6d6a62'],
  snow: ['#f4f1e8', '#ffffff', '#e6e2d4'],
};

export function makeCamera(s) {
  const back = 34;
  return {
    x: s.x - Math.sin(s.heading) * back,
    z: s.z - Math.cos(s.heading) * back,
    alt: s.alt + 13,
    heading: s.heading,
    pitch: s.pitch,
    roll: s.roll,
  };
}

// Project a world point; returns null when behind the camera.
export function project(cam, x, z, alt) {
  const dx = x - cam.x, dz = z - cam.z;
  const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
  const fwd = dx * sin + dz * cos;
  const right = dx * cos - dz * sin;
  if (fwd < 6) return null;
  const horizon = H * 0.46 + cam.pitch * 300;
  return {
    x: W / 2 + (right / fwd) * FOCAL,
    y: horizon - ((alt - cam.alt) / fwd) * FOCAL,
    fwd, right, scale: FOCAL / fwd,
  };
}

export function drawScene(ctx, s, t, opts = {}) {
  const cam = makeCamera(s);
  const shakeX = s.shake ? (Math.random() - 0.5) * 7 * s.shake : 0;
  const shakeY = s.shake ? (Math.random() - 0.5) * 6 * s.shake : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawSky(ctx, s, cam, t, opts.dusk || 0);
  drawTerrain(ctx, s, cam, t);
  drawRunway(ctx, cam, t);
  drawScenery(ctx, cam, t);
  drawRings(ctx, s, cam, t);
  drawClouds(ctx, s, cam, t);
  drawBirds(ctx, s, t);
  ctx.restore();
  drawPlane(ctx, s, t);
  drawPanel(ctx, s, t);
  if (s.phase === 'flying' || s.phase === 'paused') drawHud(ctx, s, t, opts);
}

function drawSky(ctx, s, cam, t, dusk) {
  const horizon = H * 0.46 + cam.pitch * 300;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (dusk > 0.5) {
    g.addColorStop(0, '#2c3e70'); g.addColorStop(0.42, '#7a5a8e');
    g.addColorStop(0.62, '#e8836b'); g.addColorStop(0.72, '#f7b267'); g.addColorStop(1, '#2a6f8e');
  } else {
    g.addColorStop(0, '#3d7fb8'); g.addColorStop(0.38, '#7db8d9');
    g.addColorStop(0.58, '#cfe8ef'); g.addColorStop(0.68, '#fdeec9'); g.addColorStop(1, '#2a87a8');
  }
  ctx.fillStyle = g;
  ctx.fillRect(-10, -10, W + 20, H + 20);

  // Sun low over the archipelago, placed by heading so turns feel real.
  const sunBearing = 1.15; // east-north-east dawn
  const rel = wrapAngle(sunBearing - cam.heading);
  if (Math.abs(rel) < 1.25) {
    const sx = W / 2 + Math.tan(rel) * FOCAL;
    const sy = horizon - 118 + cam.pitch * 120;
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 300);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.18, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 300, sy - 300, 600, 600);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,226,160,0.85)';
    ctx.beginPath(); ctx.arc(sx, sy, 44, 0, Math.PI * 2); ctx.globalAlpha = 0.35; ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Distant island silhouettes on the horizon line.
  ctx.fillStyle = dusk > 0.5 ? 'rgba(52,52,96,0.55)' : 'rgba(70,110,140,0.45)';
  for (const isle of ISLANDS) {
    const p = project(cam, isle.x, isle.z, isle.h * 0.55);
    if (!p || p.fwd < 900) continue;
    const wdt = clamp(isle.rx * p.scale * 1.5, 30, 620);
    const hgt = clamp(isle.h * p.scale * 0.9, 6, 120);
    ctx.beginPath();
    ctx.moveTo(p.x - wdt / 2, horizon + 6);
    ctx.quadraticCurveTo(p.x, horizon - hgt, p.x + wdt / 2, horizon + 6);
    ctx.closePath(); ctx.fill();
  }
}

function shadeFor(kind, x, z, h, dist) {
  const base = PALETTE[kind] || PALETTE.meadow;
  const pick = Math.abs(Math.floor(x / 180) + Math.floor(z / 180) * 3) % 3;
  let col = base[pick];
  if (kind === 'sea') {
    const sparkle = Math.sin(x * 0.02 + z * 0.017) > 0.86;
    if (sparkle) col = '#7fc6d8';
  }
  // Aerial perspective: far ground melts toward the dawn haze.
  const fog = clamp((dist - 700) / 4200, 0, 0.72);
  if (fog <= 0) return col;
  return mix(col, '#cfe0e4', fog);
}

function mix(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function drawTerrain(ctx, s, cam, t) {
  const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
  // Rows of ground from the horizon toward the camera, far first.
  const rows = [];
  for (let d = 4600; d > 40; d *= 0.905) rows.push(d);
  rows.push(26);
  const cols = 41;
  let prev = null;
  for (const d of rows) {
    const rowPts = [];
    const spread = d * 1.55 + 120;
    for (let i = 0; i < cols; i++) {
      const lat = -spread + (2 * spread * i) / (cols - 1);
      const wx = cam.x + sin * d + cos * lat;
      const wz = cam.z + cos * d - sin * lat;
      const h = heightAt(wx, wz);
      const p = project(cam, wx, wz, Math.max(h, 0));
      rowPts.push(p ? { ...p, wx, wz, h } : null);
    }
    if (prev) {
      for (let i = 0; i < cols - 1; i++) {
        const a = prev[i], b = prev[i + 1], c = rowPts[i + 1], e = rowPts[i];
        if (!a || !b || !c || !e) continue;
        const mx = (a.wx + c.wx) / 2, mz = (a.wz + c.wz) / 2;
        const mh = (a.h + b.h + c.h + e.h) / 4;
        ctx.fillStyle = shadeFor(terrainKind(mx, mz, mh), mx, mz, mh, d);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(e.x, e.y);
        ctx.closePath(); ctx.fill();
      }
    }
    prev = rowPts;
  }
}

function groundQuad(ctx, cam, pts, alt, fill) {
  const ps = pts.map(([x, z]) => project(cam, x, z, alt));
  if (ps.some(p => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(ps[0].x, ps[0].y);
  for (let i = 1; i < ps.length; i++) ctx.lineTo(ps[i].x, ps[i].y);
  ctx.closePath(); ctx.fill();
  return true;
}

function drawRunway(ctx, cam, t) {
  const r = WORLD.runway;
  const hw = r.width / 2, hl = r.length / 2, alt = r.elevation + 1.2;
  // Grass apron, then the strip itself.
  groundQuad(ctx, cam, [
    [r.x - hw - 46, r.z - hl - 60], [r.x + hw + 46, r.z - hl - 60],
    [r.x + hw + 46, r.z + hl + 60], [r.x - hw - 46, r.z + hl + 60],
  ], alt - 0.4, '#86a860');
  const ok = groundQuad(ctx, cam, [
    [r.x - hw, r.z - hl], [r.x + hw, r.z - hl],
    [r.x + hw, r.z + hl], [r.x - hw, r.z + hl],
  ], alt, '#3c4148');
  if (!ok) return;
  // Threshold bars and centreline dashes.
  for (let i = -2; i <= 2; i++) {
    groundQuad(ctx, cam, [
      [r.x + i * 10 - 3, r.z - hl + 8], [r.x + i * 10 + 3, r.z - hl + 8],
      [r.x + i * 10 + 3, r.z - hl + 44], [r.x + i * 10 - 3, r.z - hl + 44],
    ], alt + 0.3, '#f2ead2');
    groundQuad(ctx, cam, [
      [r.x + i * 10 - 3, r.z + hl - 44], [r.x + i * 10 + 3, r.z + hl - 44],
      [r.x + i * 10 + 3, r.z + hl - 8], [r.x + i * 10 - 3, r.z + hl - 8],
    ], alt + 0.3, '#f2ead2');
  }
  for (let z = -hl + 80; z < hl - 60; z += 72) {
    groundQuad(ctx, cam, [
      [r.x - 2.4, r.z + z], [r.x + 2.4, r.z + z],
      [r.x + 2.4, r.z + z + 38], [r.x - 2.4, r.z + z + 38],
    ], alt + 0.3, '#f7f0d8');
  }
  // Edge lights, lit and twinkling.
  for (let z = -hl; z <= hl; z += 64) {
    for (const side of [-1, 1]) {
      const p = project(cam, r.x + side * (hw + 7), r.z + z, alt + 2);
      if (!p) continue;
      const tw = 0.75 + 0.25 * Math.sin(t * 4 + z * 0.05 + side);
      ctx.fillStyle = `rgba(255,214,120,${tw})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.scale, 1.2, 5), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawScenery(ctx, cam, t) {
  const items = [];
  for (const tr of TREES) items.push({ ...tr, kind: 'tree' });
  for (const hs of HOUSES) items.push({ ...hs, kind: 'house' });
  for (const lm of LAMPS) items.push({ ...lm, kind: 'lamp' });
  const drawn = [];
  for (const it of items) {
    const p = project(cam, it.x, it.z, it.h);
    if (!p || p.fwd > 2600 || p.x < -80 || p.x > W + 80) continue;
    drawn.push({ it, p });
  }
  drawn.sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { it, p } of drawn) {
    if (it.kind === 'tree') {
      const hgt = clamp(26 * it.s * p.scale, 2, 64);
      const wid = hgt * 0.42;
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(p.x - 1.5, p.y - hgt * 0.22, 3, hgt * 0.22);
      ctx.fillStyle = it.r > 0.5 ? '#2f6b3a' : '#3c7d46';
      for (let tier = 0; tier < 3; tier++) {
        const ty = p.y - hgt * (0.18 + tier * 0.27);
        const tw = wid * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(p.x - tw / 2, ty); ctx.lineTo(p.x + tw / 2, ty);
        ctx.lineTo(p.x, ty - hgt * 0.34); ctx.closePath(); ctx.fill();
      }
    } else if (it.kind === 'house') {
      const wdt = clamp(30 * it.s * p.scale, 3, 74);
      const hgt = wdt * 0.62;
      ctx.fillStyle = it.r > 0.6 ? '#f0e2c8' : it.r > 0.3 ? '#e8d3ae' : '#dcc7a4';
      ctx.fillRect(p.x - wdt / 2, p.y - hgt, wdt, hgt);
      ctx.fillStyle = it.r > 0.5 ? '#a84a3a' : '#7a5a8e';
      ctx.beginPath();
      ctx.moveTo(p.x - wdt * 0.58, p.y - hgt);
      ctx.lineTo(p.x + wdt * 0.58, p.y - hgt);
      ctx.lineTo(p.x, p.y - hgt * 1.55);
      ctx.closePath(); ctx.fill();
      // Lit windows — the archipelago is waking up.
      ctx.fillStyle = 'rgba(255,205,110,0.95)';
      const ww = Math.max(1.4, wdt * 0.13);
      ctx.fillRect(p.x - wdt * 0.3, p.y - hgt * 0.62, ww, ww * 1.2);
      ctx.fillRect(p.x + wdt * 0.16, p.y - hgt * 0.62, ww, ww * 1.2);
    } else {
      const hgt = clamp(15 * p.scale, 2, 34);
      ctx.strokeStyle = '#4a4238'; ctx.lineWidth = Math.max(1, p.scale);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - hgt); ctx.stroke();
      const glow = ctx.createRadialGradient(p.x, p.y - hgt, 1, p.x, p.y - hgt, hgt * 0.9);
      glow.addColorStop(0, 'rgba(255,216,130,0.9)');
      glow.addColorStop(1, 'rgba(255,216,130,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y - hgt, hgt * 0.9, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const lm of LANDMARKS) drawLandmark(ctx, cam, lm, t);
}

function drawLandmark(ctx, cam, lm, t) {
  const baseH = heightAt(lm.x, lm.z);
  const p = project(cam, lm.x, lm.z, baseH);
  if (!p || p.fwd > 4200) return;
  const u = clamp(p.scale, 0.08, 2.4);
  if (lm.kind === 'lighthouse') {
    const hgt = 120 * u, wid = 26 * u;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#c8452c' : '#f6efe0';
      const y0 = p.y - hgt * i / 5, y1 = p.y - hgt * (i + 1) / 5;
      const w0 = wid * (1 - i * 0.09), w1 = wid * (1 - (i + 1) * 0.09);
      ctx.beginPath();
      ctx.moveTo(p.x - w0 / 2, y0); ctx.lineTo(p.x + w0 / 2, y0);
      ctx.lineTo(p.x + w1 / 2, y1); ctx.lineTo(p.x - w1 / 2, y1);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#2e3440';
    ctx.fillRect(p.x - wid * 0.34, p.y - hgt - 16 * u, wid * 0.68, 16 * u);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(p.x - wid * 0.2, p.y - hgt - 13 * u, wid * 0.4, 10 * u);
    // Rotating beam.
    const a = t * 0.7;
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#fff2b8';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - hgt - 8 * u);
    ctx.lineTo(p.x + Math.cos(a) * 520 * u, p.y - hgt + Math.sin(a) * 90 * u - 40 * u);
    ctx.lineTo(p.x + Math.cos(a) * 520 * u, p.y - hgt + Math.sin(a) * 90 * u + 40 * u);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (lm.kind === 'windmill') {
    const hgt = 78 * u, wid = 30 * u;
    ctx.fillStyle = '#efe3cb';
    ctx.beginPath();
    ctx.moveTo(p.x - wid / 2, p.y); ctx.lineTo(p.x + wid / 2, p.y);
    ctx.lineTo(p.x + wid * 0.3, p.y - hgt); ctx.lineTo(p.x - wid * 0.3, p.y - hgt);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5a3a';
    ctx.beginPath();
    ctx.moveTo(p.x - wid * 0.42, p.y - hgt); ctx.lineTo(p.x + wid * 0.42, p.y - hgt);
    ctx.lineTo(p.x, p.y - hgt - 24 * u); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f6efe0'; ctx.lineWidth = Math.max(1.4, 4 * u);
    for (let i = 0; i < 4; i++) {
      const a = t * 0.9 + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - hgt - 6 * u);
      ctx.lineTo(p.x + Math.cos(a) * 52 * u, p.y - hgt - 6 * u + Math.sin(a) * 52 * u);
      ctx.stroke();
    }
  } else if (lm.kind === 'hangar') {
    const wid = 150 * u, hgt = 52 * u;
    ctx.fillStyle = '#5f7d8a';
    ctx.beginPath();
    ctx.moveTo(p.x - wid / 2, p.y);
    ctx.quadraticCurveTo(p.x, p.y - hgt * 1.7, p.x + wid / 2, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#47616e';
    ctx.beginPath();
    ctx.moveTo(p.x - wid * 0.34, p.y);
    ctx.quadraticCurveTo(p.x, p.y - hgt * 1.25, p.x + wid * 0.34, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `bold ${Math.max(7, 15 * u)}px Georgia, serif`;
    ctx.textAlign = 'center';
    if (u > 0.35) ctx.fillText('POST', p.x, p.y - hgt * 0.72);
  } else {
    // Beacon / post tower: stone shaft with a lit lantern room.
    const hgt = (lm.kind === 'beacon' ? 86 : 70) * u, wid = 24 * u;
    ctx.fillStyle = '#9a8f7c';
    ctx.fillRect(p.x - wid / 2, p.y - hgt, wid, hgt);
    ctx.fillStyle = '#6d6353';
    ctx.fillRect(p.x - wid * 0.66, p.y - hgt - 10 * u, wid * 1.32, 12 * u);
    ctx.fillStyle = '#ffd873';
    ctx.beginPath(); ctx.arc(p.x, p.y - hgt - 20 * u, Math.max(2, 7 * u), 0, Math.PI * 2); ctx.fill();
  }
}

function drawRings(ctx, s, cam, t) {
  const rings = s.route.rings;
  const order = rings.map((r, i) => ({ r, i })).sort((a, b) => {
    const pa = project(cam, a.r.x, a.r.z, a.r.alt);
    const pb = project(cam, b.r.x, b.r.z, b.r.alt);
    return (pb?.fwd ?? 0) - (pa?.fwd ?? 0);
  });
  for (const { r, i } of order) {
    if (i < s.ringIndex) continue;
    const p = project(cam, r.x, r.z, r.alt);
    if (!p) continue;
    const active = i === s.ringIndex;
    const radius = clamp(RING_RADIUS * p.scale, 3, 340);
    ctx.save();
    if (active) {
      const pulse = 1 + Math.sin(t * 4) * 0.045;
      const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.7, p.x, p.y, radius * 1.45);
      glow.addColorStop(0, 'rgba(255,205,90,0)');
      glow.addColorStop(0.75, 'rgba(255,205,90,0.4)');
      glow.addColorStop(1, 'rgba(255,205,90,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, radius * 1.45 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd873';
      ctx.lineWidth = clamp(9 * p.scale, 2.5, 15);
      ctx.beginPath(); ctx.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#fff6da';
      ctx.lineWidth = clamp(3 * p.scale, 1, 5);
      ctx.beginPath(); ctx.arc(p.x, p.y, radius * pulse, 0, Math.PI * 2); ctx.stroke();
      // Pennant flags around the brass ring.
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + t * 0.4;
        const fx = p.x + Math.cos(a) * radius * pulse;
        const fy = p.y + Math.sin(a) * radius * pulse;
        const fs = clamp(15 * p.scale, 3, 22);
        ctx.fillStyle = k % 2 ? '#c8452c' : '#1f7a8c';
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + fs, fy + fs * 0.32);
        ctx.lineTo(fx, fy + fs * 0.64);
        ctx.closePath(); ctx.fill();
      }
      // Letter satchel swinging at the ring's heart.
      if (radius > 26) {
        const sway = Math.sin(t * 2.2) * radius * 0.08;
        ctx.fillStyle = '#8a5a3a';
        roundRect(ctx, p.x - radius * 0.2 + sway, p.y - radius * 0.13, radius * 0.4, radius * 0.3, 5);
        ctx.fill();
        ctx.fillStyle = '#f6efe0';
        roundRect(ctx, p.x - radius * 0.13 + sway, p.y - radius * 0.2, radius * 0.26, radius * 0.17, 3);
        ctx.fill();
        ctx.strokeStyle = '#c8452c'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x - radius * 0.13 + sway, p.y - radius * 0.2);
        ctx.lineTo(p.x + sway, p.y - radius * 0.08);
        ctx.lineTo(p.x + radius * 0.13 + sway, p.y - radius * 0.2);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(220,235,240,0.55)';
      ctx.lineWidth = clamp(5 * p.scale, 1.4, 8);
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
}

function drawClouds(ctx, s, cam, t) {
  // Fixed puffs drifting over the islands, drawn as soft billboards.
  for (let i = 0; i < 26; i++) {
    const seed = i * 137.5;
    const cx = Math.sin(seed) * 3400 + ((t * 9 + i * 260) % 900) - 450;
    const cz = Math.cos(seed * 1.7) * 3400;
    const alt = 620 + (i % 5) * 90;
    const p = project(cam, cx, cz, alt);
    if (!p || p.fwd > 5200) continue;
    const wdt = clamp(340 * p.scale, 26, 430);
    ctx.save();
    ctx.globalAlpha = clamp(1.15 - p.fwd / 5200, 0.25, 0.92);
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * wdt * 0.2;
      const oy = Math.sin(seed + k * 2.1) * wdt * 0.05;
      const r = wdt * (0.2 - Math.abs(k - 2) * 0.035);
      const g = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.3, r * 0.15, p.x + ox, p.y + oy, r);
      g.addColorStop(0, 'rgba(255,252,246,0.95)');
      g.addColorStop(0.7, 'rgba(246,240,232,0.75)');
      g.addColorStop(1, 'rgba(246,240,232,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawBirds(ctx, s, t) {
  ctx.strokeStyle = 'rgba(38,52,66,0.8)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 211 + t * (26 + i * 4)) % (W + 240)) - 120;
    const by = 120 + i * 26 + Math.sin(t * 1.6 + i * 2) * 12;
    const flap = Math.sin(t * 9 + i * 1.7) * 6;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap);
    ctx.quadraticCurveTo(bx - 4, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 4, bx + 13, by + flap);
    ctx.stroke();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The mail plane herself: teal-and-cream, red scarf streaming, seen from
// just behind and above so the terrain, ring and runway stay in frame.
function drawPlane(ctx, s, t) {
  const cx = W / 2;
  const cy = H * 0.665 - s.pitch * 90;
  const bob = Math.sin(t * 2.4) * 3;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(-s.roll * 0.72);

  // Soft shadow blob is skipped in chase view; speed streaks sell motion.
  if (s.speed > 96) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const sx = (i % 2 ? 1 : -1) * (230 + (i * 67) % 260);
      const sy = -90 + i * 26 + Math.sin(t * 13 + i) * 8;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (i % 2 ? 52 : -52), sy + 4); ctx.stroke();
    }
  }

  // Main wing (behind fuselage), slight dihedral, cream with teal tips.
  const wingSpan = 560, wingY = 6;
  for (const side of [-1, 1]) {
    const tipX = side * wingSpan / 2;
    const tipY = wingY - 34 + Math.sin(t * 3 + side) * 2;
    const g = ctx.createLinearGradient(0, wingY, tipX, tipY);
    g.addColorStop(0, '#f3e7cb'); g.addColorStop(0.78, '#ecd9ae'); g.addColorStop(1, '#1f7a8c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(side * 26, wingY - 16);
    ctx.lineTo(tipX, tipY - 9);
    ctx.quadraticCurveTo(tipX + side * 14, tipY, tipX, tipY + 10);
    ctx.lineTo(side * 30, wingY + 22);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,64,40,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Roundel + aileron line.
    ctx.fillStyle = '#c8452c';
    ctx.beginPath(); ctx.ellipse(side * 205, wingY - 12, 21, 8.5, side * -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6efe0';
    ctx.beginPath(); ctx.ellipse(side * 205, wingY - 12, 12, 5, side * -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f7a8c';
    ctx.beginPath(); ctx.ellipse(side * 205, wingY - 12, 5.5, 2.6, side * -0.1, 0, Math.PI * 2); ctx.fill();
    // Struts down to the fuselage.
    ctx.strokeStyle = '#6d5638'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(side * 128, wingY - 4); ctx.lineTo(side * 30, wingY + 52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 196, wingY - 12); ctx.lineTo(side * 34, wingY + 50); ctx.stroke();
    // Navigation light: red port, green starboard, both lit.
    ctx.fillStyle = side < 0 ? '#ff5a4a' : '#4ade80';
    ctx.beginPath(); ctx.arc(tipX, tipY, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.arc(tipX, tipY, 13, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Tailplane.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#e9d6ab';
    ctx.beginPath();
    ctx.moveTo(side * 14, 96);
    ctx.lineTo(side * 118, 82);
    ctx.quadraticCurveTo(side * 130, 90, side * 116, 100);
    ctx.lineTo(side * 16, 112);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,64,40,0.3)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // Fin with the post horn mark.
  ctx.fillStyle = '#1f7a8c';
  ctx.beginPath();
  ctx.moveTo(-7, 104); ctx.quadraticCurveTo(-9, 40, 2, 30);
  ctx.quadraticCurveTo(14, 42, 12, 104); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd873';
  ctx.font = 'bold 17px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('✉', 2, 76);

  // Fuselage: tapered body running away from the camera.
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#155e6e'); body.addColorStop(0.32, '#1f7a8c');
  body.addColorStop(0.55, '#2b93a8'); body.addColorStop(1, '#124e5c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-30, 116);
  ctx.quadraticCurveTo(-52, 40, -44, -34);
  ctx.quadraticCurveTo(-38, -88, -16, -104);
  ctx.lineTo(16, -104);
  ctx.quadraticCurveTo(38, -88, 44, -34);
  ctx.quadraticCurveTo(52, 40, 30, 116);
  ctx.quadraticCurveTo(0, 128, -30, 116);
  ctx.closePath(); ctx.fill();
  // Cream cheatline + registration.
  ctx.fillStyle = '#f3e7cb';
  ctx.beginPath();
  ctx.moveTo(-47, 6); ctx.quadraticCurveTo(0, 20, 47, 6);
  ctx.lineTo(49, 26); ctx.quadraticCurveTo(0, 40, -49, 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a5a2a';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillText('K · C', 0, 24);

  // Cockpit glass with the pilot's helmet and streaming red scarf.
  const glass = ctx.createLinearGradient(0, -96, 0, -30);
  glass.addColorStop(0, '#cfeef6'); glass.addColorStop(1, '#5d93a8');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -62, 27, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0f3d49'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#7a4a2e';
  ctx.beginPath(); ctx.arc(0, -56, 14, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.arc(0, -50, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e3440';
  ctx.fillRect(-11, -56, 22, 5);
  ctx.strokeStyle = '#c8452c'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, -40);
  ctx.quadraticCurveTo(34 + Math.sin(t * 7) * 7, -18, 58 + Math.sin(t * 7 + 1) * 11, 8);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Engine cowling + blurred propeller disc ahead of the nose.
  ctx.fillStyle = '#124e5c';
  ctx.beginPath(); ctx.ellipse(0, -104, 21, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(0, -112);
  ctx.fillStyle = 'rgba(240,244,246,0.16)';
  ctx.beginPath(); ctx.ellipse(0, 0, 86, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(240,244,246,0.4)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 0, 86, 17, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.rotate(Math.sin(s.propAngle) * 0.16);
  ctx.fillStyle = 'rgba(70,48,30,0.85)';
  ctx.beginPath(); ctx.ellipse(-46, 0, 46, 6.5, -0.06, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(46, 0, 46, 6.5, -0.06, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd873';
  ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Fixed gear + spats below the belly.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#4a4238'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(side * 26, 62); ctx.lineTo(side * 58, 112); ctx.stroke();
    ctx.fillStyle = '#1f7a8c';
    ctx.beginPath(); ctx.ellipse(side * 62, 118, 13, 19, side * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22262e';
    ctx.beginPath(); ctx.ellipse(side * 62, 128, 10, 13, side * 0.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Lit instrument panel across the bottom of the frame.
function drawPanel(ctx, s, t) {
  const y0 = H - 92;
  const g = ctx.createLinearGradient(0, y0, 0, H);
  g.addColorStop(0, '#2b2118'); g.addColorStop(0.14, '#3d2f20'); g.addColorStop(1, '#241a11');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, y0 + 26);
  ctx.quadraticCurveTo(W / 2, y0 - 26, W, y0 + 26);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, y0 + 26); ctx.quadraticCurveTo(W / 2, y0 - 26, W, y0 + 26); ctx.stroke();
  // Brass rivets.
  ctx.fillStyle = '#c9a45c';
  for (let x = 36; x < W; x += 72) {
    const ry = y0 + 30 - Math.sin((x / W) * Math.PI) * 22;
    ctx.beginPath(); ctx.arc(x, ry, 3, 0, Math.PI * 2); ctx.fill();
  }

  const cy = H - 44;
  gauge(ctx, 150, cy, 34, 'ALT', `${Math.max(0, Math.round(s.alt * 3.28))}`, 'ft',
    clamp(s.alt / 900, 0, 1));
  gauge(ctx, 258, cy, 34, 'SPD', `${Math.round(s.speed)}`, 'kt',
    clamp(s.speed / 170, 0, 1), s.speed < 56);
  attitude(ctx, W / 2, cy - 2, 40, s);
  gauge(ctx, W - 258, cy, 34, 'HDG', `${String(headingDeg(s.heading)).padStart(3, '0')}°`, '',
    headingDeg(s.heading) / 360);
  gauge(ctx, W - 150, cy, 34, 'FUEL', `${Math.round(s.fuel)}`, '%',
    clamp(s.fuel / 100, 0, 1), s.fuel < 22);

  // Throttle quadrant + warning lamps between the gauges.
  ctx.fillStyle = '#171008';
  roundRect(ctx, W / 2 - 168, cy - 26, 104, 52, 8); ctx.fill();
  ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#e8d9b8'; ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', W / 2 - 116, cy - 12);
  ctx.fillStyle = '#4a3a26';
  roundRect(ctx, W / 2 - 156, cy + 2, 80, 9, 4); ctx.fill();
  ctx.fillStyle = '#e8836b';
  roundRect(ctx, W / 2 - 156, cy + 2, 80 * s.throttle, 9, 4); ctx.fill();

  const lamps = [
    ['STALL', s.speed < 56 && s.phase === 'flying', '#ff5a4a'],
    ['MAIL', s.ringIndex >= s.route.rings.length, '#4ade80'],
    ['GEAR', true, '#ffd873'],
  ];
  lamps.forEach(([label, on, col], i) => {
    const lx = W / 2 + 84 + i * 52;
    ctx.fillStyle = on ? col : '#4a4038';
    ctx.beginPath(); ctx.arc(lx, cy - 12, 8, 0, Math.PI * 2); ctx.fill();
    if (on) {
      ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(lx, cy - 12, 15, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#e8d9b8'; ctx.font = 'bold 10px Georgia, serif';
    ctx.fillText(label, lx, cy + 14);
  });
}

function gauge(ctx, cx, cy, r, label, value, unit, frac, warn = false) {
  ctx.save();
  ctx.fillStyle = '#100c07';
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2.4; ctx.stroke();
  const face = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, r);
  face.addColorStop(0, '#fdf6e0'); face.addColorStop(1, '#e9dcc0');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // Warm backlight so the instruments read as lit.
  ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = '#ffd873';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i * Math.PI * 1.5 / 10;
    ctx.strokeStyle = '#4a3a26'; ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = warn ? '#c0392b' : '#a84a2a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 9), cy + Math.sin(na) * (r - 9)); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#2b2118';
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 10px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#6d5638';
  ctx.fillText(label, cx, cy - r + 16);
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillStyle = warn ? '#c0392b' : '#2b2118';
  ctx.fillText(unit ? `${value} ${unit}` : value, cx, cy + r - 11);
  ctx.restore();
}

function attitude(ctx, cx, cy, r, s) {
  ctx.save();
  ctx.fillStyle = '#100c07';
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(s.roll * 0.9);
  const off = clamp(s.pitch * 90, -34, 34);
  ctx.fillStyle = '#5d9ec4'; ctx.fillRect(-r - 6, -r - 6 + off, (r + 6) * 2, r + 6);
  ctx.fillStyle = '#8a6a42'; ctx.fillRect(-r - 6, off, (r + 6) * 2, r + 8);
  ctx.strokeStyle = '#fdf6e0'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, off); ctx.lineTo(r, off); ctx.stroke();
  ctx.restore();
  // Fixed miniature wings.
  ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 8, cy); ctx.lineTo(cx - 8, cy + 6);
  ctx.moveTo(cx + 26, cy); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx + 8, cy + 6);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#ffd873';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
}

// Heads-up display: compass tape, mission card, target marker, minimap.
function drawHud(ctx, s, t, opts) {
  // Compass tape across the top.
  const tapeW = 460, tapeX = W / 2 - tapeW / 2;
  ctx.fillStyle = 'rgba(16,28,38,0.62)';
  roundRect(ctx, tapeX, 14, tapeW, 40, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,216,115,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  const hdg = headingDeg(s.heading);
  ctx.save();
  ctx.beginPath(); roundRect(ctx, tapeX, 14, tapeW, 40, 10); ctx.clip();
  for (let deg = 0; deg < 360; deg += 5) {
    const d = ((deg - hdg + 540) % 360) - 180;
    if (Math.abs(d) > 62) continue;
    const x = W / 2 + d * 3.6;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    ctx.fillStyle = cardinal ? '#ffd873' : 'rgba(240,246,248,0.75)';
    if (cardinal) {
      ctx.font = 'bold 17px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText(cardinal, x, 40);
    } else if (deg % 30 === 0) {
      ctx.font = '12px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText(String(deg / 10).padStart(2, '0'), x, 38);
    }
    ctx.fillRect(x - 0.8, 46, 1.6, deg % 15 === 0 ? 7 : 4);
  }
  ctx.restore();
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 12); ctx.lineTo(W / 2 + 8, 12); ctx.lineTo(W / 2, 24);
  ctx.closePath(); ctx.fill();

  // Big readout chips under the tape: ALT / SPD / HDG, always on screen.
  const chips = [
    ['ALT', `${Math.max(0, Math.round(s.alt * 3.28)).toLocaleString('en-US')} ft`],
    ['SPD', `${Math.round(s.speed)} kt`],
    ['HDG', `${String(hdg).padStart(3, '0')}°`],
    ['V/S', `${s.vspeed >= 0 ? '+' : ''}${Math.round(s.vspeed * 197)} fpm`],
  ];
  chips.forEach(([label, value], i) => {
    const x = W / 2 - 232 + i * 118;
    ctx.fillStyle = 'rgba(16,28,38,0.58)';
    roundRect(ctx, x, 62, 110, 34, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#9fd4e8'; ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x + 10, 83);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px Georgia, serif'; ctx.textAlign = 'right';
    ctx.fillText(value, x + 102, 84);
  });

  // Mission card, top-left.
  const target = targetOf(s);
  const dist = Math.round(distanceTo(s, target));
  ctx.fillStyle = 'rgba(16,28,38,0.66)';
  roundRect(ctx, 18, 16, 300, 118, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,216,115,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd873'; ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(s.route.name, 34, 42);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText(target.kind === 'ring' ? `✉  ${target.label}` : '🛬  Land at Postmark', 34, 70);
  ctx.font = '15px Georgia, serif'; ctx.fillStyle = '#cfe8ef';
  ctx.fillText(`${dist.toLocaleString('en-US')} m ahead · score ${s.score.toLocaleString('en-US')}`, 34, 94);
  const mins = Math.max(0, Math.floor(s.timeLeft / 60));
  const secs = Math.max(0, Math.floor(s.timeLeft % 60));
  ctx.fillStyle = s.timeLeft < 45 ? '#ff8a7a' : '#cfe8ef';
  ctx.fillText(`Dawn window ${mins}:${String(secs).padStart(2, '0')} · combo ×${s.combo}`, 34, 117);

  drawMinimap(ctx, s, target);
  drawTargetMarker(ctx, s, target, t);

  if (s.messageT > 0 && s.message) {
    ctx.save();
    ctx.globalAlpha = clamp(s.messageT, 0, 1);
    ctx.font = 'bold 24px Georgia, serif'; ctx.textAlign = 'center';
    const wdt = ctx.measureText(s.message).width + 44;
    ctx.fillStyle = 'rgba(16,28,38,0.72)';
    roundRect(ctx, W / 2 - wdt / 2, 112, wdt, 44, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,216,115,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fff6da';
    ctx.fillText(s.message, W / 2, 142);
    ctx.restore();
  }

  if (s.speed < 56 && s.phase === 'flying') {
    ctx.fillStyle = Math.sin(t * 10) > 0 ? '#ff5a4a' : '#ffb0a4';
    ctx.font = 'bold 30px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('STALL — nose down, add throttle', W / 2, 196);
  }

  // Controls reminder, bottom corners above the panel.
  ctx.font = '14px Georgia, serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'left';
  ctx.fillText('←→↑↓ / WASD / mouse — steer', 20, H - 108);
  ctx.textAlign = 'right';
  ctx.fillText('Shift/Ctrl throttle · Space brake · P pause · M mute', W - 20, H - 108);
}

function drawTargetMarker(ctx, s, target, t) {
  const cam = makeCamera(s);
  const p = project(cam, target.x, target.z, target.alt);
  const dist = Math.round(distanceTo(s, target));
  let mx, my, off = false;
  if (p && p.x > 60 && p.x < W - 60 && p.y > 120 && p.y < H - 150) {
    mx = p.x; my = p.y - clamp(RING_RADIUS * p.scale, 8, 340) - 34;
  } else {
    // Edge arrow pointing the way to turn.
    const rel = wrapAngle(Math.atan2(target.x - s.x, target.z - s.z) - s.heading);
    mx = clamp(W / 2 + Math.sin(rel) * 470, 70, W - 70);
    my = target.alt > s.alt + 40 ? 150 : H - 190;
    off = true;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(rel > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = '#ffd873';
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 4); ctx.lineTo(-13, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    my += 44;
  }
  const label = target.kind === 'ring' ? `${target.label} · ${dist} m` : `POSTMARK STRIP · ${dist} m`;
  ctx.font = 'bold 16px Georgia, serif'; ctx.textAlign = 'center';
  const wdt = ctx.measureText(label).width + 28;
  ctx.fillStyle = 'rgba(16,28,38,0.7)';
  roundRect(ctx, mx - wdt / 2, my - 20, wdt, 30, 9); ctx.fill();
  ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff6da';
  ctx.fillText(label, mx, my + 1);
  if (!off && p) {
    ctx.strokeStyle = 'rgba(255,216,115,0.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(mx, my + 10); ctx.lineTo(p.x, p.y - 6); ctx.stroke();
  }
}

function drawMinimap(ctx, s, target) {
  const mx = W - 176, my = 16, size = 158;
  ctx.fillStyle = 'rgba(13,44,64,0.78)';
  roundRect(ctx, mx, my, size, size, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,216,115,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save();
  ctx.beginPath(); roundRect(ctx, mx, my, size, size, 12); ctx.clip();
  const scale = size / 7600;
  const toMap = (x, z) => [mx + size / 2 + x * scale, my + size / 2 - z * scale];
  for (const isle of ISLANDS) {
    const [ix, iy] = toMap(isle.x, isle.z);
    ctx.fillStyle = 'rgba(127,174,86,0.9)';
    ctx.beginPath();
    ctx.ellipse(ix, iy, isle.rx * scale * 0.92, isle.rz * scale * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Runway tick.
  const [rx, ry] = toMap(WORLD.runway.x, WORLD.runway.z);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(rx, ry - 9); ctx.lineTo(rx, ry + 9); ctx.stroke();
  // Rings: done dim, next gold, later pale.
  s.route.rings.forEach((r, i) => {
    const [px, py] = toMap(r.x, r.z);
    ctx.strokeStyle = i < s.ringIndex ? 'rgba(160,200,180,0.5)' :
      i === s.ringIndex ? '#ffd873' : 'rgba(240,246,248,0.75)';
    ctx.lineWidth = i === s.ringIndex ? 2.6 : 1.6;
    ctx.beginPath(); ctx.arc(px, py, i === s.ringIndex ? 6 : 4.5, 0, Math.PI * 2); ctx.stroke();
  });
  // Flown trail.
  ctx.strokeStyle = 'rgba(255,138,92,0.8)'; ctx.lineWidth = 1.8;
  ctx.beginPath();
  s.trail.forEach((pt, i) => {
    const [px, py] = toMap(pt.x, pt.z);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.stroke();
  // Plane arrow.
  const [px, py] = toMap(s.x, s.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#c8452c'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = '#ffd873'; ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('N', mx + size / 2, my + 15);
}
