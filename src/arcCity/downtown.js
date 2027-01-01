import { fountains, movingLifts, riversideGardens } from './cityDetails.js';
import * as THREE from 'three';
import { cityModels } from './modelDetail.js';
import { buildWater } from './water.js';
import { Batch } from './geometry.js';
import { buildArcAtlases } from './atlas.js';
import { buildArcSpireAndPlaza } from './spire.js';
import { buildDowntownTowers } from './towers.js';
import { buildDowntownStreetscape } from './streetscape.js';
export async function buildArcDowntown(ctx, onProgress) {
  if (onProgress) await onProgress(0.1);
  const atlases = buildArcAtlases(ctx.renderer.capabilities.getMaxAnisotropy());
  const surfaces = ctx.surfaces?.uniforms;
  if (ctx.surfaces) atlases.facadeTex.addEventListener('dispose', ctx.surfaces.dispose);
  const batches = {
    models: cityModels(),
    structure: new Batch(),
    horizon: new Batch(),
    facade: new Batch(),
    roads: new Batch(),
    signs: new Batch(),
    neon: new Batch(),
    leaves: new Batch(),
    rooftops: [],
    steamAnchors: [],
    lifts: [],
  };

  buildArcSpireAndPlaza(ctx, batches, batches.rooftops);
  if (onProgress) await onProgress(0.35);

  buildDowntownTowers(ctx, batches);
  if (onProgress) await onProgress(0.62);

  buildDowntownStreetscape(ctx, batches, atlases);
  riversideGardens(ctx,batches);
  fountains(ctx,batches);
  movingLifts(ctx,batches.lifts);
  if (onProgress) await onProgress(0.8);

  batches.horizon.build(ctx, { name: 'ArcCityHorizon', shadow: false });
  const structure = batches.structure.build(ctx, { name: 'ArcCityStructure', shadow: true, uniforms: surfaces });
  // Cast once from the underlying walls, skipping coincident window panels.
  batches.facade.build(ctx, {
    name: 'ArcCityFacades', map: atlases.facadeTex, alphaTest: 0, shadow: false,
    uniforms: {
      ...surfaces,
      facadeRoughness: { value: atlases.facadeRoughness },
      windowEmission: { value: atlases.windowEmission },
    },
  });
  batches.roads.build(ctx, {
    name: 'ArcCityRoads', map: atlases.roadTex, alphaTest: 0, shadow: false,
    uniforms: surfaces,
  });
  batches.signs.build(
    ctx,
    { name: 'ArcCitySigns', map: atlases.signTex, signEmission: true, alphaTest: 0.25, shadow: false },
  );
  batches.neon.build(
    ctx,
    {
      name: 'ArcCityNeon', shadow: false,
      uniforms: { lampEmission: { value: atlases.lampEmission } },
    },
  );
  batches.leaves.build(
    ctx,
    {
      name: 'ArcCityTrees',
      map: atlases.leafTex,
      alphaTest: 0.42,
      shadow: true,
    },
  );

  batches.models.attach(ctx, structure);
  buildWater(ctx);
  ctx.finish?.();

  if (onProgress) await onProgress(1.0);
  return {
    atlases,
    rooftopPads: batches.rooftops.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
  };
}
