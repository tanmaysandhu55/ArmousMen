import { NS_AVENUES, EW_STREETS } from './layout.js';
import { makeRng, matStyle, glassStyle, STEEL_TONES, STONE_TONES } from './palette.js';
import { FACADE_TILE, tileUV } from './atlas.js';
import { emitTexturedWallBelt } from './spire.js';

// The clamp lines run down roads or water so landing at a world limit is safe.
const avenues = [-396, -328, -260, -214, ...NS_AVENUES.map((a) => a.x), 226, 284, 342, 390, 454];
const streets = [-398, -334, -270, ...EW_STREETS.map((s) => s.z)];
const river = { north: 142, south: 232, mouth: 226 };
const lane = tileUV(0, 0, 2, 2);
const across = [lane[1], lane[2], lane[3], lane[0]];
const junction = tileUV(1, 0, 2, 2);
const road = matStyle(0xffffff, 'asphalt');
const walk = matStyle(0x756c7a, 'stone');
const trim = matStyle(0x49526a, 'iron');
const ground = { tag: 'ground', roof: false };
const building = { tag: 'building', roof: true };
const headland = (row) => 518 + 74 * Math.round(1.8 * Math.sin(row * 0.64) + row * 0.32);
const halfWidth = (z) => (z === 14 ? 13 : z === 126 ? 9 : 8);

function pavement(batch, x0, z0, x1, z1, uv) {
  batch.quad([x0, 0.015, z1], [x1, 0.015, z1], [x1, 0.015, z0], [x0, 0.015, z0], road, uv);
}

function centerWeight(x, z, cx, cz, radius) {
  return Math.max(0, 1 - Math.hypot(x - cx, z - cz) / radius);
}

// Reuse each footprint for the wall belt, roof and Rapier hull.
function parcel(ctx, batches, rand, x, z, w, d) {
  const west = centerWeight(x, z, -252, -106, 144);
  const east = centerWeight(x, z, 291, -65, 156);
  const north = centerWeight(x, z, 92, -292, 154);
  const density = Math.max(west, east, north);
  const tile =
    west > 0.24
      ? FACADE_TILE.COPPER_RIBBON
      : east > 0.25
        ? FACADE_TILE.OBSIDIAN_EXEC
        : north > 0.25
          ? FACADE_TILE.CURTAIN_HOLO
          : rand() < 0.5
            ? FACADE_TILE.LOFT_IRON
            : FACADE_TILE.BRICK_SASH;
  const height = 12 + rand() * 28 + density * (58 + rand() * 74);
  const tiered = height > 54;
  const mat = glassStyle(east > 0.2 ? 0xc8dffa : 0xe6c8bb, 0.32);
  const cap = matStyle(STEEL_TONES[Math.floor(rand() * STEEL_TONES.length)], 'iron');
  function tier(y, top, width, depth) {
    emitTexturedWallBelt(batches.facade, x, y, z, width, top - y, depth, tile, mat, 24, 34);
    batches.structure.box(x, top - 0.26, z, width + 0.2, 0.52, depth + 0.2, cap);
    ctx.solid(x, (top + y) / 2, z, width, top - y, depth, building);
  }
  const shoulder = tiered ? height * (0.62 + 0.15 * rand()) : height;
  tier(0, shoulder, w, d);
  if (tiered) tier(shoulder, height, w * 0.74, d * 0.78);
}

function block(ctx, batches, rand, left, right, back, front) {
  const x = (left + right) / 2,
    z = (front + back) / 2;
  const w = right - left,
    d = front - back;
  batches.structure.box(x, 0.11, z, w, 0.22, d, walk);
  ctx.solid(x, 0.11, z, w, 0.22, d, ground);
  const nx = w > 57 ? 2 : 1,
    nz = d > 37 ? 2 : 1;
  for (let a = 0; a < nx; a++)
    for (let b = 0; b < nz; b++) {
      const sx = w / nx,
        sz = d / nz;
      parcel(
        ctx,
        batches,
        rand,
        left + (a + 0.5) * sx,
        back + (b + 0.5) * sz,
        sx - 6 - rand() * 3,
        sz - 5 - rand() * 2,
      );
    }
}

function extendGrid(ctx, batches, rand, xs, zs, northBank) {
  for (const [i, x] of xs.entries())
    for (const [j, z] of zs.entries()) {
      const nextX = xs[i + 1],
        nextZ = zs[j + 1];
      const hw = halfWidth(z);
      const original = Math.abs(x) <= 168 && z >= -182 && z <= 126;
      if (!original) pavement(batches.roads, x - 8, z - hw, x + 8, z + hw, junction);
      if (nextX !== undefined && !(original && nextX <= 168)) {
        pavement(batches.roads, x + 8, z - hw, nextX - 8, z + hw, across);
      }
      if (nextZ === undefined) continue;
      const end = nextZ - halfWidth(nextZ);
      if (!original) pavement(batches.roads, x - 8, z + hw, x + 8, end, lane);
      if (nextX && !(northBank && original && nextX <= 168)) {
        block(ctx, batches, rand, x + 8, nextX - 8, z + hw, end);
      }
    }
}

function waterfront(ctx, batches) {
  const { structure, roads } = batches;
  const { north, south, mouth } = river;
  // Retain a solid surface under the launches, like the original harbour.
  const water = glassStyle(0x216782, 0.12);
  structure.box(0, 0.049, (north + south) / 2, 10000, 0.098, south - north, water);
  structure.box((mouth + 5000) / 2, 0.049, (south + 5000) / 2, 5000 - mouth, 0.098, 5000 - south, water);
  function quay(x, z, w, d) {
    structure.box(x, 0.14, z, w, 0.28, d, walk);
    ctx.solid(x, 0.14, z, w, 0.28, d, ground);
  }
  quay(-294, 138.5, 208, 7);
  quay(322, 138.5, 264, 7);
  quay(-86, 247, 624, 30);
  quay(201, 344, 50, 164);
  // Stagger the old shipping piers beyond the turning points of the launches.
  for (const x of [-314, -286, -263, 246, 268, 301, 326, 365, 390]) {
    const length = 15 + (Math.abs(x * 7) % 24);
    const width = x % 2 ? 7 : 10;
    quay(x, north + length / 2, width, length);
    for (const edge of [-1, 1]) {
      structure.box(x + edge * width * 0.45, 0.29, north + length / 2, 0.38, 0.2, length, trim);
    }
  }
  // Outside the flight boundary a stepped headland turns the channel out to sea.
  for (let row = 0; row < 17; row++) {
    const shore = headland(row);
    const z = 296 + row * 74;
    quay((shore + 1700) / 2, z, 1700 - shore, 74);
  }
  const ripple = matStyle(0x578399, 'glass', 0.9, 0.15);
  const rand = makeRng(890);
  for (let i = 0; i < 290; i++) {
    const x = rand() * 960 - 510,
      z = 145 + rand() * 84;
    if (Math.abs(x + 214) < 18) continue;
    const l = 0.45 + rand() * 4.6;
    structure.quad(
      [x - l, 0.104, z + 0.24],
      [x + l, 0.104, z],
      [x + l * 0.8, 0.104, z - 0.1],
      [x - l * 0.9, 0.104, z],
      ripple,
    );
  }
  // A low crossing outside the boat paths and the original metro corridor.
  const span = south - north;
  const bridgeX = -214;
  const mid = (north + south) / 2;
  structure.box(bridgeX, 0.17, mid, 17, 0.34, span, trim);
  ctx.solid(bridgeX, 0.17, mid, 17, 0.34, span, ground);
  for (let i = 0; i < 3; i++) {
    const a = north + (span * i) / 3,
      b = north + (span * (i + 1)) / 3;
    roads.quad(
      [bridgeX - 7, 0.36, b],
      [bridgeX + 7, 0.36, b],
      [bridgeX + 7, 0.36, a],
      [bridgeX - 7, 0.36, a],
      road,
      lane,
    );
  }
  for (const side of [-1, 1]) {
    const x = bridgeX + 8 * side;
    structure.box(x, 0.83, mid, 0.4, 1, span, trim);
    ctx.solid(x, 0.83, mid, 0.4, 1, span, { tag: 'prop' });
  }
}

// These buildings are beyond the flight limits. Emit only faces visible
// from the playable rectangle, with extra clearance for the chase camera.
function silhouette(batch, x, z, w, d, base, top, style) {
  const l = x - w / 2,
    r = x + w / 2,
    n = z - d / 2,
    s = z + d / 2;
  batch.quad([l, top, s], [r, top, s], [r, top, n], [l, top, n], style);
  if (base === top) return;
  if (s < 330) batch.quad([l, base, s], [r, base, s], [r, top, s], [l, top, s], style);
  if (n > -330) batch.quad([r, base, n], [l, base, n], [l, top, n], [r, top, n], style);
  if (r < 450) batch.quad([r, base, s], [r, base, n], [r, top, n], [r, top, s], style);
  if (l > -320) batch.quad([l, base, n], [l, base, s], [l, top, s], [l, top, n], style);
}

// Distant silhouettes share a non-shadow batch. The bay stays open
// to the southeast. Neighbouring lots share a height profile within a district.
function horizon(ctx, batches, rand) {
  const batch = batches.horizon ?? batches.structure;
  for (let i = -21; i <= 21; i++)
    for (let j = -21; j <= 21; j++) {
      const x = i * 74,
        z = j * 74;
      if (x > -445 && x < 495 && z > -445 && z < 480) continue;
      const onHeadland = z >= 296 && x >= headland(j - 4) + 37;
      if (z > 106 && (z < 269 || x > 190) && !onHeadland) continue;
      if (Math.hypot(x, z) > 1550) continue;
      const ridge = (0.5 + 0.5 * Math.cos(i * 0.66 + j * 0.25)) * (0.5 + 0.5 * Math.cos(j * 0.82));
      const w = 28 + 25 * rand(),
        d = 32 + 24 * rand();
      const h = 17 + rand() * 43 + ridge * (50 + rand() * 126);
      const color = matStyle(STONE_TONES[Math.floor(rand() * STONE_TONES.length)], 'stone');
      // The first visible row keeps facade detail, then fades to plain silhouettes.
      if (Math.max(Math.abs(x), Math.abs(z)) <= 600) {
        emitTexturedWallBelt(
          batches.facade,
          x,
          0,
          z,
          w,
          h,
          d,
          i % 2 ? FACADE_TILE.STONE_DECO : FACADE_TILE.COPPER_RIBBON,
          glassStyle(0xa9a6bd, 0.2),
          54,
          56,
        );
        silhouette(batch, x, z, w, d, h, h, color);
      } else {
        silhouette(batch, x, z, w, d, 0, h, color);
      }
      ctx.solid(x, h / 2, z, w, h, d, building);
      if (h > 90) {
        silhouette(batch, x, z, w * 0.6, d * 0.66, h, h + 18, trim);
        ctx.solid(x, h + 9, z, w * 0.6, 18, d * 0.66, building);
      }
    }
}

export function buildDistricts(ctx, batches) {
  const rand = makeRng(57021);
  const base = matStyle(0x3a3948, 'asphalt', 0.98);
  batches.structure.box(0, -2, 0, 10000, 4, 10000, base);
  ctx.solid(0, -2, 0, 10000, 4, 10000, ground);
  extendGrid(ctx, batches, rand, avenues, streets, true);
  extendGrid(
    ctx,
    batches,
    rand,
    avenues.filter((x) => x <= 168),
    [270, 324, 368, 426],
    false,
  );
  waterfront(ctx, batches);
  horizon(ctx, batches, rand);
}
