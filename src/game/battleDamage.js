import { BufferAttribute, BufferGeometry, Matrix4, Vector3, MathUtils } from 'three';
import { damageMap } from './damageMap.js';
import { SMOKE } from './combatBatch.js';

// GLBs already use suit-space bind positions. For the articulated suits,
// remember each vertex before animation. Reuse the original index and buffers
// without attaching player-only data to the hangar's shared geometry.
function mapPlates(rig, metals) {
  rig.updateWorldMatrix(true, true);
  const inverse = rig.matrixWorld.clone().invert(), matrix = new Matrix4(), pt = new Vector3();
  rig.traverse(mesh => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || !metals.includes(mesh.material)) return;
    const g = mesh.geometry, pos = g.attributes.position;
    const local = new BufferGeometry();
    local.name = g.name;
    local.setDrawRange(g.drawRange.start, g.drawRange.count);
    local.setIndex(g.index);
    for (const [key, a] of Object.entries(g.attributes)) local.setAttribute(key, a);
    const rest = new BufferAttribute(new Float32Array(pos.count * 2), 2);
    matrix.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      pt.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      rest.setXY(i, pt.x, pt.y);
    }
    local.setAttribute('plateXY', rest);
    mesh.geometry = local;
  });
}

function finish(material, uniforms) {
  const base = material.onBeforeCompile;
  // The samurai and original PBR finishes have different shader hooks.
  // Preserve both when changing suits, without stacking the damage hook.
  if (base.battleFinish) return;
  const key = base.toString() + ':battle-finish';
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      varying vec2 vWearUV;
      #ifndef USE_SKINNING
        attribute vec2 plateXY;
      #endif
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_SKINNING
        vec2 restXY = position.xy;
      #else
        vec2 restXY = plateXY;
      #endif
      vWearUV = restXY / vec2(1.6, 2.4) + vec2(0.5, 0.0);
    `);
    shader.fragmentShader = `
      varying vec2 vWearUV;
      uniform sampler2D uWearMap;
      uniform vec3 uWear;
    ` + shader.fragmentShader.replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      if (uWear.x > 0.) {
        vec4 mark = texture2D(uWearMap, vWearUV);
        float cavity = mark.b * uWear.y;
        float cut = mark.g * uWear.x * (1. - mark.b + cavity);
        float metal = mark.r * uWear.x * (1. - mark.b + cavity);
        diffuseColor.rgb *= 1. - 0.93 * cut;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.009,0.011,0.017), cavity);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66,0.71,0.77), metal);
        roughnessFactor = mix(roughnessFactor, 0.87, cut);
        roughnessFactor = mix(roughnessFactor, 0.31, metal);
        metalnessFactor = mix(metalnessFactor, 0.17, cavity);
        totalEmissiveRadiance += vec3(1.,0.19,0.022) * mark.a * uWear.z;
      }
    `);
  };
  material.onBeforeCompile.battleFinish = true;
  material.needsUpdate = true;
}

const { smoothstep } = MathUtils;
const spot = new Vector3();

export class BattleDamage {
  constructor(rig, materials, parts) {
    this.flap = parts.flaps[1].pivot;
    this.metals = [materials.primary, materials.secondary, materials.accent];
    mapPlates(rig, this.metals);
    this.wear = new Vector3();
    this.uniforms = { uWear: { value: this.wear }, uWearMap: { value: damageMap() } };
    this.reset();
  }

  select() {
    for (const material of this.metals) finish(material, this.uniforms);
  }

  reset() {
    this.flap.rotation.x = this.flap.rotation.z = 0;
    this.wear.setScalar(0);
    this.time = this.sparkDelay = 0;
    this.jet = 1;
  }

  // HP is the only source of damage. Healing, respawns and suit changes do
  // not need a second persistent health system or any saved colour edits.
  sync(player) {
    const hp = player.hp / player.maxHp;
    this.wear.set(1 - smoothstep(hp, 0.56, 0.98), 1 - smoothstep(hp, 0.31, 0.64),
      (1 - smoothstep(hp, 0.15, 0.5)) * (1.72 + 0.54 * Math.sin(23 * this.time)));
    // Keep the animator's Y-axis airbrake intact. The damaged hinge peels
    // away from the back and rattles under thrust on the two unused axes.
    const rattle = player.jetFlight || player.boosting ? 0.12 : 0.035;
    this.flap.rotation.x = this.wear.y * (0.57 + rattle * Math.sin(32 * this.time));
    this.flap.rotation.z = -0.33 * this.wear.y;
    this.jet = 1;
  }

  afterPose(player, dt) {
    this.time += dt;
    this.sync(player);
    if (!player.rig.visible || player.isDying || player.powers.cloak || player.armorAssemblyTimer > 0) return;
    const severity = 1 - smoothstep(player.hp / player.maxHp, 0.1, 0.35);
    if (!severity) return;
    // The animator writes fresh flame scales each step. The same scale drives
    // the GPU plume. Only the damaged port jet stutters, never the motor.
    const leg = player.parts.legL;
    const phase = this.time % 0.94;
    const dip = Math.max(0, 1 - Math.abs(phase - 0.19) / 0.09, 1 - Math.abs(phase - 0.36) / 0.056);
    if (leg.bootFlame.visible) {
      this.jet = 1 - 0.95 * dip * severity;
      leg.bootFlame.scale.y *= this.jet;
      leg.bootOrb.scale.multiplyScalar(this.jet);
    }
    this.sparkDelay -= dt;
    if (this.sparkDelay > 0 || dip < 0.5) return;
    const fx = player.vfx.effects;
    this.sparkDelay = fx.low ? 0.55 : 0.12;
    if (this.jet < 0.8) leg.bootFlame.getWorldPosition(spot);
    else player.parts.armL.shoulder.localToWorld(spot.set(-0.04, 0.015, -0.14));
    spot.sub(player.position).add(player.currPhysicsPos);
    player.vfx.spawnSpark(spot, '#ffad44', 3);
    const puff = fx.emit(SMOKE, spot, 0x494150, 0.08, 0.36, spot, 0.22);
    puff.velocity.y = 0.68;
  }
}
