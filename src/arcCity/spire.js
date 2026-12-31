import { TAU, band, radial } from './metalwork.js';
import { facadeUV, FACADE_TILE, wallGrid } from './atlas.js';
import { matStyle, glassStyle, glowStyle, STONE_TONES, STEEL_TONES, PATINA_TONES } from './palette.js';

/**
 * Emits a vertical textured wall belt split cleanly into atlas-safe bays so UVs
 * never bleed into neighboring tiles and horizontal cornice bands wrap cleanly.
 */
export function emitTexturedWallBelt(batch, cx, y0, cz, w, h, d, tileCoord, style, bayW = 16, tierH = 26) {
  let face = Math.round(cx * 17 + cz * 31 + y0 * 7);
  if (tileCoord === FACADE_TILE.BRICK_SASH || tileCoord === FACADE_TILE.LOFT_IRON) {
    style = { ...style, kind: 'brick' };
  } else if (tileCoord === FACADE_TILE.STONE_DECO) {
    style = { ...style, kind: 'stone' };
  }
  const hw = w * 0.5;
  const hd = d * 0.5;
  const { panels: vSplits, fraction: vFrac } = wallGrid(tileCoord, h, tierH, true);
  const segH = h / vSplits;

  const emitSpan = (ax, az, bx, bz, len) => {
    face++;
    const { panels: uSplits, fraction: uFrac } = wallGrid(tileCoord, len, bayW);
    for (let vy = 0; vy < vSplits; vy++) {
      const ya = y0 + vy * segH;
      const yb = ya + segH;
      for (let ux = 0; ux < uSplits; ux++) {
        const t0 = ux / uSplits;
        const t1 = (ux + 1) / uSplits;
        const p0x = ax + (bx - ax) * t0;
        const p0z = az + (bz - az) * t0;
        const p1x = ax + (bx - ax) * t1;
        const p1z = az + (bz - az) * t1;
        const variant = (face + ux + vy * 3 + (vy >> 1)) & 3;
        const uv = facadeUV(tileCoord, variant, uFrac, vFrac);
        batch.quad([p0x, ya, p0z], [p1x, ya, p1z], [p1x, yb, p1z], [p0x, yb, p0z], style, uv);
      }
    }
  };

  emitSpan(cx - hw, cz + hd, cx + hw, cz + hd, w); // +Z front
  emitSpan(cx + hw, cz - hd, cx - hw, cz - hd, w); // -Z back
  emitSpan(cx + hw, cz + hd, cx + hw, cz - hd, d); // +X right
  emitSpan(cx - hw, cz - hd, cx - hw, cz + hd, d); // -X left
}

/**
 * Builds Grand Arc Plaza (y = 0.35), stepped boulevard stairs, the grounded
 * Arc Core Nexus Pylon (z = -12), and the flagship 158m Arc Spire (z = -46).
 */
export function buildArcSpireAndPlaza(ctx, batches, rooftops) {
  const { structure, facade, neon } = batches;

  // 1) Grand Arc Plaza Deck (x: -36..36, z: -48..28, top at y = 0.35)
  const plazaTop = 0.35;
  const plazaH = 0.7;
  const plazaY = plazaTop - plazaH * 0.5;
  const plazaTrim = matStyle(0x6b677f, 'stone', 0.92);
  const plazaSurface = matStyle(0x444e68, 'stone', 0.98);
  const cyanStrip = glowStyle(0x38bdf8, 1.45);
  const warmLampGlow = glowStyle(0xffd699, 1.65);

  structure.box(0, plazaY, -10, 72, plazaH, 76, plazaSurface);
  ctx.solid(0, plazaY, -10, 72, plazaH, 76, { tag: 'ground', grip: true, roof: true });

  // Carved stone border balustrade / low plaza coping along South, West, and East edges (open at East Blvd for debug area)
  structure.box(-35.2, plazaTop + 0.14, -10.8, 1.6, 0.28, 74.4, plazaTrim);
  ctx.solid(-35.2, plazaTop + 0.14, -10.8, 1.6, 0.28, 74.4, { tag: 'ground' });
  ctx.solid(0, plazaTop + 0.14, 27.2, 72, 0.28, 1.6, { tag: 'ground' });
  structure.box(0, plazaTop + 0.14, 27.2, 72, 0.28, 1.6, plazaTrim);
  inlayCourt(structure, neon, plazaTop, cyanStrip);

  // Ceremonial Approach Stairs on West/South/North sides (step 0.17m <= autoStep 0.42m)
  for (const s of [0, 1]) {
    const stepH = 0.175;
    const wOff = -36 - (s + 0.5) * 1.1;
    structure.box(wOff, (1 - s * 0.5) * stepH, -10, 1.1, (2 - s) * stepH, 68, plazaTrim);
    ctx.solid(wOff, (1 - s * 0.5) * stepH, -10, 1.1, (2 - s) * stepH, 68, { tag: 'ground', grip: true, roof: false });
  }

  // 2) Grounded Core Nexus Cradle at (0, plazaTop, -12) housing Defended Spire Core at y = 19.5
  const nexusZ = -12.0;
  const nexusColMat = matStyle(STEEL_TONES[0], 'iron', 0.92);
  const nexusGoldMat = matStyle(PATINA_TONES[2], 'iron', 1.0);
  // Wide octagonal plinth & flanking inclined buttress arches leaving view open toward Arc Spire
  structure.box(0, plazaTop + 0.45, nexusZ, 7.6, 0.9, 7.6, nexusColMat);
  ctx.solid(0, plazaTop + 0.45, nexusZ, 7.6, 0.9, 7.6, { tag: 'building', grip: true, roof: true });
  for (const sx of [-2.4, 2.4]) {
    structure.solidPart(ctx, () => structure.beam([sx, plazaTop + 0.8, nexusZ], [sx * 0.68, 15.8, nexusZ], 0.95, 1.25, nexusColMat));
    structure.solidPart(ctx, () => structure.beam([sx * 0.74, 1.2, nexusZ], [sx * 0.62, 15.6, nexusZ], 0.36, 0.42, nexusGoldMat));
    for (const face of [-0.63, 0.63]) {
      const z = nexusZ + face;
      neon.beam([sx,1.25,z], [sx*0.68,15.6,z], 0.13, 0.06, cyanStrip);
      for (const dx of [-0.36,0.36]) {
        structure.beam([sx+dx,1.25,z], [sx*0.68+dx,15.6,z], 0.09, 0.09, nexusGoldMat);
      }
    }
  }
  // Recessed induction coil between the uprights.
  band(structure,0.04,1.36,1.262,nexusGoldMat,0,TAU,32,nexusZ);
  for (const r of [0.45,0.82,1.14]) band(neon,r,r+0.085,1.28,cyanStrip,0,TAU,32,nexusZ);
  // Upper cradle collar right under floating energy core at y = 19.5
  structure.box(0, 15.6, nexusZ, 4.8, 1.0, 4.4, nexusGoldMat);
  structure.rod([0,15.94,nexusZ], [0,16.25,nexusZ], 2.75, nexusColMat, 12, 2.48);
  neon.rod([0,16.25,nexusZ], [0,16.33,nexusZ], 2.46, cyanStrip, 12);
  structure.rod([0,16.33,nexusZ], [0,16.48,nexusZ], 2.46, nexusGoldMat, 12, 2.17);
  for (const y of [1.04, 15.45]) {
    const width = y < 2 ? 7.61 : 4.81, depth = y < 2 ? 7.61 : 4.41;
    neon.box(0,y,nexusZ,width,0.085,depth,warmLampGlow);
  }
  ctx.solid(0, 15.6, nexusZ, 4.8, 1, 4.4, { tag: 'building', grip: true, roof: true });
  ctx.light(0, 16.8, nexusZ, 26, 0x38bdf8, 1.15);

  // 3) Flagship Hero Skyscraper: ARC SPIRE (x = 0, z = -46, towering to y = 158m)
  const spireX = 0;
  const spireZ = -46;
  const stoneFrame = matStyle(0x7c768e, 'stone', 0.95);
  const darkMetal = matStyle(STEEL_TONES[2], 'iron', 0.92);
  const bronzeFin = matStyle(0xb9915d, 'iron', 1.0);
  const glassTintHolo = glassStyle(0xd2ebff, 0.78);
  const glassTintExec = glassStyle(0xffe6cc, 0.68);

  // Tier 1: Grand Chamfered Podium (0 -> 34m), 30x26m with 3-floor glowing arcade base
  emitTexturedWallBelt(facade, spireX, 0, spireZ, 28.6, 34, 24.6, FACADE_TILE.CURTAIN_HOLO, glassTintHolo, 14, 22);
  // Sweeping vertical aero-buttress fins on corners & flanks
  for (const sx of [-14.8, -7.4, 7.4, 14.8]) {
    structure.box(spireX + sx, 17.5, spireZ + 12.6, 1.6, 35, 1.4, stoneFrame);
    structure.box(spireX + sx, 17.5, spireZ - 12.6, 1.6, 35, 1.4, stoneFrame);
    for (const side of [-1, 1]) {
      ctx.solid(spireX + sx, 17.5, spireZ + side * 12.6, 1.6, 35, 1.4, { tag: 'building' });
    }
    neon.box(spireX + sx, 18.0, spireZ + 13.35, 0.28, 30, 0.14, cyanStrip);
  }
  for (const side of [-1, 1]) {
    structure.box(spireX + side * 14.6, 17.5, spireZ, 1.4, 35, 1.6, stoneFrame);
    ctx.solid(spireX + side * 14.6, 17.5, spireZ, 1.4, 35, 1.6, { tag: 'building' });
  }
  // Entrance canopy marquee facing Hall of Armor (+Z)
  structure.box(spireX, 5.2, spireZ + 14.6, 16, 1.2, 5.2, bronzeFin);
  neon.box(spireX, 5.85, spireZ + 17.1, 15.6, 0.28, 0.35, warmLampGlow);
  ctx.light(spireX, 6.0, spireZ + 15.5, 22, 0xffe0a3, 1.1);
  ctx.solid(spireX, 5.2, spireZ + 14.6, 16, 1.2, 5.2, { tag: 'building', roof: true });
  // Tier 1 Cornice & Observation Balcony Parapet (y = 34m)
  structure.box(spireX, 34.4, spireZ, 30.8, 1.4, 26.8, darkMetal);
  ctx.solid(spireX, 17, spireZ, 28.6, 34, 24.6, { tag: 'building', grip: true });
  ctx.solid(spireX, 34.4, spireZ, 30.8, 1.4, 26.8, { tag: 'building', grip: true, roof: true });

  // Tier 2: Tapered Main Shaft (34 -> 86m), 22x19m setback tower
  emitTexturedWallBelt(facade, spireX, 34.5, spireZ, 21.4, 51.5, 18.4, FACADE_TILE.OBSIDIAN_EXEC, glassTintExec, 12, 22);
  for (const [fx, fz] of [[-11, 9.5], [11, 9.5], [-11, -9.5], [11, -9.5]]) {
    structure.box(spireX + fx, 60.5, spireZ + fz, 1.8, 52, 1.8, stoneFrame);
    ctx.solid(spireX + fx, 60.5, spireZ + fz, 1.8, 52, 1.8, { tag: 'building' });
    neon.box(spireX + fx * 1.03, 61, spireZ + fz * 1.03, 0.24, 48, 0.24, cyanStrip);
  }
  for (const bandY of [48, 62, 76]) {
    ctx.solid(spireX, bandY, spireZ, 22.8, 0.9, 19.8, { tag: 'building' });
    structure.box(spireX, bandY, spireZ, 22.8, 0.9, 19.8, darkMetal);
  }
  ctx.solid(spireX, 60.25, spireZ, 21.4, 51.5, 18.4, { tag: 'building', grip: true, roof: true });

  // Tier 3: Open-Air Executive Combat Terrace & Cantilevered Arc Hangar Deck (y = 86m)
  structure.box(spireX, 86.6, spireZ, 25.2, 1.4, 22.2, darkMetal);
  neon.box(spireX, 86.7, spireZ + 11.2, 24.4, 0.25, 0.25, cyanStrip);
  neon.box(spireX, 86.7, spireZ - 11.2, 24.4, 0.25, 0.25, cyanStrip);
  // Flight landing terrace parapet corner pylons (keep deck clear for combat landing!)
  ctx.solid(spireX, 86.6, spireZ, 25.2, 1.4, 22.2, { tag: 'building', grip: true, roof: true });
  rooftops.push({ x: spireX, y: 87.3, z: spireZ + 6.5 });

  // Tier 4: Upper Sculpted Twin Fins & Reactor Atrium Crown (87 -> 126m)
  emitTexturedWallBelt(facade, spireX, 87, spireZ - 2, 13.6, 37, 12.6, FACADE_TILE.CURTAIN_HOLO, glassTintHolo, 12, 20);
  // Twin soaring aero wing fins flanking Reactor Core Halo
  for (const sx of [-7.6, 7.6]) {
    structure.solidPart(ctx, () => structure.beam([spireX + sx, 87, spireZ - 2], [spireX + sx * 0.72, 130, spireZ - 2], 1.6, 4.4, stoneFrame), 'prop');
    neon.beam([spireX + sx * 0.987, 89, spireZ + 0.29],
      [spireX + sx * 0.727, 129, spireZ + 0.29], 0.26, 0.22, cyanStrip);
  }
  // Crown Reactor Ring & Beacon (y = 114m)
  structure.box(spireX, 114, spireZ + 3.2, 7.4, 7.4, 1.8, bronzeFin);
  neon.sphere(spireX, 114, spireZ + 3.4, 2.3, 2.3, 1.2, glowStyle(0x60e4ff, 2.1), 12, 8);
  ctx.solid(spireX, 105.5, spireZ - 2, 13.6, 37, 12.6, { tag: 'building', grip: true, roof: true });

  // Close the open facade belt at the walkable height of the crown.
  structure.box(spireX, 123.81, spireZ - 2, 13.66, 0.38, 12.66, darkMetal);
  // Tier 5: Spire Needle Mast (124 -> 158m)
  structure.solidPart(ctx, () => structure.rod([spireX, 124, spireZ - 2], [spireX, 152, spireZ - 2], 2.2, darkMetal, 8, 0.45));
  structure.solidPart(ctx, () => structure.rod([spireX, 152, spireZ - 2], [spireX, 158, spireZ - 2], 0.35, bronzeFin, 6, 0.08));
  neon.solidPart(ctx, () => neon.sphere(spireX, 158.2, spireZ - 2, 0.75, 0.75, 0.75, glowStyle(0xff6b6b, 2.2), 8, 6));
  ctx.light(spireX, 116, spireZ + 6, 32, 0x38bdf8, 0.9);
}

// A compass rose encircles the pad. Its north axis continues along the
// open aisle to the core. All layers are flush decoration on the plaza slab.
function inlayCourt(stone, lights, top, cyan) {
  const blue = matStyle(0x202d46), silver = matStyle(0x94a4b5, 'iron');
  const gold = matStyle(0xe2ac64, 'iron'), amber = glowStyle(0xffbd67,1.2);
  const z = 16;
  band(stone,4.4,9.8,top+0.008,blue,0,TAU,96,z);
  for (const r of [4.95,5.54,7.55,9.35,9.65]) {
    band(stone,r,r+0.075,top+0.021,gold,0,TAU,96,z);
  }
  for (let i = 0; i < 32; i++) {
    const a = i*TAU/32, b = a+TAU/32;
    band(stone,5.7,9.22,top+0.014,matStyle(i%2 ? 0x374768 : 0x303d58),
      a+0.006,b-0.006,4,z);
    band(lights,5.13,5.23,top+0.02,cyan,a,b-0.05,4,z);
    band(lights,9.45,9.55,top+0.024,amber,a,b-0.1,2,z);
    if (i%2) continue;
    const tip = radial(i%4 ? 7.2 : 9.13,a,top+0.028,z);
    const root = radial(5.73,a,top+0.028,z);
    stone.tri(root,tip,radial(6.4,a-0.09,top+0.028,z),gold);
    stone.tri(root,radial(6.4,a+0.09,top+0.028,z),tip,silver);
  }
  for (const side of [-1,1]) {
    stone.box(side*1.84,top+0.009,-1.06,3.64,0.018,14.1,blue);
    stone.box(side*1.98,top+0.015,-1.06,0.1,0.03,14.1,gold);
    for (let k = 0; k < 8; k++) {
      const p = 5.16 - k*1.76;
      stone.box(side*0.95,top+0.013,p,1.82,0.026,1.7,matStyle(0x475572));
      stone.box(side*2.82,top+0.013,p,1.42,0.026,1.7,matStyle(0x313f57));
      lights.box(side*1.77,top+0.02,p,0.055,0.04,1.52,cyan);
      lights.box(side*3.29,top+0.02,p,0.22,0.04,0.18,amber);
    }
  }
}
