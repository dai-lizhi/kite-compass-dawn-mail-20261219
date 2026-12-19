// Kite & Compass — the Lantern Archipelago: islands, airstrip, mail rings.
// World units are metres. x grows east, z grows north, altitude is separate.
export const WORLD = {
  seaLevel: 0,
  runway: { x: 0, z: -2600, heading: 0, length: 760, width: 54, elevation: 18 },
  bounds: 5200,
};

// Elliptical island domes; heightAt() blends them into one height field.
export const ISLANDS = [
  { x: 0, z: -2600, rx: 980, rz: 760, h: 74, name: 'Postmark Isle' },
  { x: -1250, z: -1250, rx: 760, rz: 620, h: 210, name: 'Fernwick' },
  { x: 1050, z: -850, rx: 820, rz: 640, h: 168, name: 'Gullmarket' },
  { x: -450, z: 250, rx: 1050, rz: 820, h: 292, name: 'Compass Peak' },
  { x: 1350, z: 750, rx: 900, rz: 700, h: 226, name: 'Amberholm' },
  { x: -1550, z: 1450, rx: 860, rz: 680, h: 188, name: 'Mistral Cay' },
  { x: 250, z: 2050, rx: 1150, rz: 820, h: 338, name: 'Lantern Crown' },
  { x: 1900, z: 2350, rx: 760, rz: 620, h: 154, name: 'Parcel Sands' },
  { x: -2300, z: -300, rx: 620, rz: 520, h: 128, name: 'Inkwell Rock' },
  { x: 2350, z: -2100, rx: 680, rz: 560, h: 142, name: 'Stamp Shoal' },
];

function hash(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function heightAt(x, z) {
  let h = -26;
  for (const isle of ISLANDS) {
    const dx = (x - isle.x) / isle.rx;
    const dz = (z - isle.z) / isle.rz;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1.7) {
      const dome = Math.max(0, 1 - d2);
      const ridge = 0.72 + 0.5 * smoothNoise(x / 420 + isle.x * 0.001, z / 420);
      h = Math.max(h, -18 + isle.h * Math.pow(dome, 1.35) * ridge);
    }
  }
  if (h > 4) h += (smoothNoise(x / 150, z / 150) - 0.5) * Math.min(34, h * 0.22);
  // Flatten a generous apron around the Postmark airstrip.
  const r = WORLD.runway;
  const along = Math.abs(z - r.z);
  const across = Math.abs(x - r.x);
  const apron = Math.max(0, 1 - Math.max(across / 340, along / 760));
  const flat = Math.min(1, apron * 2.4);
  if (flat > 0) h = h * (1 - flat) + r.elevation * flat;
  return h;
}

export function terrainKind(x, z, h) {
  if (h < 1.5) return 'sea';
  if (h < 9) return 'sand';
  if (h > 255) return 'snow';
  if (h > 185) return 'rock';
  const patch = smoothNoise(x / 260 + 40, z / 260 - 17);
  if (h < 58 && patch > 0.62) return 'field';
  if (patch < 0.34) return 'meadow';
  return 'forest';
}

// Three dawn mail routes. Rings are flown in order, then land at Postmark.
export const ROUTES = [
  {
    name: 'Route 1 · First Light Post',
    blurb: 'Five brass rings over Gullmarket, then home to Postmark strip.',
    time: 240, fuel: 100, wind: 2,
    start: { x: 0, z: -3450, alt: 330, heading: 0, speed: 92 },
    rings: [
      { x: 120, z: -2350, alt: 300 }, { x: 620, z: -1750, alt: 340 },
      { x: 1050, z: -1050, alt: 390 }, { x: 520, z: -350, alt: 360 },
      { x: -80, z: -1150, alt: 320 },
    ],
  },
  {
    name: 'Route 2 · Compass Peak Letters',
    blurb: 'Seven rings threading Fernwick and the high shoulder of Compass Peak.',
    time: 300, fuel: 100, wind: 5,
    start: { x: 0, z: -3450, alt: 340, heading: 0, speed: 96 },
    rings: [
      { x: -420, z: -2200, alt: 350 }, { x: -1250, z: -1450, alt: 430 },
      { x: -900, z: -450, alt: 520 }, { x: -250, z: 250, alt: 610 },
      { x: 650, z: 150, alt: 520 }, { x: 1150, z: -650, alt: 420 },
      { x: 250, z: -1500, alt: 350 },
    ],
  },
  {
    name: 'Route 3 · Lantern Crown Express',
    blurb: 'Nine rings to the Crown lighthouse in a freshening crosswind. Fast hands.',
    time: 360, fuel: 100, wind: 8,
    start: { x: 0, z: -3450, alt: 350, heading: 0, speed: 100 },
    rings: [
      { x: 500, z: -2100, alt: 380 }, { x: 1350, z: -1200, alt: 450 },
      { x: 1350, z: 450, alt: 540 }, { x: 700, z: 1350, alt: 640 },
      { x: 250, z: 2050, alt: 720 }, { x: -650, z: 1600, alt: 620 },
      { x: -1550, z: 1150, alt: 500 }, { x: -1050, z: -250, alt: 470 },
      { x: -150, z: -1450, alt: 360 },
    ],
  },
];

// Deterministic scenery anchors (trees, cottages, lamps) scattered on land.
function scatter(count, seed, minH, maxH) {
  const out = [];
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const isle = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.82;
    const x = isle.x + Math.cos(a) * isle.rx * rr;
    const z = isle.z + Math.sin(a) * isle.rz * rr;
    const h = heightAt(x, z);
    if (h >= minH && h <= maxH) out.push({ x, z, h, s: 0.7 + rnd() * 0.9, r: rnd() });
  }
  return out;
}

export const TREES = scatter(420, 1234567, 14, 230);
export const HOUSES = scatter(90, 7654321, 12, 95);
export const LAMPS = scatter(70, 2468135, 10, 120);

export const LANDMARKS = [
  { x: 250, z: 2050, kind: 'lighthouse', name: 'Lantern Crown Light' },
  { x: 1050, z: -850, kind: 'windmill', name: 'Gullmarket Mill' },
  { x: -1250, z: -1250, kind: 'windmill', name: 'Fernwick Mill' },
  { x: -450, z: 250, kind: 'beacon', name: 'Compass Beacon' },
  { x: 1350, z: 750, kind: 'tower', name: 'Amberholm Post Tower' },
  { x: 190, z: -2600, kind: 'hangar', name: 'Postmark Hangar' },
];

export function bearingTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDeg(h) {
  return ((Math.round(h * 180 / Math.PI) % 360) + 360) % 360;
}
