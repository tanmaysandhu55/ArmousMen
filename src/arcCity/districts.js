import { frontage, shopfront, wallRelief } from './architecture.js';
import { NS_AVENUES, SIGNAL_STREETS, DISTRICT_AVENUES } from './layout.js';
import { makeRng, matStyle, glassStyle, glowStyle, streetLamp, STEEL_TONES, STONE_TONES } from './palette.js';
import { FACADE_TILE, tileUV } from './atlas.js';
import { addHelipad, addWaterTower } from './towers.js';
import { river, quayLights } from './water.js';
import { emitTexturedWallBelt } from './spire.js';

// The clamp lines run down roads or water so landing at a world limit is safe.
const avenues = [-396, -260, ...DISTRICT_AVENUES, ...NS_AVENUES.map((a) => a.x), 284, 390, 454].sort(
  (a, b) => a - b,
);
const streets = [-398, ...SIGNAL_STREETS.map((s) => s.z)];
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

const zinc = matStyle(0x78829b, 'zinc');
const grille = matStyle(0x252637, 'iron');
const bronze = matStyle(0xc39063, 'iron');
const beacon = matStyle(0xff5544, 'light', 1, 1.5);

// Thin double-sided parapets and coping keep distant roofs legible without
// drawing the hidden backs and bottoms of four separate boxes per roof.
function parapet(batch, x, y, z, w, d, cap) {
  const corners = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ];
  const ring = (inset, lift) =>
    corners.map(([a, b]) => [x + a * (w / 2 - inset), y + lift, z + b * (d / 2 - inset)]);
  const base = ring(0, 0),
    edge = ring(0, 0.48),
    lip = ring(0.42, 0.48);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    batch.quad(base[i], base[j], edge[j], edge[i], cap);
    batch.quad(edge[i], edge[j], lip[j], lip[i], zinc);
  }
}

// Louvers, rail lights and marquee faces share the existing static batches.
// Their placement never consumes the layout random stream or adds a solid.
const gold = glowStyle(0xffb868, 1.52);
const ice = glowStyle(0x54d7ff, 1.48);
const rose = glowStyle(0xff5e97, 1.54);

function districtLamp(ctx, { structure, neon }, x, z, side, cool) {
  const tip = x + side * 2.15;
  const lens = streetLamp(x, z, cool);
  // The pavement and arm already cover the post ends.
  structure.rod([x, 0.22, z], [x, 5.8, z], 0.13, trim, 5, 0.074, false);
  structure.beam([x, 5.76, z], [tip, 6.23, z], 0.11, 0.12, zinc);
  structure.box(tip, 6.23, z, 1.32, 0.16, 0.48, trim);
  neon.quad(
    [tip - 0.58, 6.14, z - 0.19],
    [tip + 0.58, 6.14, z - 0.19],
    [tip + 0.58, 6.14, z + 0.19],
    [tip - 0.58, 6.14, z + 0.19],
    lens,
  );
  ctx.light(tip, 5.94, z, 18, cool ? 0x5eceff : 0xffb366, 0.94);
}

function marquee(batches, x, z, w, d, design, side) {
  const face = z + side * (d / 2 + 0.09);
  const span = Math.min(4.25, w * 0.32);
  const a = x - side * span;
  const b = x + side * span;
  const tile = [6, 2, 4, 7, 0][design];
  const tube = [gold, rose, ice, rose, ice][design];
  batches.signs.quad(
    [a, 3.55, face],
    [b, 3.55, face],
    [b, 6.95, face],
    [a, 6.95, face],
    glowStyle(0xffffff, 1.17),
    tileUV(tile % 4, Math.floor(tile / 4), 4, 2),
  );
  const edge = face + side * 0.035;
  batches.neon.quad([a, 3.35, edge], [b, 3.35, edge], [b, 3.45, edge], [a, 3.45, edge], tube);
  batches.neon.quad(
    [a - 0.05, 3.35, edge],
    [a + 0.05, 3.35, edge],
    [a + 0.05, 7.07, edge],
    [a - 0.05, 7.07, edge],
    tube,
  );
}

function chiller(ctx, batch, x, y, z) {
  batch.box(x, y + 0.72, z, 4.4, 1.44, 2.5, zinc);
  for (const dx of [-1, 1]) {
    const a = x + dx;
    batch.quad(
      [a - 0.78, y + 1.46, z + 0.8],
      [a + 0.78, y + 1.46, z + 0.8],
      [a + 0.78, y + 1.46, z - 0.8],
      [a - 0.78, y + 1.46, z - 0.8],
      grille,
    );
  }
  ctx.solid(x, y + 0.72, z, 4.4, 1.44, 2.5, { tag: 'prop', grip: false, roof: true });
}

function roof(ctx, batches, x, y, z, w, d, cap, design, rand) {
  const { structure } = batches;
  const first = structure.indexCount;
  parapet(structure, x, y, z, w, d, cap);
  batches.models?.rails(x, y + .48, z, w, d);
  batches.models?.trim(structure, first, x, y, z, Math.max(w, d));
  if (design === 0 && y > 64) {
    const span = Math.min(w, d) * 0.42;
    const rise = 9 + rand() * 9;
    structure.box(x, y + 2, z, span, 4, span, cap);
    structure.box(x, y + 4, z, span + 0.4, 0.25, span + 0.4, bronze);
    const lattice = structure.indexCount;
    // Tapered open lattice wraps the existing antenna, inside its roof footprint.
    for (const side of [-1, 1]) {
      const foot = x + side * (span / 2 - 0.15);
      for (const end of [-1, 1]) {
        structure.beam(
          [foot, y + 4, z + end * (span / 2 - 0.15)],
          [x + side * 0.27, y + 4 + rise * 0.72, z + end * 0.27],
          0.16,
          0.16,
          bronze,
        );
      }
      for (let i = 0; i < 3; i++) {
        structure.box(
          x,
          y + 2.72 + i * 0.4,
          z + side * (span / 2 + 0.06),
          span * 0.89,
          0.12,
          0.13,
          grille,
        );
      }
      batches.neon.box(x, y + 3.84, z + side * (span / 2 + 0.09), span, 0.11, 0.15, ice);
    }
    batches.models?.trim(structure, lattice, x, y, z, rise);
    structure.rod([x, y + 4, z], [x, y + 4 + rise, z], 0.83, zinc, 6, 0.16);
    structure.box(x, y + 4 + rise, z, 0.54, 0.72, 0.54, beacon);
    ctx.solid(x, y + 2, z, span, 4, span, building);
    ctx.solid(x, y + 4 + rise / 2, z, 1, rise, 1, { tag: 'prop' });
    return;
  }
  if (design === 1 && Math.min(w, d) >= 16) {
    addHelipad(batches.roads, x, y, z, w, d);
    return;
  }
  const hx = x - Math.min(w * 0.24, w / 2 - 2.8);
  const hz = z - Math.min(d * 0.23, d / 2 - 1.8);
  // Reserve the opposite corner from the chiller. The service duct is at
  // 23% of the depth, so even the last row clears it by more than 30 cm.
  if (w >= 17 && d >= 19 && design !== 3) {
    const rows = Math.min(3, Math.floor((d * .25 - .8) / 2.58));
    for (let j=0; j<rows; j++) batches.models?.solar(x+w*.22, y, z-d/2+2+j*2.58);
  }
  const plant = structure.indexCount;
  chiller(ctx, structure, hx, y, hz);
  batches.models?.cooler(hx, y, hz);
  batches.models?.trim(structure, plant, hx, y, hz);
  if (w < 14 || d < 11) return;
  if (y < 52 && rand() < 0.19) {
    addWaterTower(ctx, batches, x + w * 0.24, y, z + d * 0.22);
  } else {
    const bx = x + w * 0.25,
      bz = z + d * 0.21;
    batches.models?.cabinet(bx, y, bz);
    structure.box(bx, y + 1.36, bz, 4.2, 2.72, 4, cap);
    structure.quad(
      [bx - 2.1, y + 2.73, bz + 2],
      [bx + 2.1, y + 2.73, bz + 2],
      [bx + 2.1, y + 2.73, bz - 2],
      [bx - 2.1, y + 2.73, bz - 2],
      zinc,
    );
    const pipes = structure.indexCount;
    // Narrow service runs along the roof, clear of the landing area.
    structure.quad(
      [hx, y + 0.04, hz + 0.33],
      [bx + 0.33, y + 0.04, hz + 0.33],
      [bx + 0.33, y + 0.04, hz - 0.33],
      [hx, y + 0.04, hz - 0.33],
      zinc,
    );
    structure.quad(
      [bx - 0.33, y + 0.04, bz],
      [bx + 0.33, y + 0.04, bz],
      [bx + 0.33, y + 0.04, hz + 0.33],
      [bx - 0.33, y + 0.04, hz + 0.33],
      zinc,
    );
    batches.models?.trim(structure, pipes, x, y, z, Math.max(w, d));
    ctx.solid(bx, y + 1.36, bz, 4.2, 2.72, 4, building);
  }
}

// Reuse each footprint for the wall belt, roof and Rapier hull.
function parcel(ctx, batches, rand, x, z, w, d, side, alternate, avenue) {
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
  // Preserve the shared layout RNG sequence when roof details change.
  const cap = matStyle(STEEL_TONES[Math.floor(rand() * STEEL_TONES.length)], 'iron');
  const shoulder = tiered ? height * (0.62 + 0.15 * rand()) : height;
  const details = makeRng(Math.round(x * 739 + z * 193));
  const design = Math.floor(details() * 5);
  const tint = [0xffe2bf, 0xb8e1ff, 0xfac7b4, 0xbce9e6, 0xd5d6fa][design];
  const mat = glassStyle(tint, 0.32);
  const wall = frontage(tile, alternate, tiered);
  const shopHeight = 4.58;
  const bay = wall === FACADE_TILE.LOFT_IRON ? 13 : wall === FACADE_TILE.BRICK_SASH ? 14 : 17;
  const tierHeight = wall === FACADE_TILE.LOFT_IRON ? 18 : wall === FACADE_TILE.BRICK_SASH ? 21 : 25;
  let cx = x,
    cz = z,
    width = w,
    depth = d;
  function tier(y, top) {
    batches.models?.facade(cx, y, cz, width, top - y, depth);
    const bottom = y || shopHeight;
    const face = y && design === 3 ? FACADE_TILE.CURTAIN_HOLO : wall;
    emitTexturedWallBelt(batches.facade, cx, bottom, cz, width, top-bottom, depth, face, mat, bay, tierHeight);
    wallRelief(batches, cx, bottom, cz, width, top-bottom, depth, face, bay, tierHeight, design);
    batches.structure.box(cx, top - 0.26, cz, width + 0.2, 0.52, depth + 0.2, cap);
    ctx.solid(cx, (top + y) / 2, cz, width, top - y, depth, building);
  }
  emitTexturedWallBelt(batches.facade, x, 0, z, w, shopHeight, d, FACADE_TILE.STOREFRONT,
    glassStyle(0xffeddd, .64), 14, shopHeight);
  shopfront(batches, x, z, w, d, side, design);
  if (d >= 11) batches.models?.entrance(x + avenue*w/2, z, avenue*Math.PI/2);
  tier(0, shoulder);
  if (w > 12 && d > 10 && Math.abs(Math.floor(x * 3 + z * 7)) % 4 === 0)
    marquee(batches, x, z, w, d, design, -side);
  if (tiered) {
    if (design === 0) {
      width = w * 0.78;
      depth = d * 0.79;
      const step = shoulder + (height - shoulder) * 0.54;
      tier(shoulder, step);
      width = w * 0.55;
      depth = d * 0.56;
      tier(step, height);
    } else {
      width = w * (design === 2 ? 0.58 : 0.81);
      depth = d * (design === 3 ? 0.64 : 0.83);
      if (design === 2) cx += w * 0.16;
      if (design === 3) cz -= d * 0.14;
      tier(shoulder, height);
    }
    if (design === 3 || design === 4) {
      for (const side of [-1, 1]) {
        // Wrap just the corner, leaving the side windows exposed.
        const x = cx + side * (width / 2 + 0.035);
        const metal = design === 3 ? zinc : bronze;
        for (const end of [-1, 1]) {
          const z = cz + end * (depth / 2 + 0.035);
          for (const [a, b] of [
            [x - side * 0.62, z],
            [x, z - end * 0.62],
          ]) {
            batches.structure.quad(
              [x, shoulder, z],
              [a, shoulder, b],
              [a, height, b],
              [x, height, z],
              metal,
            );
          }
        }
      }
    }
  } else if (design === 2 || design === 4) {
    batches.structure.box(x, height - 1, z, w + 0.64, 0.42, d + 0.64, bronze);
  }
  if (tiered) {
    const accent = design === 3 ? ice : design === 2 ? rose : gold;
    // Frame the existing setbacks. Keep the helipad and landing plane clear.
    const top = height - 0.42;
    for (const end of [-1, 1]) {
      const front = cz + end * (depth / 2 + 0.13);
      batches.neon.box(cx, top, front, width + 0.2, 0.13, 0.1, accent);
      if (design === 2 || design === 4) {
        const h = (height - shoulder) * 0.72;
        for (const side of [-1, 1]) {
          const edge = cx + side * (width / 2 - 0.56);
          batches.structure.box(edge, top - h / 2, front, 0.53, h, 0.29, zinc);
          batches.neon.box(edge, top - h / 2, front + end * 0.17, 0.12, h, 0.07, accent);
        }
      }
    }
  }
  roof(ctx, batches, cx, height, cz, width, depth, cap, design, details);
}

function block(ctx, batches, rand, left, right, back, front, parity) {
  const x = (left + right) / 2,
    z = (front + back) / 2;
  const w = right - left,
    d = front - back;
  batches.structure.box(x, 0.11, z, w, 0.22, d, walk);
  ctx.solid(x, 0.11, z, w, 0.22, d, ground);
  const cool = Math.floor((x + z) / 61) % 3 === 0;
  if (d > 12 && w > 12) {
    districtLamp(ctx, batches, left + 0.86, back + 5, -1, cool);
    if (d > 34) districtLamp(ctx, batches, right - 0.86, front - 5, 1, !cool);
  }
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
        b === 0 ? -1 : 1,
        (a + b + parity) % 2,
        a === 0 ? -1 : 1,
      );
    }
}

// Count actual lots on each axis, including both halves of split blocks.
function parcelOffsets(lines, wide) {
  let count = 0;
  return lines.map((v,i) => {
    if (i) count += wide(lines[i-1],v) ? 2 : 1;
    return count;
  });
}

function extendGrid(ctx, batches, rand, xs, zs, northBank) {
  const columns = parcelOffsets(xs, (a,b) => b-a-16 > 57);
  const rows = parcelOffsets(zs, (a,b) => b-a-halfWidth(a)-halfWidth(b) > 37);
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
        block(ctx, batches, rand, x + 8, nextX - 8, z + hw, end, columns[i] + rows[j]);
      }
    }
}

// Paved waterfront, broken at the road crossing. The crossing and both
// approaches use the existing quay and bridge collision surfaces.
function esplanade({ structure, roads, neon }) {
  const { north, south, mouth, bridgeX } = river;
  const { west, bridgeHalfWidth, inset, spacing } = quayLights;
  const coping = matStyle(0xaca4a1, 'stone');
  const stone = matStyle(0xc2bacb, 'stone');
  const path = tileUV(0, 1, 2, 2);
  const lamp = matStyle(0xffd189, 'light', 1, 1.5);
  function strip(x0, x1, z0, z1, y, style, uv) {
    roads.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], style, uv);
  }
  strip(bridgeX - 7, bridgeX + 7, 135, north, 0.3, road, tileUV(0, 0, 2, 2, 0, 0, 1, 7 / 30));
  strip(bridgeX - 7, bridgeX + 7, south, 262, 0.3, road, lane);
  for (const [left, right] of [
    [west, bridgeX - bridgeHalfWidth],
    [bridgeX + bridgeHalfWidth, mouth],
  ]) {
    for (let x = left; x < right; x += 15) {
      for (let z = south; z < 262; z += 15)
        strip(x, Math.min(x + 15, right), z, z + 15, 0.3, stone, path);
    }
    const center = (left + right) / 2,
      width = right - left;
    structure.box(center, 0.38, south + 0.48, width, 0.32, 0.96, coping);
    structure.box(center, 0.315, south + 6, width, 0.045, 0.42, bronze);
    for (let x = left + inset; x < right - 1; x += spacing) {
      structure.box(x, 0.62, south + 0.48, 0.72, 0.64, 0.7, trim);
      neon.box(x, 0.97, south + 0.48, 0.76, 0.12, 0.74, lamp);
    }
  }
  for (const [left, right] of [
    [-398, bridgeX - 8.5],
    [bridgeX + 8.5, -194],
    [194, 454],
  ]) {
    structure.box((left + right) / 2, 0.38, north - 0.38, right - left, 0.32, 0.76, coping);
  }
  // Wrap the path around the eastern corner to the open bay.
  for (let z = 262; z < 426; z += 16) {
    for (let x = 176; x < mouth; x += 16) {
      strip(x, Math.min(mouth, x + 16), z, Math.min(426, z + 16), 0.3, stone, path);
    }
    structure.box(mouth - 0.46, 0.62, z + 1, 0.72, 0.64, 0.7, trim);
    neon.box(mouth - 0.46, 0.97, z + 1, 0.76, 0.12, 0.74, lamp);
  }
  structure.box(mouth - 0.46, 0.38, (426 + south) / 2, 0.92, 0.32, 426 - south, coping);
}

function waterfront(ctx, batches) {
  const { structure, roads } = batches;
  const { north, south, bridgeX } = river;
  esplanade(batches);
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
    const deck = matStyle(0x916c56, 'wood');
    structure.box(x, 0.302, north + length / 2, width - 0.9, 0.04, length, deck);
    const half = width / 2 - 0.45;
    for (let n = 1; n < length; n += 2) {
      const z = north + n;
      structure.quad(
        [x - half, 0.33, z + 0.05],
        [x + half, 0.33, z + 0.05],
        [x + half, 0.33, z - 0.05],
        [x - half, 0.33, z - 0.05],
        trim,
      );
    }
    for (const edge of [-1, 1]) {
      const post = x + edge * (half - 0.32);
      structure.rod(
        [post, 0.28, north + length - 0.72],
        [post, 1.04, north + length - 0.72],
        0.27,
        trim,
        6,
      );
      batches.neon.box(post, 1.08, north + length - 0.72, 0.42, 0.1, 0.42, beacon);
      structure.box(x + edge * width * 0.45, 0.29, north + length / 2, 0.38, 0.2, length, trim);
    }
  }
  // Outside the flight boundary a stepped headland turns the channel out to sea.
  for (let row = 0; row < 17; row++) {
    const shore = headland(row);
    const z = 296 + row * 74;
    quay((shore + 1700) / 2, z, 1700 - shore, 74);
  }
  // A low crossing outside the boat paths and the original metro corridor.
  const span = south - north;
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
    for (let z = north + 3; z < south; z += 12) {
      structure.box(x, 0.89, z, 0.72, 1.1, 0.72, zinc);
      batches.neon.box(x, 1.5, z, 0.72, 0.14, 0.72, beacon);
    }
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

// On the far ridge a handful of triangles is enough to break up the
// square skyline. These caps are beyond the chase camera's flight limits.
function skylineCap(batch, i, j, x, y, z, w, d) {
  const profile = (i + 2*j + 128) % 4;
  if (!profile) return;
  const peak = y + 7 + (Math.abs(i*17 + j*11) % 19);
  if (profile === 1) {
    silhouette(batch, x, z, w*.63, d*.72, y, y+5, zinc);
    silhouette(batch, x, z, w*.26, d*.31, y+5, peak, trim);
    return;
  }
  const front = z+d*.44, back = z-d*.44, left = x-w*.42, right = x+w*.42;
  const a=[left,y,front], b=[right,y,front], c=[right,y,back], e=[left,y,back];
  if (profile === 2) {
    const tip = [x,peak,z];
    for (const [u,v] of [[a,b],[b,c],[c,e],[e,a]]) batch.tri(u,v,tip,zinc);
  } else {
    const high = (i+j)%2 === 0 ? [a,e,b,c] : [c,b,e,a];
    const [p,q,r,s]=high;
    const u=[p[0],peak,p[2]], v=[q[0],peak,q[2]];
    batch.quad(p,q,v,u,trim);
    batch.tri(p,u,r,trim);
    batch.tri(q,s,v,trim);
    batch.quad(r,u,v,s,zinc);
  }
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
        skylineCap(batch, i, j, x, h + 18, z, w*.6, d*.66);
      }
    }
}

function buildFoundations(ctx) {
  // Split the foundation along the same shoreline as the rendered mesh.
  // Only the camera sees the water plane. Docks and bridge have their own solids.
  const { north, south, mouth, level } = river;
  const water = { tag: 'water', player: false, camera: true, grip: false, roof: false };
  function slab(x0, x1, z0, z1, top, options) {
    ctx.solid((x0 + x1) / 2, top - 2, (z0 + z1) / 2, x1 - x0, 4, z1 - z0, options);
  }
  // Kilometre-wide cuboids lose precision in capsule sweeps. Use smaller
  // sections near the playable area and keep the outer foundations intact.
  function land(xs, zs) {
    for (let i = 1; i < xs.length; i++) {
      for (let j = 1; j < zs.length; j++) {
        slab(xs[i - 1], xs[i], zs[j - 1], zs[j], 0, ground);
      }
    }
  }
  const west = [-5000, -512, -384, -256, -128, 0, 128];
  land([...west, 256, 384, 512, 5000], [-5000, -512, -384, -256, -128, 0, north]);
  land([...west, mouth], [south, 384, 5000]);
  slab(-5000, 5000, north, south, level, water);
  slab(mouth, 5000, south, 5000, level, water);
}

export function buildDistricts(ctx, batches) {
  const rand = makeRng(57021);
  const base = matStyle(0x3a3948, 'asphalt', 0.98);
  batches.structure.box(0, -2, 0, 10000, 4, 10000, base);
  buildFoundations(ctx);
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
