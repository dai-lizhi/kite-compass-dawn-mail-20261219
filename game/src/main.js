// Kite & Compass — Dawn Mail Run: input, screens and the main loop.
import { newFlight, stepFlight, resumeTakeoff, clamp } from './game.js';
import { drawScene, roundRect, W, H } from './render.js';
import { FlightAudio } from './audio.js';
import { ROUTES } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new FlightAudio();

let state = newFlight(0);
let selectedRoute = 0;
let keys = new Set();
let mouse = { x: W / 2, y: H / 2, active: false, down: false };
let lastTime = performance.now();
let elapsed = 0;
let shotMode = 0;

const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  shotMode = Number(params.get('shot')) || 1;
  stageShot(shotMode);
}

function stageShot(n) {
  // Real gameplay states, staged so screenshots show the game's own code.
  if (n === 1) {
    // Cover: closing on the first brass ring over Gullmarket at dawn.
    state = newFlight(0);
    state.phase = 'flying';
    Object.assign(state, { x: 430, z: -1980, alt: 322, heading: 0.42, pitch: 0.05, roll: -0.16, speed: 104, throttle: 0.74, vspeed: 3.2, ringIndex: 1, score: 640, combo: 1, timeLeft: 196, fuel: 88 });
    state.message = 'Ring 1 clean! +370  ·  combo ×1';
    state.messageT = 3;
    seedTrail(state);
  } else if (n === 2) {
    // Title over Postmark Isle, runway ahead below.
    state = newFlight(0);
    state.phase = 'title';
    Object.assign(state, { x: -60, z: -3560, alt: 356, heading: 0.06, pitch: 0.02, roll: 0.1, speed: 96, throttle: 0.66, vspeed: 1.4, fuel: 100 });
    seedTrail(state);
  } else if (n === 3) {
    // Final approach: strip ahead, edge lights lit, all letters through.
    state = newFlight(0);
    state.phase = 'flying';
    Object.assign(state, { x: 185, z: -3520, alt: 128, heading: -0.07, pitch: -0.07, roll: -0.12, speed: 76, throttle: 0.34, vspeed: -4.6, ringIndex: 5, score: 2840, combo: 5, bestCombo: 5, timeLeft: 88, fuel: 61 });
    state.message = 'All letters through! Now land at Postmark strip.';
    state.messageT = 3;
    seedTrail(state);
  } else {
    // Delivered: parked on the strip at dusk, route complete.
    state = newFlight(1);
    state.phase = 'landed';
    Object.assign(state, { x: 8, z: -3180, alt: 96, heading: 0.03, pitch: 0.03, roll: -0.08, speed: 88, throttle: 0.5, vspeed: 0.8, ringIndex: 7, score: 5120, combo: 7, bestCombo: 7, timeLeft: 132, fuel: 54, landedQuality: 'A feather landing' });
    seedTrail(state);
  }
}

function seedTrail(s) {
  s.trail = [];
  for (let i = 40; i >= 0; i--) {
    s.trail.push({
      x: s.x - Math.sin(s.heading) * i * 42,
      z: s.z - Math.cos(s.heading) * i * 42,
      alt: s.alt,
    });
  }
}

function startRoute(index) {
  selectedRoute = index;
  state = newFlight(index);
  state.phase = 'flying';
  state.message = `${state.route.name} — follow the gold ring!`;
  state.messageT = 3.4;
  audio.ensure();
  audio.click();
  announce(state.message);
}

function announce(text) { statusEl.textContent = text; }

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  audio.ensure();
  if (state.phase === 'title') {
    if (k === '1' || k === '2' || k === '3') selectedRoute = Number(k) - 1;
    if (k === 'enter' || k === ' ') startRoute(selectedRoute);
  } else if (state.phase === 'flying') {
    if (k === 'p' || k === 'escape') { state.phase = 'paused'; audio.click(); }
  } else if (state.phase === 'paused') {
    if (k === 'p' || k === 'escape' || k === 'enter') {
      if (state.ringIndex < state.route.rings.length && state.alt < 90 && state.throttle === 0) resumeTakeoff(state);
      else state.phase = 'flying';
    }
    if (k === 'r') startRoute(selectedRoute);
    if (k === 'q') { state = newFlight(selectedRoute); }
  } else if (['landed', 'crashed', 'timeout'].includes(state.phase)) {
    if (k === 'enter' || k === 'r') {
      const next = state.phase === 'landed' ? Math.min(2, selectedRoute + 1) : selectedRoute;
      startRoute(next);
    }
    if (k === 'q') state = newFlight(selectedRoute);
  }
  if (k === 'm') { audio.muted = !audio.muted; announce(audio.muted ? 'Sound off' : 'Sound on'); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H,
  };
}
canvas.addEventListener('mousemove', (e) => {
  const p = canvasPoint(e);
  mouse.x = p.x; mouse.y = p.y; mouse.active = true;
});
canvas.addEventListener('mousedown', (e) => {
  audio.ensure();
  mouse.down = true;
  const p = canvasPoint(e);
  handleClick(p.x, p.y);
});
window.addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('mouseleave', () => { mouse.active = false; });

function handleClick(x, y) {
  if (state.phase === 'title') {
    for (let i = 0; i < 3; i++) {
      const bx = W / 2 - 330 + i * 224, by = H - 252;
      if (x > bx && x < bx + 208 && y > by && y < by + 104) {
        if (selectedRoute === i) startRoute(i);
        else { selectedRoute = i; audio.click(); }
        return;
      }
    }
    if (x > W / 2 - 150 && x < W / 2 + 150 && y > H - 132 && y < H - 76) startRoute(selectedRoute);
  } else if (['landed', 'crashed', 'timeout'].includes(state.phase)) {
    if (x > W / 2 - 170 && x < W / 2 + 170 && y > H - 238 && y < H - 182) {
      const next = state.phase === 'landed' ? Math.min(2, selectedRoute + 1) : selectedRoute;
      startRoute(next);
    }
  } else if (state.phase === 'paused') {
    if (x > W / 2 - 150 && x < W / 2 + 150 && y > H / 2 + 30 && y < H / 2 + 86) {
      if (state.ringIndex < state.route.rings.length && state.alt < 90 && state.throttle === 0) resumeTakeoff(state);
      else state.phase = 'flying';
    }
  }
}

function readInput() {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has('arrowup') || keys.has('w')) pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('shift')) throttleDelta += 1;
  if (keys.has('control')) throttleDelta -= 1;
  if (keys.has('e')) throttleDelta += 1;
  if (keys.has('q') && state.phase === 'flying') throttleDelta -= 1;
  // Mouse steering: offset from centre banks and pitches the plane.
  if (mouse.active && pitch === 0 && roll === 0) {
    roll = clamp((mouse.x - W / 2) / 340, -1, 1);
    pitch = clamp((H * 0.44 - mouse.y) / 260, -1, 1);
    if (Math.abs(roll) < 0.08) roll = 0;
    if (Math.abs(pitch) < 0.08) pitch = 0;
  }
  if (mouse.down && state.phase === 'flying') throttleDelta += 0.7;
  return { pitch, roll, throttleDelta, brake: keys.has(' ') };
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;
  if (!shotMode) {
    if (state.phase === 'title') {
      // Gentle autopilot circle behind the title card.
      state.heading += dt * 0.045;
      state.roll = 0.22;
      state.x += Math.sin(state.heading) * 52 * dt;
      state.z += Math.cos(state.heading) * 52 * dt;
      state.propAngle += dt * 30;
    } else {
      stepFlight(state, readInput(), dt, audio);
    }
    audio.update(state.throttle, state.speed, state.phase === 'flying');
  }
  drawScene(ctx, state, elapsed, { dusk: shotMode === 4 ? 1 : 0 });
  drawScreens(ctx, elapsed);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(14,26,36,0.78)';
  roundRect(ctx, x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,216,115,0.85)'; ctx.lineWidth = 2; ctx.stroke();
}

function drawScreens(ctx, t) {
  if (state.phase === 'title') drawTitle(ctx, t);
  else if (state.phase === 'paused') drawPaused(ctx);
  else if (['landed', 'crashed', 'timeout'].includes(state.phase)) drawEnd(ctx);
}

function drawTitle(ctx, t) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,22,32,0.34)';
  ctx.fillRect(0, 0, W, 238);
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillStyle = '#fff6da';
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  ctx.fillText('Kite & Compass', W / 2, 92);
  ctx.font = 'italic 30px Georgia, serif';
  ctx.fillStyle = '#ffd873';
  ctx.fillText('— Dawn Mail Run —', W / 2, 134);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.font = '19px Georgia, serif';
  ctx.fillStyle = '#eef6f8';
  ctx.fillText('Fly the morning post through brass rings over the Lantern Archipelago,', W / 2, 172);
  ctx.fillText('then bring her home to the lit strip at Postmark Isle before the dawn window closes.', W / 2, 198);

  ROUTES.forEach((route, i) => {
    const bx = W / 2 - 330 + i * 224, by = H - 252;
    const chosen = i === selectedRoute;
    ctx.fillStyle = chosen ? 'rgba(31,90,104,0.92)' : 'rgba(14,26,36,0.8)';
    roundRect(ctx, bx, by, 208, 104, 14); ctx.fill();
    ctx.strokeStyle = chosen ? '#ffd873' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = chosen ? 3 : 1.5; ctx.stroke();
    ctx.fillStyle = '#ffd873'; ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(route.name.split('·')[1].trim(), bx + 104, by + 30);
    ctx.fillStyle = '#ffffff'; ctx.font = '15px Georgia, serif';
    ctx.fillText(`${route.rings.length} rings · ${Math.floor(route.time / 60)} min`, bx + 104, by + 56);
    ctx.fillStyle = '#cfe8ef'; ctx.font = '13px Georgia, serif';
    ctx.fillText(i === 0 ? 'gentle dawn air' : i === 1 ? 'high island letters' : 'crosswind express', bx + 104, by + 80);
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = '12px Georgia, serif';
    ctx.fillText(`press ${i + 1}`, bx + 104, by + 97);
  });

  const pulse = 1 + Math.sin(t * 3) * 0.02;
  ctx.save();
  ctx.translate(W / 2, H - 104); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#c8452c';
  roundRect(ctx, -150, -28, 300, 56, 14); ctx.fill();
  ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#fff6da'; ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText('✈  Take off  (Enter)', 0, 8);
  ctx.restore();

  ctx.font = '15px Georgia, serif'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('Steer: arrows / WASD / mouse · Throttle: Shift & Ctrl (or E/Q) · Brake: Space · Pause: P · Mute: M', W / 2, H - 268);
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,20,30,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 260, H / 2 - 130, 520, 260);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6da'; ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText('Holding pattern', W / 2, H / 2 - 62);
  ctx.font = '18px Georgia, serif'; ctx.fillStyle = '#cfe8ef';
  const early = state.ringIndex < state.route.rings.length && state.throttle === 0 && state.alt < 90;
  ctx.fillText(early ? 'Down safe with letters still aboard.' : 'The dawn waits for no pilot — well, briefly.', W / 2, H / 2 - 22);
  ctx.fillStyle = '#c8452c';
  roundRect(ctx, W / 2 - 150, H / 2 + 30, 300, 56, 14); ctx.fill();
  ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff6da'; ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText(early ? 'Take off again' : 'Resume flight  (P)', W / 2, H / 2 + 66);
  ctx.font = '15px Georgia, serif'; ctx.fillStyle = '#cfe8ef';
  ctx.fillText('R — restart route · Q — back to title', W / 2, H / 2 + 112);
  ctx.restore();
}

function drawEnd(ctx) {
  const won = state.phase === 'landed';
  ctx.save();
  ctx.fillStyle = won ? 'rgba(10,26,20,0.34)' : 'rgba(30,14,12,0.42)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, 128, 660, 330);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#ffe9a8' : '#ffb0a4';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(won ? '✉  Post delivered!' :
    state.phase === 'timeout' ? 'The dawn window closed' : 'A rough arrival', W / 2, 196);
  ctx.font = '20px Georgia, serif'; ctx.fillStyle = '#eef6f8';
  ctx.fillText(won ? state.landedQuality + ' at Postmark strip.' : state.message, W / 2, 234);
  const rows = [
    ['Rings flown', `${state.ringIndex} / ${state.route.rings.length}`],
    ['Best combo', `×${state.bestCombo}`],
    ['Time remaining', `${Math.max(0, Math.floor(state.timeLeft / 60))}:${String(Math.max(0, Math.floor(state.timeLeft % 60))).padStart(2, '0')}`],
    ['Fuel remaining', `${Math.round(state.fuel)}%`],
    ['Final score', state.score.toLocaleString('en-US')],
  ];
  rows.forEach(([label, value], i) => {
    const y = 282 + i * 34;
    ctx.textAlign = 'left'; ctx.fillStyle = '#cfe8ef'; ctx.font = '18px Georgia, serif';
    ctx.fillText(label, W / 2 - 220, y);
    ctx.textAlign = 'right'; ctx.fillStyle = i === rows.length - 1 ? '#ffd873' : '#ffffff';
    ctx.font = i === rows.length - 1 ? 'bold 26px Georgia, serif' : 'bold 19px Georgia, serif';
    ctx.fillText(value, W / 2 + 220, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c8452c';
  roundRect(ctx, W / 2 - 170, H - 238, 340, 56, 14); ctx.fill();
  ctx.strokeStyle = '#ffd873'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#fff6da'; ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText(won && selectedRoute < 2 ? 'Fly the next route  (Enter)' : 'Fly again  (Enter)', W / 2, H - 202);
  ctx.font = '15px Georgia, serif'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText('Q — back to title', W / 2, H - 160);
  ctx.restore();
}

// Exposed for the headless play-test.
window.__KC = {
  getState: () => state,
  start: startRoute,
  stageShot,
};
