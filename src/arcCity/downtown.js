import * as THREE from 'three';
import { buildWater } from './water.js';
import { Batch } from '../swingverse/world/batch.js';
import { pack } from '../swingverse/render/pack.js';
import { palette } from '../swingverse/render/palette.js';
import { fit } from '../swingverse/render/shadows.js';
import { plan, dyes } from '../swingverse/render/scatter.js';
import { buildArcAtlases } from './atlas.js';
import { buildArcSpireAndPlaza } from './spire.js';
import { buildDowntownTowers } from './towers.js';
import { buildDowntownStreetscape } from './streetscape.js';

const NEON_FLICKER_FINISH = /* glsl */ `
  float neonSeed = fract(sin(dot(floor(p.xz * 0.25), vec2(12.9898, 78.233))) * 43758.5453);
  float flicker = neonSeed > 0.72
    ? (0.76 + 0.24 * step(0.18, fract(time * (1.7 + neonSeed * 2.5) + neonSeed * 19.0)))
    : (0.94 + 0.06 * sin(time * 2.4 + neonSeed * 12.0));
  lit *= mix(1.0, flicker, step(0.35, glow));
`;

const LEAF_SWAY_DECL = /* glsl */ `
  // Subtle twilight breeze ripple across autumn leaf cards
`;

const LEAF_SWAY_CODE = /* glsl */ `
  float crown = max(0.0, wp.y - 2.0) * 0.09;
  float phase = dot(wp.xz, vec2(-0.31, -0.11));
  float gust = sin(time * 1.65 + phase + sin(time * 0.9 + phase * 0.45));
  wp += vec3(0.14, 0.04, 0.08) * (gust * wind * min(1.8, crown));
`;

function createArcLightPlan() {
  const n = 256;
  const span = 1200;
  const { ink, light } = plan(n, n, span);
  const { cyan, blue, rose, violet, apricot, peach } = dyes;
  // Arc Plaza cool cyan core aura
  light(0, 0, 72, 68, cyan, 1.15);
  // Central Arc Spire tower shaft warm-blue balance
  light(0, -46, 52, 52, blue, 0.9);
  // East & West Midtown avenues
  light(95, -45, 110, 125, blue, 0.85);
  light(-95, -45, 110, 125, apricot, 0.88);
  // Elevated Metro Viaduct violet corridor
  light(0, -68, 220, 28, violet, 0.78);
  // Sunset corridor & South combat rooftops
  light(65, -145, 120, 95, peach, 1.05);
  light(-65, -145, 120, 95, rose, 0.72);
  light(0, 56, 160, 70, apricot, 0.76);

  const map = new THREE.DataTexture(ink, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.name = 'ArcCityScatterPlan';
  map.needsUpdate = true;
  return map;
}

/**
 * Step 3: Builds Arc City — Downtown District (Grand Arc Plaza, 158m Arc Spire,
 * 14 varied city blocks, elevated transit viaduct, streetscape, and distant horizon)
 * at full painterly quality with accurate Rapier static colliders.
 */
export async function buildArcDowntown(ctx, onProgress) {
  ctx.borough = true;
  ctx.crossing = false;

  if (onProgress) await onProgress(0.1);
  const atlases = buildArcAtlases(ctx.renderer.capabilities.getMaxAnisotropy());
  if (ctx.rain) {
    ctx.rain.value = atlases.rainTex;
  }

  const lightPlanTex = createArcLightPlan();
  ctx.lightPlan?.(lightPlanTex, [0, 0], [1200, 1200]);

  ctx.shadowFrame = () => ({
    roofs: fit(new THREE.Vector3(-72, -2, -64), new THREE.Vector3(72, 38, 48), ctx.u),
    core: fit(new THREE.Vector3(-225, -4, -225), new THREE.Vector3(225, 168, 165), ctx.u),
    city: fit(new THREE.Vector3(-480, -8, -480), new THREE.Vector3(480, 220, 360), ctx.u),
  });

  const batches = {
    structure: new Batch(),
    horizon: new Batch(),
    facade: new Batch(),
    roads: new Batch(),
    signs: new Batch(),
    neon: new Batch(),
    leaves: new Batch(),
    rooftops: [],
    steamAnchors: [],
  };

  buildArcSpireAndPlaza(ctx, batches, batches.rooftops);
  if (onProgress) await onProgress(0.35);

  buildDowntownTowers(ctx, batches);
  if (onProgress) await onProgress(0.62);

  buildDowntownStreetscape(ctx, batches, atlases);
  if (onProgress) await onProgress(0.8);

  const pigments = palette(ctx);

  batches.horizon.build(ctx, { name: 'ArcCityHorizon', shadow: false }, true);
  batches.structure.build(ctx, { name: 'ArcCityStructure', shadow: true }, true);
  batches.facade.build(ctx, { name: 'ArcCityFacades', map: atlases.facadeTex, alphaTest: 0, shadow: true }, true);
  batches.roads.build(ctx, { name: 'ArcCityRoads', map: atlases.roadTex, alphaTest: 0, shadow: false }, true);
  batches.signs.build(
    ctx,
    { name: 'ArcCitySigns', map: atlases.signTex, alphaTest: 0.25, shadow: false, finish: NEON_FLICKER_FINISH },
    true
  );
  batches.neon.build(
    ctx,
    { name: 'ArcCityNeon', shadow: false, finish: NEON_FLICKER_FINISH },
    true
  );
  batches.leaves.build(
    ctx,
    {
      name: 'ArcCityTrees',
      map: atlases.leafTex,
      alphaTest: 0.42,
      shadow: true,
      bendDecl: LEAF_SWAY_DECL,
      bend: LEAF_SWAY_CODE,
    },
    true
  );

  buildWater(ctx);
  pack(ctx);
  pack(ctx, { loose: true });
  pigments?.add();
  pigments?.finish();
  ctx.finish?.();

  if (onProgress) await onProgress(1.0);
  return {
    atlases,
    rooftopPads: batches.rooftops.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
  };
}
