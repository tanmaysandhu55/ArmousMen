import { wallRelief } from './architecture.js';
import { DOWNTOWN_BLOCKS } from './layout.js';
import { emitTexturedWallBelt } from './spire.js';
import { FACADE_TILE, facadeUV, tileUV } from './atlas.js';
import {
  makeRng,
  matStyle,
  glassStyle,
  glowStyle,
  BRICK_TONES,
  STONE_TONES,
  STEEL_TONES,
  PATINA_TONES,
  ROOF_TONES,
  GLASS_TINTS,
  NEON_COLORS,
  AWNING_COLORS,
} from './palette.js';

import { boutique, liftShaft, roofDining, crane } from './cityDetails.js';

function pick(arr, rand) {
  return arr[Math.floor(rand() * arr.length)];
}

export function addHelipad(roads, cx, yTop, cz, w, d) {
  if (w >= 16 && d >= 16) {
    const padSize = Math.min(w, d) * 0.66;
    const uv = tileUV(1, 1, 2, 2);
    roads.quad(
      [cx - padSize * 0.5, yTop + 0.025, cz + padSize * 0.5],
      [cx + padSize * 0.5, yTop + 0.025, cz + padSize * 0.5],
      [cx + padSize * 0.5, yTop + 0.025, cz - padSize * 0.5],
      [cx - padSize * 0.5, yTop + 0.025, cz - padSize * 0.5],
      matStyle(0xf0ece6, 'tar', 1.0),
      uv
    );
  }
}

/**
 * Adds perimeter brick/stone parapet rails and optional helipad surface onto any flat roof.
 */
function addParapetAndPad(ctx, batches, cx, yTop, cz, w, d, wallColor, isHelipad = false) {
  const { structure, roads, rooftops } = batches;
  const wallMat = matStyle(wallColor, 'stone', 0.9);
  const capMat = matStyle(STEEL_TONES[3], 'iron', 0.95);
  const pH = 0.72;
  const pT = 0.48;
  const hw = w * 0.5;
  const hd = d * 0.5;

  // Roof membrane cap slab
  const deckMat = matStyle(ROOF_TONES[0], 'tar', 0.94);
  structure.box(cx, yTop - 0.15, cz, w + 0.04, 0.3, d + 0.04, deckMat);

  if (isHelipad) addHelipad(roads, cx, yTop, cz, w, d);

  const first = structure.indexCount;
  // Four parapet rails with stone coping
  structure.box(cx, yTop + pH * 0.5, cz + hd - pT * 0.5, w, pH, pT, wallMat);
  structure.box(cx, yTop + pH * 0.5, cz - hd + pT * 0.5, w, pH, pT, wallMat);
  structure.box(cx + hw - pT * 0.5, yTop + pH * 0.5, cz, pT, pH, d - pT * 2, wallMat);
  structure.box(cx - hw + pT * 0.5, yTop + pH * 0.5, cz, pT, pH, d - pT * 2, wallMat);

  // Subtle highlight coping along front/back rails
  structure.box(cx, yTop + pH + 0.06, cz + hd - pT * 0.5, w + 0.1, 0.12, pT + 0.14, capMat);
  structure.box(cx, yTop + pH + 0.06, cz - hd + pT * 0.5, w + 0.1, 0.12, pT + 0.14, capMat);

  batches.models?.rails(cx, yTop + pH + .12, cz, w, d);
  batches.models?.trim(structure, first, cx, yTop, cz, Math.max(w, d));
  if (rooftops && w >= 12 && d >= 12) {
    rooftops.push({ x: cx, y: yTop + 0.05, z: cz });
  }
}

/**
 * Emits wooden barrel water tower on 4 inclined steel trestle legs + conical metal cap.
 */
export function addWaterTower(ctx, batches, x, y, z) {
  const { structure } = batches;
  const ironMat = matStyle(STEEL_TONES[2], 'iron', 0.9);
  const woodMat = matStyle(0x7d4c3e, 'wood', 0.92);
  const zincMat = matStyle(PATINA_TONES[0], 'zinc', 0.98);
  const hoopMat = matStyle(0x232536, 'iron', 1.0);

  batches.models?.tank(x, y, z);
  const legH = 2.6;
  for (const [lx, lz] of [[-1.05, -1.05], [1.05, -1.05], [-1.05, 1.05], [1.05, 1.05]]) {
    structure.solidPart(ctx, () => structure.beam([x + lx, y, z + lz], [x + lx * 0.65, y + legH, z + lz * 0.65], 0.16, 0.16, ironMat));
  }
  structure.box(x, y + legH, z, 2.5, 0.22, 2.5, ironMat);
  // Slatted cylinder drum + hoops + conical zinc roof
  structure.solidPart(ctx, () => structure.rod([x, y + legH + 0.1, z], [x, y + legH + 3.2, z], 1.28, woodMat, 10, 1.26));
  structure.rod([x, y + legH + 0.9, z], [x, y + legH + 1.02, z], 1.31, hoopMat, 10, 1.31, false);
  structure.rod([x, y + legH + 2.2, z], [x, y + legH + 2.32, z], 1.31, hoopMat, 10, 1.31, false);
  structure.solidPart(ctx, () => structure.rod([x, y + legH + 3.2, z], [x, y + legH + 4.35, z], 1.44, zincMat, 10, 0.08));
  ctx.contact(x, y + 0.03, z, 1.9, 1.9, 0.42);
  ctx.solid(x, y + legH, z, 2.5, 0.22, 2.5, { tag: 'building', grip: true, roof: true });
}

/**
 * Emits rooftop HVAC chillers, stair bulkhead headhouse, or neon billboard truss.
 */
function dressRooftop(ctx, batches, cx, yTop, cz, w, d, rand, options = {}) {
  const { structure, neon, signs, steamAnchors } = batches;
  const hvacMat = matStyle(0x6d758c, 'zinc', 0.92);
  const fanMat = matStyle(0x282d3f, 'iron', 1.0);
  const brickBulk = matStyle(pick(BRICK_TONES, rand), 'brick', 0.9);
  const neonTint = pick(NEON_COLORS, rand);

  // Corner elevator bulkhead (always clear of center landing area)
  if (w >= 14 && d >= 14) {
    const bx = cx + (rand() > 0.5 ? -w * 0.28 : w * 0.28);
    const bz = cz - d * 0.28;
    batches.models?.cabinet(bx, yTop, bz, 3.10, 3.8);
    structure.box(bx, yTop + 1.45, bz, 4.2, 2.9, 3.8, brickBulk);
    structure.box(bx, yTop + 2.98, bz, 4.6, 0.24, 4.2, fanMat);
    ctx.solid(bx, yTop + 1.45, bz, 4.2, 2.9, 3.8, { tag: 'building', grip: true, roof: true });
    ctx.contact(bx, yTop + 0.03, bz, 2.8, 2.5, 0.4);
    if (options.waterTower !== false && rand() < 0.72) {
      addWaterTower(ctx, batches, cx - w * 0.28, yTop, cz + d * 0.25);
    }
  }

  // Twin HVAC units on edge
  if (w >= 12) {
    const hx = cx + w * 0.24;
    const hz = cz + d * 0.24;
    batches.models?.cooler(hx, yTop, hz, 2.4 / 4.4, .92, 1.7 / 2.5);
    structure.box(hx, yTop + 0.65, hz, 2.4, 1.3, 1.7, hvacMat);
    structure.box(hx - 0.5, yTop + 1.32, hz, 0.75, 0.08, 0.75, fanMat);
    structure.box(hx + 0.5, yTop + 1.32, hz, 0.75, 0.08, 0.75, fanMat);
    ctx.solid(hx, yTop + 0.65, hz, 2.4, 1.3, 1.7, { tag: 'prop', grip: false, roof: true });
    ctx.contact(hx, yTop + 0.03, hz, 1.8, 1.4, 0.35);
    if (steamAnchors && rand() < 0.45) {
      steamAnchors.push({ x: hx, y: yTop + 1.4, z: hz, scale: 1.0 });
    }
  }

  // Glowing Rooftop Billboard on prominent frontage
  if (signs && options.allowBillboard && w >= 16) {
    const signIdx = Math.floor(rand() * 8);
    const col = signIdx % 4;
    const row = Math.floor(signIdx / 4);
    const bz = cz + d * 0.42;
    const bw = Math.min(12, w * 0.58);
    const bh = 4.6;
    const baseZ = bz;
    const postMat = matStyle(STEEL_TONES[2], 'iron', 0.9);
    for (const sx of [-bw * 0.38, bw * 0.38]) {
      structure.beam([cx + sx, yTop, baseZ], [cx + sx, yTop + bh + 1.2, baseZ], 0.26, 0.26, postMat);
      structure.beam([cx + sx, yTop, baseZ - 1.4], [cx + sx, yTop + bh * 0.7, baseZ], 0.18, 0.18, postMat);
    }
    const uv = tileUV(col, row, 4, 2);
    const boardStyle = glowStyle(0xffffff, 1.32);
    signs.quad(
      [cx - bw * 0.5, yTop + 1.4, baseZ + 0.22],
      [cx + bw * 0.5, yTop + 1.4, baseZ + 0.22],
      [cx + bw * 0.5, yTop + 1.4 + bh, baseZ + 0.22],
      [cx - bw * 0.5, yTop + 1.4 + bh, baseZ + 0.22],
      boardStyle,
      uv
    );
    neon.box(cx, yTop + 1.35 + bh + 0.15, baseZ + 0.22, bw + 0.2, 0.2, 0.24, glowStyle(neonTint, 1.6));
    ctx.light(cx, yTop + 3.5, baseZ + 1.5, 22, neonTint, 0.75);
  }
}

/**
 * Adds ground storefront awnings, brass mullions & cantilevered vertical neon blade sign.
 */
function addStorefrontTrim(ctx, batches, cx, cz, w, d, rand) {
  const { structure, facade, neon, signs } = batches;
  const shopH = 5.0;
  emitTexturedWallBelt(facade, cx, 0, cz, w - 0.1, shopH, d - 0.1, FACADE_TILE.STOREFRONT, glassStyle(0xffe8d6, 0.76), 14, 5.0);

  // Granite mezzanine cornice ledge at y = 5.1m
  structure.box(cx, 5.15, cz, w + 0.5, 0.42, d + 0.5, matStyle(STONE_TONES[3], 'stone', 0.94));

  // Protruding 3D shop awnings on front & back facades
  const awCol = pick(AWNING_COLORS, rand);
  const awMat = matStyle(awCol, 'cloth', 0.96);
  // Shop fronts face the street. Opposing 1.65 m awnings intersect in the
  // narrow service alleys between the north and south buildings of a lot.
  const block = DOWNTOWN_BLOCKS.find(b => cx >= b.minX && cx <= b.maxX &&
    cz >= b.minZ && cz <= b.maxZ);
  // Keep entrances out of the alley and clear of the centre blade mullion.
  for (const side of [-1, 1]) {
    const edge = side > 0 ? block.maxZ : block.minZ;
    if (Math.abs(edge - cz) - d / 2 > 5) continue;
    if (Math.abs(edge)<30 && w>=25) boutique(batches,cx,cz+side*d/2,w,side);
    batches.models?.entrance(cx + side * w * .218, cz + side * (d / 2 - .05), side > 0 ? 0 : Math.PI);
  }
  const bayCount = Math.max(1, Math.floor(w / 9));
  const baySpan = (w - 2) / bayCount;
  for (let i = 0; i < bayCount; i++) {
    if (rand() < 0.28) continue;
    const bx = cx - (w - 2) * 0.5 + (i + 0.5) * baySpan;
    const awW = baySpan * 0.76;
    for (const side of [-1, 1]) {
      const edge = side > 0 ? block.maxZ : block.minZ;
      if (Math.abs(edge - cz) - d / 2 > 5) continue;
      const fz = cz + side * (d * 0.5 + 0.85);
      // Sloped awning wedge (drawn cleanly as angled quad + end caps)
      const zIn = cz + side * d * 0.5;
      const zOut = cz + side * (d * 0.5 + 1.65);
      const a0 = [bx - awW * 0.5, 3.35, zOut];
      const b0 = [bx + awW * 0.5, 3.35, zOut];
      const c0 = [bx + awW * 0.5, 4.15, zIn];
      const d0 = [bx - awW * 0.5, 4.15, zIn];
      if (side > 0) structure.quad(a0, b0, c0, d0, awMat);
      else structure.quad(b0, a0, d0, c0, awMat);
      structure.box(bx, 3.22, fz + side * 0.72, awW, 0.26, 0.14, awMat);
      // Warm cafe light bar tucked under awning illuminating storefront & sidewalk puddles
      neon.box(bx, 3.28, zIn + side * 0.45, awW * 0.85, 0.1, 0.12, glowStyle(0xffd28a, 1.4));
    }
  }

  // Vertical glowing neon blade sign mounted on corner pier
  if (rand() < 0.85 && signs) {
    const signTint = pick(NEON_COLORS, rand);
    const sx = cx + (rand() > 0.5 ? 1 : -1) * (w * 0.5 + 0.65);
    const sz = cz + d * 0.5 + 0.15;
    for (const y of [6.1, 9.1]) {
      structure.box(sx - Math.sign(sx - cx) * 0.4, y, sz - 0.3, 0.94, 0.1, 0.11, matStyle(STEEL_TONES[2], 'iron'));
    }
    structure.box(sx, 7.6, sz, 0.24, 4.2, 1.0, matStyle(STEEL_TONES[2], 'iron', 0.92));
    neon.box(sx, 7.6, sz, 0.3, 3.8, 0.78, glowStyle(signTint, 1.65));
    ctx.light(sx, 7.4, sz + 0.8, 16, signTint, 0.72);
  }
}

/**
 * Adds exterior steel fire escape balconies + diagonal staircases along brick lofts.
 */
function addFireEscape(batches, wallX, zCenter, yStart, floors, floorH, sideSign) {
  const { structure } = batches;
  const first = structure.indexCount;
  const iron = matStyle(0x212434, 'iron', 0.95);
  const wZ = 3.8;
  const depth = 1.25;
  const cx = wallX + sideSign * (depth * 0.5);
  for (let f = 0; f < floors; f++) {
    const y = yStart + f * floorH;
    // Balcony grating plate & safety rail
    structure.box(cx, y, zCenter, depth, 0.12, wZ, iron);
    structure.box(wallX + sideSign * depth, y + 0.52, zCenter, 0.08, 0.95, wZ, iron);
    for (const endZ of [-wZ * 0.5, wZ * 0.5]) {
      structure.box(cx, y + 0.52, zCenter + endZ, depth, 0.95, 0.08, iron);
    }
    if (f + 1 < floors) {
      const zA = f % 2 === 0 ? zCenter - wZ * 0.34 : zCenter + wZ * 0.34;
      const zB = f % 2 === 0 ? zCenter + wZ * 0.34 : zCenter - wZ * 0.34;
      structure.beam([cx, y + 0.06, zA], [cx, y + floorH, zB], 0.14, 0.28, iron);
    }
  }
  batches.models?.trim(structure, first, wallX, yStart, zCenter, floors * floorH);
}

/**
 * Architectural Archetype 1: Art-Deco Limestone Setback Ziggurat
 */
function buildDecoZiggurat(ctx, batches, cx, cz, w, d, totalH, rand) {
  const { structure, facade, neon } = batches;
  const stone = matStyle(pick(STONE_TONES, rand), 'stone', 0.95);
  const trim = matStyle(PATINA_TONES[2], 'iron', 1.0);
  const glass = glassStyle(pick(GLASS_TINTS, rand), 0.74);

  const h1 = Math.max(18, totalH * 0.44);
  const h2 = Math.max(14, totalH * 0.34);
  const h3 = Math.max(10, totalH - h1 - h2);

  // Tier 1 + Ground Storefront
  addStorefrontTrim(ctx, batches, cx, cz, w, d, rand);
  emitTexturedWallBelt(facade, cx, 5.2, cz, w, h1 - 5.2, d, FACADE_TILE.STONE_DECO, glass, 14, 24);
  // Corner limestone pilasters
  for (const [px, pz] of [[-w * 0.5, -d * 0.5], [w * 0.5, -d * 0.5], [-w * 0.5, d * 0.5], [w * 0.5, d * 0.5]]) {
    structure.box(cx + px * 0.98, h1 * 0.5, cz + pz * 0.98, 1.35, h1, 1.35, stone);
    ctx.solid(cx + px * 0.98, h1 * 0.5, cz + pz * 0.98, 1.35, h1, 1.35, { tag: 'prop' });
  }
  structure.box(cx, h1 + 0.3, cz, w + 0.9, 0.7, d + 0.9, trim);
  ctx.solid(cx, h1 + 0.3, cz, w + 0.9, 0.7, d + 0.9, { tag: 'building', roof: true });
  ctx.solid(cx, h1 * 0.5, cz, w, h1, d, { tag: 'building', grip: true, roof: true });

  // Tier 2 Setback
  const w2 = w * 0.74;
  const d2 = d * 0.74;
  batches.models?.facade(cx, h1, cz, w2, h2, d2);
  emitTexturedWallBelt(facade, cx, h1, cz, w2, h2, d2, FACADE_TILE.STONE_DECO, glass, 12, 22);
  structure.box(cx, h1 + h2 + 0.3, cz, w2 + 0.8, 0.65, d2 + 0.8, trim);
  ctx.solid(cx, h1 + h2 + 0.3, cz, w2 + 0.8, 0.65, d2 + 0.8, { tag: 'building', roof: true });
  ctx.solid(cx, h1 + h2 * 0.5, cz, w2, h2, d2, { tag: 'building', grip: true, roof: true });

  // Tier 3 Crown + Stepped Lantern
  const w3 = w * 0.5;
  const d3 = d * 0.5;
  const yTop = h1 + h2 + h3;
  emitTexturedWallBelt(facade, cx, h1 + h2, cz, w3, h3, d3, FACADE_TILE.OBSIDIAN_EXEC, glass, 10, 18);
  addParapetAndPad(ctx, batches, cx, yTop, cz, w3, d3, stone.color, false);
  ctx.solid(cx, h1 + h2 + h3 * 0.5, cz, w3, h3, d3, { tag: 'building', grip: true, roof: true });

  // Art-Deco Illuminated Spire Crown
  const lanternW = Math.max(4.5, w3 * 0.48);
  structure.box(cx, yTop + 2.5, cz, lanternW, 5.0, lanternW, stone);
  ctx.solid(cx, yTop + 2.5, cz, lanternW, 5, lanternW, { tag: 'building' });
  neon.box(cx, yTop + 3.0, cz, lanternW * 0.82, 3.6, lanternW * 0.82, glowStyle(0xffd28a, 1.5));
  structure.solidPart(ctx, () => structure.rod([cx, yTop + 5.0, cz], [cx, yTop + 14.5, cz], 0.9, trim, 6, 0.14));
  neon.solidPart(ctx, () => neon.sphere(cx, yTop + 14.7, cz, 0.55, 0.55, 0.55, glowStyle(0xff5a6e, 2.0), 8, 5));
  dressRooftop(ctx, batches, cx, yTop, cz, w3, d3, rand, { waterTower: false, allowBillboard: true });
}

/**
 * Architectural Archetype 2: Modern Chamfered Glass Curtain Tower with Slanted Crown
 */
function buildGlassBlade(ctx, batches, cx, cz, w, d, totalH, rand) {
  const { structure, facade, neon } = batches;
  const steel = matStyle(pick(STEEL_TONES, rand), 'iron', 0.92);
  const accentCol = pick([0x38bdf8, 0x5eead4, 0xff9f5c], rand);
  const tile = rand() > 0.45 ? FACADE_TILE.CURTAIN_HOLO : FACADE_TILE.OBSIDIAN_EXEC;
  const glass = glassStyle(pick(GLASS_TINTS, rand), 0.78);

  addStorefrontTrim(ctx, batches, cx, cz, w, d, rand);
  const hMain = totalH - 8;
  if(batches.lifts) liftShaft(ctx,batches,cx-w*.24,cz+d*.5+.22,hMain);
  batches.models?.facade(cx, 5.2, cz, w, hMain - 5.2, d);
  emitTexturedWallBelt(facade, cx, 5.2, cz, w, hMain - 5.2, d, tile, glass, 14, 24);

  // Exterior steel mullions & horizontal skyband glow trims
  for (const sx of [-w * 0.5, 0, w * 0.5]) {
    for (const side of [-1, 1]) {
      const z = cz + side * (d * 0.5 + 0.18);
      structure.box(cx + sx, hMain * 0.5, z, 0.65, hMain, 0.42, steel);
      ctx.solid(cx + sx, hMain * 0.5, z, 0.65, hMain, 0.42, { tag: 'prop' });
    }
  }
  for (let by = 18; by < hMain - 4; by += 18) {
    structure.box(cx, by, cz, w + 0.45, 0.55, d + 0.45, steel);
    neon.box(cx, by + 0.34, cz, w + 0.5, 0.16, d + 0.5, glowStyle(accentCol, 1.45));
  }
  ctx.solid(cx, hMain * 0.5, cz, w, hMain, d, { tag: 'building', grip: true, roof: true });

  // Slanted 3D Angular Wedge Crown
  const crownSlopeH = 8.0;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const y0 = hMain;
  const yHi = hMain + crownSlopeH;
  const faceTint = matStyle(STEEL_TONES[1], 'iron', 0.96);
  // Slanted prism sides + front edge glow
  structure.quad([cx - hw, y0, cz + hd], [cx + hw, y0, cz + hd], [cx + hw, yHi, cz - hd], [cx - hw, yHi, cz - hd], matStyle(STEEL_TONES[0], 'zinc', 0.95));
  structure.tri([cx - hw, y0, cz + hd], [cx - hw, y0, cz - hd], [cx - hw, yHi, cz - hd], faceTint);
  structure.tri([cx + hw, y0, cz + hd], [cx + hw, yHi, cz - hd], [cx + hw, y0, cz - hd], faceTint);
  facade.quad(
    [cx + hw, y0, cz - hd], [cx - hw, y0, cz - hd],
    [cx - hw, yHi, cz - hd], [cx + hw, yHi, cz - hd],
    glass, facadeUV(tile, 2, 1, crownSlopeH / 24)
  );
  const ribs = Math.max(3, Math.round(w / 4));
  for (let i = 0; i <= ribs; i++) {
    const x = cx - hw + i * w / ribs;
    structure.beam([x, y0, cz + hd], [x, yHi, cz - hd], 0.19, 0.22, faceTint);
  }
  neon.box(cx, yHi + 0.2, cz - hd, w + 0.2, 0.32, 0.32, glowStyle(accentCol, 1.7));
  // Shear the collider so its upper surface follows the metal crown.
  ctx.solid(cx, y0, cz, w, crownSlopeH, d, { tag: 'building', slope: -crownSlopeH / d });
}

/**
 * Architectural Archetype 3: Crimson Brick Loft Block with External Fire Escapes & Arena Roof
 */
function buildBrickLoft(ctx, batches, cx, cz, w, d, totalH, rand, { arena = false } = {}) {
  const { structure, facade } = batches;
  const brickColor = pick(BRICK_TONES, rand);
  const brick = matStyle(brickColor, 'brick', 0.92);
  const stoneTrim = matStyle(pick(STONE_TONES, rand), 'stone', 0.95);
  const glass = glassStyle(0xffebd6, 0.72);
  const tile = arena || rand() > 0.4 ? FACADE_TILE.BRICK_SASH : FACADE_TILE.LOFT_IRON;

  addStorefrontTrim(ctx, batches, cx, cz, w, d, rand);
  emitTexturedWallBelt(facade, cx, 5.2, cz, w, totalH - 5.2, d, tile, glass, 11.5, 19);

  // Corner brick quoins & projecting carved stone cornice at roof line
  for (const [px, pz] of [[-w * 0.5, -d * 0.5], [w * 0.5, -d * 0.5], [-w * 0.5, d * 0.5], [w * 0.5, d * 0.5]]) {
    structure.box(cx + px * 0.99, totalH * 0.5, cz + pz * 0.99, 0.95, totalH, 0.95, brick);
  }
  structure.box(cx, totalH - 0.5, cz, w + 1.1, 0.85, d + 1.1, stoneTrim);

  wallRelief(batches, cx, 5.2, cz, w, totalH - 5.2, d, tile, 11.5, 19, 0);

  // Optional painted heritage wall mural panel on side wall
  if (!arena && d >= 18 && rand() < 0.55) {
    const side = rand() > 0.5 ? 1 : -1;
    const mx = cx + side * (w * 0.5 + 0.08);
    const mw = Math.min(12, d * 0.6);
    const mh = Math.min(14, totalH * 0.42);
    const uv = facadeUV(FACADE_TILE.UTILITY_MURAL);
    const mStyle = matStyle(0xf5ebe6, 'brick', 1.0);
    if (side > 0) {
      facade.quad([mx, 8, cz + mw * 0.5], [mx, 8, cz - mw * 0.5], [mx, 8 + mh, cz - mw * 0.5], [mx, 8 + mh, cz + mw * 0.5], mStyle, uv);
    } else {
      facade.quad([mx, 8, cz - mw * 0.5], [mx, 8, cz + mw * 0.5], [mx, 8 + mh, cz + mw * 0.5], [mx, 8 + mh, cz - mw * 0.5], mStyle, uv);
    }
  }

  // Authentic zig-zag exterior iron fire escapes
  const floors = Math.max(2, Math.floor((totalH - 7) / 4.2));
  if (d >= 16) {
    addFireEscape(batches, cx + w * 0.5, cz + (rand() - 0.5) * (d * 0.25), 6.2, Math.min(6, floors), 4.1, 1);
  }

  ctx.solid(cx, totalH * 0.5, cz, w, totalH, d, { tag: 'building', grip: true, roof: true });
  // Non-arena crimson brick towers can feature a classic pitched copper-zinc mansard gable penthouse
  if (!arena && rand() < 0.42 && w >= 18) {
    // Close the exposed strip between the eaves and the outer walls.
    structure.box(cx, totalH - 0.16, cz, w, 0.32, d, matStyle(ROOF_TONES[1], 'tar'));
    const gableMat = matStyle(pick(PATINA_TONES, rand), 'zinc', 0.98);
    const mw = w * 0.72;
    const md = d * 0.72;
    const ridgeH = 4.2;
    const hx = mw * 0.5;
    const hz = md * 0.5;
    structure.quad([cx - hx, totalH, cz + hz], [cx + hx, totalH, cz + hz], [cx + hx, totalH + ridgeH, cz], [cx - hx, totalH + ridgeH, cz], gableMat);
    structure.quad([cx + hx, totalH, cz - hz], [cx - hx, totalH, cz - hz], [cx - hx, totalH + ridgeH, cz], [cx + hx, totalH + ridgeH, cz], gableMat);
    structure.tri([cx - hx, totalH, cz - hz], [cx - hx, totalH, cz + hz], [cx - hx, totalH + ridgeH, cz], brick);
    structure.tri([cx + hx, totalH, cz + hz], [cx + hx, totalH, cz - hz], [cx + hx, totalH + ridgeH, cz], brick);
    for (const side of [-1, 1]) {
      ctx.solid(cx, totalH, cz + side * hz * 0.5, mw, ridgeH, hz, {
        tag: 'building', slope: -side * ridgeH / hz,
      });
    }
  } else {
    addParapetAndPad(ctx, batches, cx, totalH, cz, w, d, brickColor, arena);
    if (arena && cz===46 && Math.abs(cx)===81) roofDining(ctx,batches,cx,totalH,cz+10.6);
    if (arena && cz>31 && cz<46 && Math.abs(cx)===139) crane(ctx,batches,cx,totalH,cz);
    dressRooftop(ctx, batches, cx, totalH, cz, w, d, rand, { waterTower: true, allowBillboard: !arena && rand() < 0.65 });
  }
}

/**
 * Architectural Archetype 4: Polygonal Rotunda Observatory Tower with Copper Dome
 */
function buildRotundaTower(ctx, batches, cx, cz, w, d, totalH, rand) {
  const { structure, facade, neon } = batches;
  const stone = matStyle(pick(STONE_TONES, rand), 'stone', 0.94);
  const patina = matStyle(PATINA_TONES[0], 'zinc', 0.98);
  const glass = glassStyle(0xdcf4ff, 0.75);

  const podiumH = Math.max(22, totalH * 0.62);
  addStorefrontTrim(ctx, batches, cx, cz, w, d, rand);
  emitTexturedWallBelt(facade, cx, 5.2, cz, w, podiumH - 5.2, d, FACADE_TILE.COPPER_RIBBON, glass, 14, 24);
  structure.box(cx, podiumH + 0.3, cz, w + 0.9, 0.75, d + 0.9, patina);
  ctx.solid(cx, podiumH * 0.5, cz, w, podiumH, d, { tag: 'building', grip: true, roof: true });
  addParapetAndPad(ctx, batches, cx, podiumH, cz, w, d, STONE_TONES[1], false);

  // Octagonal Drum + Copper Ribbed Dome
  const rad = Math.min(w, d) * 0.36;
  const drumH = Math.max(12, totalH - podiumH - rad * 0.8);
  structure.solidPart(ctx, () => structure.rod([cx, podiumH, cz], [cx, podiumH + drumH, cz], rad, stone, 8, rad * 0.95));
  neon.rod([cx, podiumH + drumH - 0.5, cz], [cx, podiumH + drumH + 0.1, cz], rad * 0.98, glowStyle(0xffc978, 1.45), 8);
  structure.solidPart(ctx, () => structure.sphere(cx, podiumH + drumH, cz, rad * 0.92, rad * 0.85, rad * 0.92, patina, 10, 6));
  structure.solidPart(ctx, () => structure.rod([cx, podiumH + drumH + rad * 0.82, cz], [cx, podiumH + drumH + rad * 0.82 + 8.5, cz], 0.48, stone, 6, 0.1));
  ctx.solid(cx, podiumH + 0.3, cz, w + 0.9, 0.75, d + 0.9, { tag: 'building', grip: true, roof: true });
}

/**
 * Architectural Archetype 5: Twin Towers Linked by Elevated Fly-Through Skybridge
 */
function buildTwinSkybridge(ctx, batches, minX, maxX, minZ, maxZ, rand) {
  const { structure, facade, neon } = batches;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const subW = spanX * 0.42;
  const subD = spanZ * 0.86;
  const xL = minX + subW * 0.5 + 1.0;
  const xR = maxX - subW * 0.5 - 1.0;
  const bridgeH = 38 + rand() * 8;
  const hL = bridgeH + 28 + rand() * 26;
  const hR = bridgeH + 24 + rand() * 28;

  buildDecoZiggurat(ctx, batches, xL, cz, subW, subD, hL, rand);
  buildGlassBlade(ctx, batches, xR, cz, subW, subD, hR, rand);

  // Elevated Trussed Steel & Glass Skybridge linking Twin Towers (open air underneath!)
  const clearSpan = xR - xL - subW;
  const bridgeW = clearSpan + 2.4;
  const steelMat = matStyle(STEEL_TONES[1], 'iron', 0.95);
  const deckH = 4.2;
  emitTexturedWallBelt(facade, cx, bridgeH, cz, bridgeW, deckH, 6.2, FACADE_TILE.CURTAIN_HOLO, glassStyle(0xbde6ff, 0.85), 12, 4.2);
  structure.box(cx, bridgeH - 0.3, cz, bridgeW, 0.65, 6.8, steelMat);
  structure.box(cx, bridgeH + deckH + 0.25, cz, bridgeW, 0.5, 6.8, steelMat);
  neon.box(cx, bridgeH - 0.65, cz + 2.6, bridgeW - 1.0, 0.22, 0.22, glowStyle(0x5ce1ff, 1.55));
  neon.box(cx, bridgeH - 0.65, cz - 2.6, bridgeW - 1.0, 0.22, 0.22, glowStyle(0x5ce1ff, 1.55));
  ctx.solid(cx, bridgeH - 0.3, cz, bridgeW, 0.65, 6.8, { tag: 'building' });
  ctx.solid(cx, bridgeH + deckH + 0.25, cz, bridgeW, 0.5, 6.8, { tag: 'building', roof: true });
  ctx.solid(cx, bridgeH + deckH * 0.5, cz, bridgeW, deckH, 6.2, { tag: 'building', grip: true, roof: true });
}

/**
 * Architectural Archetype 6: Vista Twin Towers along Sunset Canyon (Row A central block)
 */
function buildVistaPortal(ctx, batches, minX, maxX, minZ, maxZ, rand) {
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const subW = 24;
  const subD = maxZ - minZ - 4;
  // Leaves a dramatic ~30m wide central sunset canyon framing the Arc Spire & horizon
  buildDecoZiggurat(ctx, batches, cx - 26, cz, subW, subD, 96, rand);
  buildGlassBlade(ctx, batches, cx + 26, cz, subW, subD, 114, rand);
}

/**
 * Subdivides each Downtown city block into 2-4 varied parcels with staggered setbacks,
 * street walls, rooftop combat pads, and zero blocky repetition.
 */
export function buildDowntownTowers(ctx, batches) {
  const rand = makeRng(202604);

  for (const blk of DOWNTOWN_BLOCKS) {
    const w = blk.maxX - blk.minX;
    const d = blk.maxZ - blk.minZ;
    const cx = (blk.minX + blk.maxX) * 0.5;
    const cz = (blk.minZ + blk.maxZ) * 0.5;

    if (blk.role === 'twinBridge') {
      buildTwinSkybridge(ctx, batches, blk.minX, blk.maxX, blk.minZ, blk.maxZ, rand);
      continue;
    }

    if (blk.role === 'vistaPortal') {
      buildVistaPortal(ctx, batches, blk.minX, blk.maxX, blk.minZ, blk.maxZ, rand);
      continue;
    }

    // Divide wider blocks (D2, E2) or tall blocks into primary hero tower + secondary corner infill
    if (w > 50) {
      const wA = w * 0.44;
      const wB = w * 0.44;
      const xA = blk.minX + wA * 0.5 + 1.5;
      const xB = blk.maxX - wB * 0.5 - 1.5;
      if (blk.role === 'arenaRoof') {
        buildBrickLoft(ctx, batches, xA, cz, wA, d - 2, 24 + rand() * 6, rand, { arena: true });
        buildBrickLoft(ctx, batches, xB, cz, wB, d - 2, 30 + rand() * 6, rand, { arena: true });
      } else {
        buildBrickLoft(ctx, batches, xA, cz, wA, d - 2, 36 + rand() * 14, rand);
        buildDecoZiggurat(ctx, batches, xB, cz, wB, d - 2, 68 + rand() * 24, rand);
      }
      continue;
    }

    // Standard 36m block -> North + South complementary buildings with alleyway gap
    const alley = 2.6;
    const dSouth = (d - alley) * (0.46 + rand() * 0.14);
    const dNorth = d - alley - dSouth;
    const zSouth = blk.maxZ - dSouth * 0.5;
    const zNorth = blk.minZ + dNorth * 0.5;
    const insetW = w - 2.0;

    if (blk.role === 'arenaRoof') {
      buildBrickLoft(ctx, batches, cx, cz, w - 1.5, d - 1.5, 22 + rand() * 8, rand, { arena: true });
    } else if (blk.role === 'loftBrick') {
      buildBrickLoft(ctx, batches, cx, zSouth, insetW, dSouth, 26 + rand() * 12, rand);
      buildBrickLoft(ctx, batches, cx, zNorth, insetW - 2, dNorth, 34 + rand() * 16, rand, { arena: true });
    } else if (blk.role === 'glassBlade') {
      buildGlassBlade(ctx, batches, cx, zNorth, insetW, dNorth + 2, 74 + rand() * 34, rand);
      buildBrickLoft(ctx, batches, cx, zSouth, insetW - 1, dSouth - 1, 24 + rand() * 10, rand, { arena: true });
    } else if (blk.role === 'rotunda') {
      buildRotundaTower(ctx, batches, cx, zNorth, insetW, dNorth + 2, 62 + rand() * 28, rand);
      buildBrickLoft(ctx, batches, cx, zSouth, insetW - 2, dSouth - 1, 22 + rand() * 9, rand);
    } else if (blk.role === 'decoBrick') {
      buildDecoZiggurat(ctx, batches, cx, zNorth, insetW, dNorth + 2, 82 + rand() * 34, rand);
      buildBrickLoft(ctx, batches, cx, zSouth, insetW - 2, dSouth - 1, 28 + rand() * 12, rand);
    } else {
      // Highrise mix
      if (rand() > 0.5) {
        buildDecoZiggurat(ctx, batches, cx, zNorth, insetW, dNorth + 2, 78 + rand() * 42, rand);
      } else {
        buildGlassBlade(ctx, batches, cx, zNorth, insetW, dNorth + 2, 84 + rand() * 44, rand);
      }
      buildBrickLoft(ctx, batches, cx, zSouth, insetW - 2, dSouth - 1, 24 + rand() * 14, rand);
    }
  }
}
