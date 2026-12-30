import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PerspectiveCamera, Scene, ShaderLib, Vector3 } from 'three';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { CombatManager } from './src/game/enemies.js';
import { ARMOR_PRESETS, SAMURAI_PRESETS } from './src/game/armors.js';
import { loadVanguard } from './src/game/vanguard.js';

const camera = new PerspectiveCamera();
const sound = new Proxy({}, { get: () => () => {} });
const bytes = async name => Uint8Array.from(await readFile(new URL('./public/models/' + name + '.glb', import.meta.url))).buffer;
const variants = {};
for (const { frame } of SAMURAI_PRESETS) variants[frame.design] = await bytes('samurai/' + frame.design);
const asset = await loadVanguard(await bytes('vanguard'), variants);
function pilot() {
  const scene = new Scene(), vfx = new VFXManager(scene);
  const p = new IronManPlayer(scene, vfx, sound, null, asset);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.reset(new Vector3(0, 20, 0));
  p.respawnAnimTimer = 0;
  return p;
}

test('all ten suits retain paint, original finishes and one damage hook across repeated swaps', () => {
  const p = pilot(), clean = pilot();
  const masks = new Set();
  p.takeDamage(p.maxHp * 0.89);
  for (let i = 0; i < 2; i++) for (const suit of [...ARMOR_PRESETS, ...SAMURAI_PRESETS]) {
    p.applyArmor(suit);
    const color = p.materials.primary.color.getHexString();
    assert.equal(color, suit.colors.primary.slice(1).toLowerCase());
    assert.ok(p.damage.wear.z > 1);
    assert.ok(p.parts.flaps[1].pivot.rotation.x > 0.4);
    p.rig.traverseVisible(mesh => {
      if (!p.damage.metals.includes(mesh.material)) return;
      const a = mesh.geometry.attributes;
      if (!mesh.isSkinnedMesh) assert.equal(a.plateXY.count, a.position.count);
    });
    for (const m of p.damage.metals) {
      const shader = { ...ShaderLib.standard, uniforms: {} };
      m.onBeforeCompile(shader);
      assert.equal(shader.fragmentShader.split('uniform vec3 uWear;').length, 2);
      assert.ok(shader.fragmentShader.includes('texture2D(uWearMap'));
      assert.ok(shader.vertexShader.includes('vWearUV = restXY'));
      assert.equal(Boolean(shader.uniforms.uRimStrength), !suit.frame.design);
      assert.equal(shader.uniforms.uWear.value, p.damage.wear);
      masks.add(shader.uniforms.uWearMap.value);
    }
  }
  assert.equal(masks.size, 1);
  assert.equal(clean.damage.wear.lengthSq(), 0);
});

test('parry prevents wear, block uses reduced HP loss, repairs and reset reverse it', () => {
  const p = pilot(), m = new CombatManager(p.scene, p.vfx, sound);
  const strike = () => m.resolveEnemyHit(p, null, p.maxHp * 0.8, p.position, new Vector3(1, 0, 0));
  p.guard.press(p);
  assert.equal(strike(), 'parry');
  p.fixedStep(1 / 60, {}, camera);
  assert.equal(p.damage.wear.lengthSq(), 0);
  assert.equal(strike(), 'block');
  p.fixedStep(1 / 60, {}, camera);
  assert.ok(p.damage.wear.x > 0 && p.damage.wear.y === 0 && p.damage.wear.z === 0);
  p.guard.release();
  p.takeDamage(p.hp - p.maxHp * 0.33);
  const prev = p.damage.wear.y, hp = p.hp;
  m._spawnPickup(p.position.clone());
  m.update(1 / 60, p, new Vector3(), camera, {});
  p.fixedStep(1 / 60, {}, camera);
  assert.equal(p.hp, hp + 18);
  assert.ok(p.damage.wear.y < prev);
  p.stepArmoryIdle(1 / 60);
  assert.equal(p.damage.wear.lengthSq(), 0);
  p.fixedStep(1 / 60, {}, camera);
  assert.ok(p.damage.wear.x > 0);
  p.reset(new Vector3());
  assert.equal(p.damage.wear.lengthSq(), 0);
  assert.equal(p.damage.jet, 1);
  assert.equal(p.parts.flaps[1].pivot.rotation.x, 0);
  assert.equal(p.parts.flaps[1].pivot.rotation.z, 0);
});

test('critical jet drops and recovers without changing speed, steering or the particle pool', () => {
  const p = pilot(), clean = pilot();
  p.hp = p.maxHp * 0.1;
  const fx = p.vfx.effects, size = fx.slots.length;
  let dips = 0, steady = 0;
  for (const player of [p, clean]) {
    player.grounded = false;
    player.jetFlight = true;
  }
  for (let i = 0; i < 120; i++) {
    for (const player of [p, clean]) player.fixedStep(1 / 60, { forward: true }, camera);
    assert.deepEqual(p.velocity, clean.velocity);
    assert.deepEqual(p.currPhysicsPos, clean.currPhysicsPos);
    if (p.damage.jet < 0.4) {
      dips++;
      assert.ok(p.parts.legL.bootFlame.scale.y < p.parts.legR.bootFlame.scale.y * 0.4);
    } else if (p.damage.jet === 1) steady++;
  }
  assert.ok(dips > 0 && steady > dips);
  assert.equal(fx.slots.length, size);
  p.hp = p.maxHp;
  p.fixedStep(1 / 60, {}, camera);
  assert.equal(p.parts.legL.bootFlame.scale.y, p.parts.legR.bootFlame.scale.y);
});

test('critical fault particles respect Low and stop when cloaked', () => {
  const p = pilot(), fx = p.vfx.effects;
  p.hp = 1;
  const counts = [];
  for (const quality of ['high', 'low']) {
    fx.clear();
    p.damage.reset();
    fx.quality = quality;
    for (let i = 0; i < 120; i++) p.damage.afterPose(p, 1 / 60);
    counts.push(fx.cursor);
  }
  assert.ok(counts[0] > counts[1] && counts[1] > 0);
  p.powers.cloak = 2;
  fx.clear();
  for (let i = 0; i < 120; i++) p.damage.afterPose(p, 1 / 60);
  assert.equal(fx.cursor, 0);
});
