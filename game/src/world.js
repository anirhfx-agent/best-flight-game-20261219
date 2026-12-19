// AERION world: a deterministic valley — lake, river plain, pine hills, a small
// city, snow peaks and one runway — described by pure functions of (x, z), so
// the terrain the pilot sees is exactly the terrain the physics collides with.
// Units are metres. x east, z south, y up. The runway lies along +x at z = 0.

const WORLD = {
  size: 5200,            // playable square, metres across
  waterLevel: 6,
  runway: { x0: -420, x1: 420, halfWidth: 30, heading: Math.PI / 2 },
  city: { x: 1250, z: -1050, radius: 520 },
  lake: { x: -1350, z: 900, radius: 760 },
};

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
// Small deterministic hash noise, stable across runs and machines.
function hash(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

// Terrain height in metres. Rolling plain around the runway, hills rising to a
// snow ridge in the north-west, a lake basin in the south-west, a flattened
// city plateau in the north-east, and a river carving south from the lake.
function terrainHeight(x, z) {
  let h = 26
    + 46 * valueNoise(x, z, 1500)
    + 22 * valueNoise(x + 900, z - 400, 620)
    + 7 * valueNoise(x - 300, z + 700, 210);

  // North-west mountain ridge.
  const ridge = smooth(400, 2400, -x * 0.72 - z * 0.95 + 500 * valueNoise(x, z, 900));
  h += 430 * ridge * ridge;

  // Eastern shoulder hills.
  h += 150 * smooth(1500, 2600, x + 300 * valueNoise(x, z, 800)) ** 2;

  // Lake basin.
  const dl = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
  h = h * smooth(WORLD.lake.radius * 0.45, WORLD.lake.radius * 1.25, dl)
    + (-14) * (1 - smooth(WORLD.lake.radius * 0.45, WORLD.lake.radius * 1.25, dl));

  // River: a meandering channel running south-east out of the lake.
  const riverX = WORLD.lake.x + 700 + 420 * Math.sin(z / 640) + z * 0.34;
  const dr = Math.abs(x - riverX);
  if (z > WORLD.lake.z - 500) {
    const carve = 1 - smooth(26, 120, dr);
    h = h * (1 - carve) + 1.5 * carve;
  }

  // City plateau.
  const dc = Math.hypot(x - WORLD.city.x, z - WORLD.city.z);
  const cityFlat = 1 - smooth(WORLD.city.radius * 0.62, WORLD.city.radius * 1.18, dc);
  h = h * (1 - cityFlat) + 34 * cityFlat;

  // Airfield plain + runway strip, dead flat.
  const dField = Math.hypot(x * 0.62, z * 1.5);
  const fieldFlat = 1 - smooth(520, 1150, dField);
  h = h * (1 - fieldFlat) + 18 * fieldFlat;
  const r = WORLD.runway;
  if (x > r.x0 - 90 && x < r.x1 + 90 && Math.abs(z) < 120) {
    const strip = (1 - smooth(r.halfWidth + 14, 120, Math.abs(z)))
      * (1 - smooth(0, 90, Math.max(r.x0 - x, x - r.x1, 0)));
    h = h * (1 - strip) + 18 * strip;
  }
  return h;
}

function onRunway(x, z, margin = 0) {
  const r = WORLD.runway;
  return x >= r.x0 - margin && x <= r.x1 + margin && Math.abs(z) <= r.halfWidth + margin;
}

// Surface colour by height, slope and moisture noise; returns [r, g, b].
function terrainColor(x, z, h, slope) {
  const n = valueNoise(x + 40, z - 40, 130);
  let c;
  if (h < WORLD.waterLevel + 1.5) c = [196, 178, 128];               // shore sand
  else if (h < 70) c = n > 0.8 ? [198, 188, 112] : n > 0.55 ? [86, 148, 74] : n < 0.2 ? [62, 122, 66] : [104, 164, 82]; // meadow + wheat fields
  else if (h < 170) c = n > 0.5 ? [58, 116, 66] : [74, 134, 76];     // pine hills
  else if (h < 300) c = [112, 116, 96];                              // high scrub
  else if (h < 430) c = [128, 124, 118];                             // rock
  else c = [238, 244, 250];                                          // snow
  if (slope > 0.85 && h > 90) c = [122, 116, 108];                   // cliff faces
  const dc = Math.hypot(x - WORLD.city.x, z - WORLD.city.z);
  if (dc < WORLD.city.radius * 0.95 && h > WORLD.waterLevel + 2) {
    c = n > 0.45 ? [150, 148, 142] : [132, 134, 130];                // city ground
  }
  const shade = 0.92 + 0.16 * n;
  return [c[0] * shade, c[1] * shade, c[2] * shade];
}

// The ring course: eight gates leading out over the lake, along the river,
// through the city, up toward the snow ridge and home to the runway.
// Each ring faces the incoming leg so a clean line threads it squarely.
const RINGS = [
  { x: -780, y: 150, z: 420, r: 34 },
  { x: -1420, y: 120, z: 980, r: 34 },
  { x: -820, y: 130, z: 1620, r: 32 },
  { x: 180, y: 170, z: 1760, r: 32 },
  { x: 1080, y: 210, z: 1080, r: 30 },
  { x: 1330, y: 190, z: -260, r: 30 },
  { x: 420, y: 300, z: -1180, r: 30 },
  { x: -620, y: 240, z: -760, r: 32 },
].map((ring, i, all) => {
  const prev = i === 0 ? { x: 0, z: 0 } : all[i - 1];
  const dx = ring.x - prev.x, dz = ring.z - prev.z;
  const len = Math.hypot(dx, dz) || 1;
  return { ...ring, nx: dx / len, nz: dz / len };
});

// Scattered pines, placed once with a seeded RNG and kept off water, the
// runway and the city streets.
const TREES = (() => {
  const out = [];
  let seed = 1234567;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0, ((seed >>> 0) / 4294967296));
  for (let i = 0; i < 2600 && out.length < 900; i++) {
    const x = (rnd() - 0.5) * WORLD.size;
    const z = (rnd() - 0.5) * WORLD.size;
    const h = terrainHeight(x, z);
    if (h < WORLD.waterLevel + 4 || h > 300) continue;
    if (Math.abs(z) < 150 && x > -700 && x < 700) continue;
    if (Math.hypot(x - WORLD.city.x, z - WORLD.city.z) < WORLD.city.radius) continue;
    out.push({ x, z, h, s: 0.75 + rnd() * 0.8 });
  }
  return out;
})();

// City blocks: a jittered grid of towers on the plateau, tallest downtown.
const BUILDINGS = (() => {
  const out = [];
  let seed = 987654;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0, ((seed >>> 0) / 4294967296));
  const { x: cx, z: cz, radius } = WORLD.city;
  for (let gx = -6; gx <= 6; gx++) {
    for (let gz = -6; gz <= 6; gz++) {
      const x = cx + gx * 78 + (rnd() - 0.5) * 22;
      const z = cz + gz * 78 + (rnd() - 0.5) * 22;
      const d = Math.hypot(x - cx, z - cz) / radius;
      if (d > 0.92 || rnd() < 0.22) continue;
      const height = 26 + (1 - d) * (60 + rnd() * 95);
      out.push({ x, z, w: 30 + rnd() * 20, d: 30 + rnd() * 20, h: height, tone: rnd() });
    }
  }
  return out;
})();

// Drifting cumulus billboards.
const CLOUDS = (() => {
  const out = [];
  let seed = 424242;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0, ((seed >>> 0) / 4294967296));
  for (let i = 0; i < 46; i++) {
    out.push({
      x: (rnd() - 0.5) * WORLD.size * 1.5,
      y: 430 + rnd() * 260,
      z: (rnd() - 0.5) * WORLD.size * 1.5,
      s: 130 + rnd() * 230,
      puffs: 4 + Math.floor(rnd() * 4),
      seed: rnd() * 100,
    });
  }
  return out;
})();

