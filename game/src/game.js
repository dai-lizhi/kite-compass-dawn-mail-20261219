// Flight model + mail-route rules for Kite & Compass.
import { ROUTES, WORLD, heightAt, bearingTo, wrapAngle } from './world.js';

export const RING_RADIUS = 46;

export function newFlight(routeIndex = 0) {
  const route = ROUTES[routeIndex];
  return {
    phase: 'title', // title | flying | paused | landed | crashed | timeout
    routeIndex,
    route,
    x: route.start.x, z: route.start.z, alt: route.start.alt,
    heading: route.start.heading,
    pitch: 0, roll: 0,
    speed: route.start.speed, // knots
    throttle: 0.62,
    vspeed: 0, // m/s
    ringIndex: 0,
    score: 0, combo: 0, bestCombo: 0,
    timeLeft: route.time, elapsed: 0,
    fuel: route.fuel,
    message: '', messageT: 0,
    stallWarned: 0,
    landedQuality: '',
    shake: 0,
    propAngle: 0,
    gustPhase: Math.random() * 10,
    trail: [],
  };
}

export function targetOf(s) {
  if (s.ringIndex < s.route.rings.length) {
    const r = s.route.rings[s.ringIndex];
    return { x: r.x, z: r.z, alt: r.alt, kind: 'ring', label: `Ring ${s.ringIndex + 1}/${s.route.rings.length}` };
  }
  return {
    x: WORLD.runway.x, z: WORLD.runway.z - 120, alt: WORLD.runway.elevation + 24,
    kind: 'runway', label: 'Land at Postmark strip',
  };
}

export function distanceTo(s, t) {
  return Math.hypot(t.x - s.x, t.z - s.z, (t.alt - s.alt) * 0.7);
}

function say(s, text) { s.message = text; s.messageT = 3.2; }

// input: { pitch:-1..1 (climb positive), roll:-1..1, throttleDelta, brake }
export function stepFlight(s, input, dt, audio) {
  if (s.phase !== 'flying') return;
  s.elapsed += dt;
  s.timeLeft -= dt;
  s.messageT = Math.max(0, s.messageT - dt);
  s.propAngle += dt * (14 + s.throttle * 46);
  s.gustPhase += dt;

  // Throttle and airspeed: the little radial engine pulls toward a target.
  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const targetSpeed = 34 + s.throttle * 118 - Math.sin(s.pitch) * 46;
  s.speed += (targetSpeed - s.speed) * Math.min(1, dt * 0.55);
  if (input.brake) s.speed = Math.max(38, s.speed - dt * 26);
  s.fuel = Math.max(0, s.fuel - dt * (0.16 + s.throttle * 0.5));
  if (s.fuel <= 0) s.throttle = Math.max(0, s.throttle - dt * 0.4);

  // Attitude: inputs ease toward bank/pitch, wings level themselves gently.
  const authority = clamp(s.speed / 85, 0.35, 1.15);
  s.roll += (input.roll * 0.92 - s.roll) * Math.min(1, dt * 3.4);
  s.pitch += (input.pitch * 0.34 * authority - s.pitch) * Math.min(1, dt * 2.6);
  s.heading = wrapAngle(s.heading + Math.tan(s.roll) * authority * dt * 0.42);

  // Vertical speed from pitch and lift; slow flight stalls and mushes down.
  const stallSpeed = 52;
  let climb = Math.sin(s.pitch) * s.speed * 0.44;
  // Ground effect cushions the last metres over the strip.
  const clearance = s.alt - heightAt(s.x, s.z);
  if (clearance < 46 && climb < 0) climb *= 0.45 + 0.55 * (clearance / 46);
  if (s.speed < stallSpeed) {
    climb -= (stallSpeed - s.speed) * 0.55;
    s.shake = Math.min(1, s.shake + dt * 3);
    if (s.elapsed - s.stallWarned > 1.1) { s.stallWarned = s.elapsed; audio?.stall(); }
  } else {
    s.shake = Math.max(0, s.shake - dt * 2.5);
  }
  // Freshening crosswind on later routes, plus a gentle gust wobble.
  const gust = Math.sin(s.gustPhase * 0.9) * s.route.wind * 0.35;
  const windX = s.route.wind + gust;
  s.vspeed += (climb - s.vspeed) * Math.min(1, dt * 2.2);
  s.alt += s.vspeed * dt;

  const ms = s.speed * 0.514; // knots -> m/s, scaled up a touch for play
  const ground = ms * 1.55;
  s.x += (Math.sin(s.heading) * ground + windX * 0.4) * dt;
  s.z += Math.cos(s.heading) * ground * dt;
  s.x = clamp(s.x, -WORLD.bounds, WORLD.bounds);
  s.z = clamp(s.z, -WORLD.bounds, WORLD.bounds);

  s.trail.push({ x: s.x, z: s.z, alt: s.alt });
  if (s.trail.length > 90) s.trail.shift();

  checkRing(s, audio);
  checkGround(s, audio);

  if (s.phase === 'flying' && s.timeLeft <= 0) {
    s.phase = 'timeout';
    say(s, 'The dawn post window closed.');
    audio?.miss();
  }
  if (s.phase === 'flying' && s.fuel <= 0 && s.alt < heightAt(s.x, s.z) + 60) {
    say(s, 'Fuel dry — glide her in!');
  }
}

function checkRing(s, audio) {
  const t = targetOf(s);
  if (t.kind !== 'ring') return;
  const d = Math.hypot(t.x - s.x, t.z - s.z, t.alt - s.alt);
  if (d < RING_RADIUS) {
    s.ringIndex += 1;
    s.combo += 1;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    const gained = 250 + s.combo * 60 + Math.round(Math.max(0, RING_RADIUS - d) * 4);
    s.score += gained;
    audio?.ring(s.combo);
    if (s.ringIndex >= s.route.rings.length) {
      say(s, `All letters through! +${gained} — now land at Postmark strip.`);
    } else {
      say(s, `Ring ${s.ringIndex} clean! +${gained}  ·  combo ×${s.combo}`);
    }
  } else if (d > 900 && s.combo > 0 && Math.random() < 0.002) {
    // Drifting far off-route quietly cools the combo.
    s.combo = 0;
  }
}

function checkGround(s, audio) {
  const groundH = heightAt(s.x, s.z);
  const r = WORLD.runway;
  const onStrip = Math.abs(s.x - r.x) < r.width * 0.9 && Math.abs(s.z - r.z) < r.length / 2;
  const headingErr = Math.abs(wrapAngle(s.heading - r.heading));
  const headingErrBack = Math.abs(wrapAngle(s.heading - r.heading - Math.PI));
  const aligned = Math.min(headingErr, headingErrBack) < 0.34;

  if (s.alt <= groundH + 3) {
    if (onStrip && aligned && s.vspeed > -11 && s.speed < 126 && Math.abs(s.roll) < 0.5) {
      s.alt = groundH + 3;
      const done = s.ringIndex >= s.route.rings.length;
      s.landedQuality = s.vspeed > -3.5 && s.speed < 92 ? 'A feather landing' :
        s.vspeed > -6 ? 'A firm but tidy arrival' : 'A bouncy arrival — the letters survived';
      if (done) {
        const timeBonus = Math.round(Math.max(0, s.timeLeft) * 4);
        const fuelBonus = Math.round(s.fuel * 3);
        s.score += 600 + timeBonus + fuelBonus;
        say(s, `${s.landedQuality}. Time +${timeBonus}, fuel +${fuelBonus}.`);
      } else {
        say(s, 'Down safe, but letters remain — take off and finish the route.');
      }
      s.phase = done ? 'landed' : 'paused';
      s.throttle = 0;
      audio?.thump();
      if (done) audio?.fanfare();
    } else {
      s.phase = 'crashed';
      s.shake = 1;
      say(s, groundH < 2 ? 'Ditched in the harbour shallows.' :
        onStrip && !aligned ? 'Off the strip heading — the fence objected.' :
        'The hillside arrived early. The mail is damp but readable.');
      audio?.crash();
    }
  }
}

export function resumeTakeoff(s) {
  // After an early touchdown with letters left, roll and climb away again.
  s.phase = 'flying';
  s.alt = Math.max(s.alt, heightAt(s.x, s.z) + 26);
  s.speed = Math.max(s.speed, 74);
  s.throttle = 0.85;
  s.pitch = 0.16;
  s.vspeed = 6;
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export { bearingTo, wrapAngle };
