import * as THREE from 'three';
import { cityModels } from './modelDetail.js';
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

// A broad reflection survives at flight altitude, beyond the close puddle trace.
// The six existing lanterns include any current muzzle and impact lights.
const WET_ASPHALT = /* glsl */ `
  if (k==12 && p.y<.08 && N.y>.9) {
    vec3 ray=reflect(-eye,vec3(0.,1.,0.));
    float glancing=1.-clamp(eye.y,0.,1.);
    float film=smoothstep(.27,.71,s.g+.25*(b.r-.5));
    #ifdef CITY_SURFACES
      // Break up only the reflected film. Leave markings and road width intact.
      ray=reflect(-eye,normalize(mix(vec3(0.,1.,0.),n,.34*detail)));
      film=clamp(film+detail*(.76-roughness)*1.6,0.,1.);
    #endif
    float gleam=.12+.38*glancing*glancing;
    vec3 vault=mix(vec3(.38,.48,.72),vec3(.095,.13,.33),night);
    vault+=vec3(1.,.41,.14)*pow(max(0.,dot(ray,sun)),17.)*(1.-night);
    lit=mix(lit*.87,vault,gleam*(.35+.65*film));
    if(dist<50.) {
      vec3 streaks=vec3(0.);
      for(int i=0;i<6;i++){
        if(i>=lightCount)break;
        vec3 d=lantern[i].xyz-p;
        float r2=dot(d,d);
        vec3 l=d*inversesqrt(.001+r2);
        // Broader along the viewing direction than across the lane.
        float across=dot(l.xz,vec2(-eye.z,eye.x));
        float hot=max(0.,dot(ray,l)-2.7*across*across);
        hot*=hot; hot*=hot; hot*=hot; hot*=hot;
        streaks+=flare[i].rgb*flare[i].w*hot*max(0.,1.-r2*lantern[i].w);
      }
      lit+=streaks*(.19+.75*film)*(.64+.53*night)*(1.-smoothstep(30.,50.,dist));
    }
  }
`;

const NEON_FLICKER_FINISH = /* glsl */ `
  // Keep each sign synchronized, and keep the street lamps steady.
  #ifdef SIGN_EMISSION
    vec2 neonCell = floor(vCard * vec2(4., 2.));
  #else
    vec2 neonCell = floor(p.xz * 0.25);
  #endif
  float neonSeed = fract(sin(dot(neonCell, vec2(12.9898, 78.233))) * 43758.5453);
  float flicker = neonSeed > 0.72
    ? (0.76 + 0.24 * step(0.18, fract(time * (1.7 + neonSeed * 2.5) + neonSeed * 19.0)))
    : (0.94 + 0.06 * sin(time * 2.4 + neonSeed * 12.0));
  if (vSurface.y >= 0.) {
    float luminous=smoothstep(.52,1.,max(lit.r,max(lit.g,lit.b)));
    lit *= mix(1.,flicker*(1.04+.30*night),luminous*step(.35,glow));
  }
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
  const surfaces = ctx.surfaces?.uniforms;
  if (ctx.surfaces) atlases.facadeTex.addEventListener('dispose', ctx.surfaces.dispose);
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
  };

  buildArcSpireAndPlaza(ctx, batches, batches.rooftops);
  if (onProgress) await onProgress(0.35);

  buildDowntownTowers(ctx, batches);
  if (onProgress) await onProgress(0.62);

  buildDowntownStreetscape(ctx, batches, atlases);
  if (onProgress) await onProgress(0.8);

  const pigments = palette(ctx);

  batches.horizon.build(ctx, { name: 'ArcCityHorizon', shadow: false }, true);
  const structure = batches.structure.build(ctx, { name: 'ArcCityStructure', shadow: true, uniforms: surfaces }, true);
  batches.facade.build(ctx, {
    name: 'ArcCityFacades', map: atlases.facadeTex, alphaTest: 0, shadow: true,
    uniforms: {
      ...surfaces,
      facadeRoughness: { value: atlases.facadeRoughness },
      windowEmission: { value: atlases.windowEmission },
    },
  }, true);
  batches.roads.build(ctx, {
    name: 'ArcCityRoads', map: atlases.roadTex, alphaTest: 0, shadow: false,
    finish: WET_ASPHALT, uniforms: surfaces,
  }, true);
  batches.signs.build(
    ctx,
    { name: 'ArcCitySigns', map: atlases.signTex, signEmission: true, alphaTest: 0.25, shadow: false, finish: NEON_FLICKER_FINISH },
    true
  );
  batches.neon.build(
    ctx,
    {
      name: 'ArcCityNeon', shadow: false, finish: NEON_FLICKER_FINISH,
      uniforms: { lampEmission: { value: atlases.lampEmission } },
    },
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

  batches.models.attach(ctx, structure);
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
