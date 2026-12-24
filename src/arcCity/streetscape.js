import {buildPromenade} from './promenade.js';
import {railZ} from './mobility.js';
import * as THREE from 'three';
import { NS_AVENUES, EW_STREETS, DOWNTOWN_BLOCKS, PLAZA_BOUNDS } from './layout.js';
import { tileUV, FACADE_TILE } from './atlas.js';
import { emitTexturedWallBelt } from './spire.js';
import { makeRng, matStyle, glassStyle, glowStyle, STEEL_TONES, PATINA_TONES } from './palette.js';

function addRoadQuad(roads, x0, z0, x1, z1, y, uv, style = matStyle(0xffffff, 'asphalt', 1.0)) {
  roads.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], style, uv);
}

/**
 * Draws wet asphalt streets, zebra crosswalk intersections, sidewalks, trussed viaduct,
 * streetlights, curbside hydrants/benches, autumn foliage trees, grounded distant skyline,
 * station platforms, traffic masts and steam. Moving actors are in transit.js.
 */
export function buildDowntownStreetscape(ctx, batches, atlases) {
  const { structure, facade, roads, neon, leaves, steamAnchors } = batches;
  const rand = makeRng(51903);

  // 1) Continuous Bedrock Street Floor Collider & Dark Tar Underlay
  const baseAsphalt = matStyle(0x3a3948, 'asphalt', 0.98);
  structure.box(0, -1.5, -24, 540, 3.0, 440, baseAsphalt);
  ctx.solid(0, -1.5, -24, 540, 3.0, 440, { tag: 'ground', grip: true, roof: false });

  // 2) Textured Asphalt Avenues, Cross-Streets & Intersections
  const yRoad = 0.015;
  const crossUV = tileUV(1, 0, 2, 2);
  for (const av of NS_AVENUES) {
    for (const st of EW_STREETS) {
      addRoadQuad(roads, av.x - av.roadW * 0.5, st.z - st.roadW * 0.5, av.x + av.roadW * 0.5, st.z + st.roadW * 0.5, yRoad + 0.005, crossUV);
    }
  }

  const laneUV = tileUV(0, 0, 2, 2);
  for (const av of NS_AVENUES) {
    for (let i = 0; i < EW_STREETS.length - 1; i++) {
      const zA = EW_STREETS[i].z + EW_STREETS[i].roadW * 0.5;
      const zB = EW_STREETS[i + 1].z - EW_STREETS[i + 1].roadW * 0.5;
      if (zB - zA < 2) continue;
      const splits = Math.max(1, Math.round((zB - zA) / 24));
      for (let s = 0; s < splits; s++) {
        const za = zA + ((zB - zA) * s) / splits;
        const zb = zA + ((zB - zA) * (s + 1)) / splits;
        addRoadQuad(roads, av.x - av.roadW * 0.5, za, av.x + av.roadW * 0.5, zb, yRoad, laneUV);
      }
    }
  }

  const rotLaneUV = [laneUV[1], laneUV[2], laneUV[3], laneUV[0]];
  for (const st of EW_STREETS) {
    for (let i = 0; i < NS_AVENUES.length - 1; i++) {
      const xA = NS_AVENUES[i].x + NS_AVENUES[i].roadW * 0.5;
      const xB = NS_AVENUES[i + 1].x - NS_AVENUES[i + 1].roadW * 0.5;
      if (st.interruptedByPlaza && Math.abs((xA + xB) * 0.5) < 42) continue;
      const splits = Math.max(1, Math.round((xB - xA) / 24));
      for (let s = 0; s < splits; s++) {
        const xa = xA + ((xB - xA) * s) / splits;
        const xb = xA + ((xB - xA) * (s + 1)) / splits;
        addRoadQuad(roads, xa, st.z - st.roadW * 0.5, xb, st.z + st.roadW * 0.5, yRoad, rotLaneUV);
      }
    }
    addRoadQuad(roads, -205, st.z - st.roadW * 0.5, NS_AVENUES[0].x - 8, st.z + st.roadW * 0.5, yRoad, rotLaneUV);
    addRoadQuad(roads, NS_AVENUES[NS_AVENUES.length - 1].x + 8, st.z - st.roadW * 0.5, 205, st.z + st.roadW * 0.5, yRoad, rotLaneUV);
  }
  addRoadQuad(roads, 36, 1, 160, 27, yRoad, rotLaneUV);

  // 3) Raised Sidewalk Aprons (y = 0..0.22m, <= autoStep 0.42m)
  const walkMat = matStyle(0x635d73, 'stone', 0.94);
  for (const blk of DOWNTOWN_BLOCKS) {
    const pad = 3.0;
    const sw = blk.maxX - blk.minX + pad * 2;
    const sd = blk.maxZ - blk.minZ + pad * 2;
    const scx = (blk.minX + blk.maxX) * 0.5;
    const scz = (blk.minZ + blk.maxZ) * 0.5;
    structure.box(scx, 0.11, scz, sw, 0.22, sd, walkMat);
    ctx.solid(scx, 0.11, scz, sw, 0.22, sd, { tag: 'ground', grip: true, roof: false });
  }
  structure.box(0, 0.11, 137, 380, 0.22, 10, matStyle(0x6f677d, 'stone', 0.96));
  ctx.solid(0, 0.11, 137, 380, 0.22, 10, { tag: 'ground', grip: true, roof: false });

  // 4) Streetlamps + Traffic Signal Masts + Curbside Hydrants, Mailboxes & Benches
  const poleMat = matStyle(STEEL_TONES[2], 'iron', 0.94);
  const amberLamp = glowStyle(0xffcf88, 1.65);
  const cyanLamp = glowStyle(0x74e8ff, 1.55);
  const hydrantMat = matStyle(0xc83e48, 'iron', 0.98);
  const mailboxMat = matStyle(0x3a64a8, 'iron', 0.98);
  const benchWood = matStyle(0x8c563f, 'wood', 0.95);

  const addStreetLamp = (x, y, z, armDx, armDz, isCyan = false) => {
    structure.rod([x, y, z], [x, y + 6.4, z], 0.14, poleMat, 6, 0.09);
    structure.beam([x, y + 6.2, z], [x + armDx, y + 6.5, z + armDz], 0.12, 0.12, poleMat);
    neon.box(x + armDx, y + 6.32, z + armDz, 0.72, 0.18, 0.34, isCyan ? cyanLamp : amberLamp);
    ctx.light(x + armDx, y + 5.8, z + armDz, 18, isCyan ? 0x6de6ff : 0xffbe76, 0.78);
    ctx.contact(x, y + 0.02, z, 0.65, 0.65, 0.35);
  };

  for (const px of [-33, -18, 18, 33]) {
    addStreetLamp(px, PLAZA_BOUNDS.topY, 26, 0, -1.6, Math.abs(px) < 25);
    addStreetLamp(px, PLAZA_BOUNDS.topY, -44, 0, 1.6, Math.abs(px) < 25);
  }
  for (const bz of [-22, -2, 10]) {
    for (const bx of [-31, 31]) {
      structure.box(bx, PLAZA_BOUNDS.topY + 0.25, bz, 0.75, 0.12, 2.2, benchWood);
      structure.box(bx - Math.sign(bx) * 0.3, PLAZA_BOUNDS.topY + 0.55, bz, 0.1, 0.55, 2.2, benchWood);
      ctx.contact(bx, PLAZA_BOUNDS.topY + 0.02, bz, 0.9, 2.2, 0.32);
    }
  }

  for (let ai = 1; ai < NS_AVENUES.length - 1; ai++) {
    const av = NS_AVENUES[ai];
    for (let si = 1; si < EW_STREETS.length - 1; si++) {
      const st = EW_STREETS[si];
      if (Math.abs(av.x) < 60 && Math.abs(st.z) < 40) continue;
      const lx = av.x - 9.2;
      const lz = st.z + 9.2;
      addStreetLamp(lx, 0.22, lz, 1.9, -1.9, (ai + si) % 3 === 0);

      // Street corner fire hydrant & postal mailbox
      structure.rod([lx + 0.9, 0.22, lz - 2.6], [lx + 0.9, 1.02, lz - 2.6], 0.16, hydrantMat, 7, 0.14);
      structure.box(lx - 1.2, 0.72, lz + 1.1, 0.65, 1.0, 0.65, mailboxMat);

    }
  }

  for (const av of NS_AVENUES.slice(1, 5)) {
    steamAnchors.push({ x: av.x - 5.2, y: 0.1, z: -26, scale: 1.15 });
    steamAnchors.push({ x: av.x + 5.2, y: 0.1, z: 46, scale: 1.05 });
  }

  // 5) Elevated Steel Warren-Truss Metro Viaduct along z = -68 (y = 10.4m)
  const viaZ = -68;
  const viaY = 10.4;
  const viaSteel = matStyle(STEEL_TONES[0], 'iron', 0.92);
  const viaTrim = matStyle(STEEL_TONES[3], 'iron', 0.98);
  // Deck bottom floor + upper flange chords + open diagonal Warren truss lattice
  structure.box(0, viaY - 0.5, viaZ, 390, 0.55, 8.2, viaSteel);
  structure.box(0, viaY + 1.85, viaZ + 3.95, 390, 0.36, 0.38, viaTrim);
  structure.box(0, viaY + 1.85, viaZ - 3.95, 390, 0.36, 0.38, viaTrim);
  for (let x = -180; x < 180; x += 10) {
    for (const tz of [viaZ - 3.95, viaZ + 3.95]) {
      structure.beam([x, viaY - 0.3, tz], [x + 5, viaY + 1.85, tz], 0.22, 0.24, viaTrim);
      structure.beam([x + 5, viaY + 1.85, tz], [x + 10, viaY - 0.3, tz], 0.22, 0.24, viaTrim);
    }
  }
  neon.box(0, viaY - 0.85, viaZ + 2.8, 360, 0.18, 0.18, cyanLamp);
  neon.box(0, viaY - 0.85, viaZ - 2.8, 360, 0.18, 0.18, amberLamp);
  ctx.solid(0, viaY-.5, viaZ, 390, .55, 8.2, { tag: 'building', grip: true, roof: true });

  for (const px of [-144, -82, -26, 26, 82, 144]) {
    for (const pz of [viaZ - 6.9, viaZ + 6.9]) {
      structure.box(px, (viaY - 1) * 0.5, pz, 1.25, viaY - 1, 1.25, viaSteel);
      // Angled cross-brace gusset struts under viaduct deck
      structure.beam([px, viaY - 3.4, pz], [px + 3.2, viaY - 0.6, pz], 0.26, 0.28, viaTrim);
      structure.beam([px, viaY - 3.4, pz], [px - 3.2, viaY - 0.6, pz], 0.26, 0.28, viaTrim);
      ctx.solid(px, (viaY - 1) * 0.5, pz, 1.25, viaY - 1, 1.25, { tag: 'building', grip: true, roof: false });
      ctx.contact(px, 0.02, pz, 1.8, 1.8, 0.45);
    }
    structure.box(px, viaY - 1.15, viaZ, 1.5, 0.9, 15.2, viaTrim);
  }


  for(let x=-194;x<194;x+=2){
    structure.box(x,10.244,railZ(x),.31,.133,3.31,benchWood)
    for(const offset of [-1,1])structure.beam([x,10.36,railZ(x)+offset],[x+2,10.36,railZ(x+2)+offset],.136,.12,viaTrim)
  }
  for(const x of [-131,131]){
    const z=viaZ+2.72
    structure.box(x,11.03,z,53,.84,1.94,viaTrim)
    ctx.solid(x,11.03,z,53,.84,1.94,{tag:'building',grip:true,roof:true})
    neon.box(x,11.46,z-.89,53,.032,.121,amberLamp)
    for(let j=-24;j<=24;j+=6)structure.rod([x+j,11.4,z+.76],[x+j,14.71,z+.76],.098,viaSteel,8)
    structure.box(x,14.75,z,53,.18,2.73,viaSteel)
    neon.box(x,14.632,z,52,.054,.11,cyanLamp)
  }
  for(const {x} of NS_AVENUES)for(const {z,roadW} of EW_STREETS){
    for(const sign of [-1,1]){
      const ax=x+sign*8.54,az=z+sign*(roadW*.5+.54)
      structure.rod([ax,0,az],[ax,5.9,az],.101,poleMat,7)
      structure.beam([ax,5.8,az],[x+sign*3.4,5.8,az],.13,.13,poleMat)
      structure.beam([ax,5.8,az],[ax,5.8,z+sign*3.4],.13,.13,poleMat)
      for(const [cx,cz] of [[x+sign*3.4,az],[ax,z+sign*3.4]])structure.box(cx,5.19,cz,.47,1.28,.47,poleMat)
    }
  }
  // Waterfront basin beyond the south esplanade.
  structure.box(0,.055,168,387,.089,51,glassStyle(0x23627c,.12))
  structure.box(0,.26,142,388,.39,.59,viaTrim)
  buildPromenade(ctx,batches);

  // 6) Airy Glowing Autumn Street & Plaza Trees (overbright warm dusk canopy pigments)
  const treeSpots = [
    [-28, 0.35, 22], [-28, 0.35, 4], [-28, 0.35, -14],
    [28, 0.35, 22], [28, 0.35, -14],
  ];
  for (const blk of DOWNTOWN_BLOCKS) {
    if (Math.abs(blk.minX) > 160) continue;
    treeSpots.push([blk.minX - 1.8, 0.22, blk.minZ + 6]);
    treeSpots.push([blk.maxX + 1.8, 0.22, blk.maxZ - 6]);
  }
  const barkMat = matStyle(0x4c3542, 'wood', 0.92);
  // Crisp sunlit honey, persimmon, scarlet, amber-gold & plum autumn tones (never dull mud brown)
  const leafPalette = [
    [1.36, 1.02, 0.42],
    [1.38, 0.64, 0.38],
    [1.32, 0.40, 0.52],
    [1.34, 1.24, 0.50],
    [0.98, 0.46, 0.78],
  ];
  const fullUV = [[0, 0], [1, 0], [1, 1], [0, 1]];

  for (const [tx, ty, tz] of treeSpots) {
    const h = 8.4 + rand() * 4.6;
    const crownY = ty + h * 0.56;
    structure.rod([tx, ty, tz], [tx + (rand() - 0.5) * 0.45, crownY, tz], 0.3, barkMat, 6, 0.14);
    // Secondary branch forks inside canopy
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rand() * 0.6;
      structure.beam([tx, crownY - 0.6, tz], [tx + Math.cos(ba) * 1.9, crownY + 1.8, tz + Math.sin(ba) * 1.9], 0.14, 0.14, barkMat);
    }
    ctx.contact(tx, ty + 0.03, tz, 1.6, 1.6, 0.42);

    const tint = leafPalette[Math.floor(rand() * leafPalette.length)];
    // Luminous leaf spray cluster cards angled in multiple planes
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2 + rand() * 0.4;
      const rad = 1.9 + rand() * 1.7;
      const ox = (rand() - 0.5) * 2.2;
      const oz = (rand() - 0.5) * 2.2;
      const cy = crownY + 0.6 + (rand() - 0.3) * 3.4;
      const dx = Math.cos(ang) * rad;
      const dz = Math.sin(ang) * rad;
      const sprayMat = { color: tint, kind: 'leaf', ao: 1.0, glow: k % 3 === 0 ? 0.16 : 0.08 };
      leaves.quad(
        [tx + ox - dx, cy - rad * 0.78, tz + oz - dz],
        [tx + ox + dx, cy - rad * 0.78, tz + oz + dz],
        [tx + ox + dx, cy + rad * 0.86, tz + oz + dz],
        [tx + ox - dx, cy + rad * 0.86, tz + oz - dz],
        sprayMat,
        fullUV
      );
    }
  }

  // 7) Grounded Multi-Tier Distant Skyline Silhouette Ring (textured windows, setbacks & spires — ZERO floating plain boxes!)
  const farPatina = matStyle(PATINA_TONES[1], 'stone', 0.94);
  const farSteel = matStyle(STEEL_TONES[1], 'iron', 0.92);
  const farTiles = [FACADE_TILE.STONE_DECO, FACADE_TILE.CURTAIN_HOLO, FACADE_TILE.OBSIDIAN_EXEC, FACADE_TILE.COPPER_RIBBON];
  for (let i = 0; i < 46; i++) {
    const ang = (i / 46) * Math.PI * 2;
    const dist = 265 + (i % 3) * 52 + rand() * 44;
    const fx = Math.cos(ang) * dist;
    const fz = Math.sin(ang) * dist - 20;
    if (fz > 175 && Math.abs(fx) < 180) continue; // Keep south Bay view open for Step 4

    const fw = 24 + rand() * 24;
    const fd = 22 + rand() * 22;
    const fh1 = 48 + rand() * 68;
    const fh2 = fh1 + 18 + rand() * 42;
    const tile = farTiles[i % farTiles.length];
    const farGlass = glassStyle(i % 2 === 0 ? 0xdbeafe : 0xffe4c4, 0.72);

    // Tier 1 grounded firmly below y = 0
    emitTexturedWallBelt(facade, fx, -2, fz, fw, fh1 + 2, fd, tile, farGlass, 18, 28);
    structure.box(fx, fh1 - 0.5, fz, fw + 1.0, 1.0, fd + 1.0, farSteel);

    // Tier 2 contiguous setback tower + tapered spire crown
    const w2 = fw * 0.66;
    const d2 = fd * 0.66;
    emitTexturedWallBelt(facade, fx, fh1, fz, w2, fh2 - fh1, d2, tile, farGlass, 16, 26);
    structure.box(fx, fh2 - 0.4, fz, w2 + 0.8, 0.9, d2 + 0.8, farPatina);
    if (i % 3 === 0) {
      structure.rod([fx, fh2, fz], [fx, fh2 + 22, fz], w2 * 0.24, farPatina, 6, 0.18);
      neon.sphere(fx, fh2 + 22.5, fz, 0.85, 0.85, 0.85, glowStyle(0xff7a6e, 1.8), 6, 4);
    }
  }

  // 8) Animated Dynamic City Systems
  // 8c. Billowing Street & Rooftop Steam Vents
  const steamList = steamAnchors.slice(-28);
  const steamGeo = new THREE.IcosahedronGeometry(0.95, 1);
  const steamMat = new THREE.MeshBasicMaterial({
    color: '#e5d4eb',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const steamMesh = steamList.length ? new THREE.InstancedMesh(steamGeo, steamMat, steamList.length) : null;
  if (steamMesh) {
    steamMesh.frustumCulled = false;
    steamMesh.userData.dynamic = true;
    ctx.scene.add(steamMesh);
  }

  const dummy = new THREE.Object3D();
  ctx.tick((elapsed) => {
    if (steamMesh) {
      for (let i = 0; i < steamList.length; i++) {
        const s = steamList[i];
        const phase = (elapsed * 0.34 + i * 0.37) % 1;
        const sc = s.scale * (0.45 + phase * 1.9);
        dummy.position.set(
          s.x + Math.sin(elapsed * 1.1 + i) * 0.45 + phase * 1.6,
          s.y + phase * 5.8,
          s.z + Math.cos(elapsed * 0.8 + i) * 0.35
        );
        dummy.rotation.set(elapsed * 0.4 + i, elapsed * 0.3, 0);
        dummy.scale.set(sc, sc * 0.72, sc);
        dummy.updateMatrix();
        steamMesh.setMatrixAt(i, dummy.matrix);
      }
      steamMesh.instanceMatrix.needsUpdate = true;
    }
  });
}
