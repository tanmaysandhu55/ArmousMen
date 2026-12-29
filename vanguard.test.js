import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { ARMOR_PRESETS, cloneArmor } from './src/game/armors.js';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { buildHallOfArmor } from './src/game/hallOfArmor.js';
import { loadVanguard } from './src/game/vanguard.js';
import { vanguardJoints } from './src/game/vanguardJoints.js';

const bytes = await readFile(new URL('./public/models/vanguard.glb', import.meta.url));
const asset = await loadVanguard(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const preset = ARMOR_PRESETS.find((s) => s.frame.silhouette === 'vanguard');
const sound = new Proxy({}, { get: () => () => {} });
function makePlayer(skin) {
  const scene = new T.Scene();
  const player = new IronManPlayer(scene, new VFXManager(scene), sound, null, skin);
  player.applyArmor(preset);
  return player;
}
function visible(root) {
  const meshes = [];
  root.traverseVisible((m) => { if (m.isMesh) meshes.push(m); });
  return meshes;
}

test('Vanguard decodes the full Meshopt rig and uses rigid joint weights at both detail levels', () => {
  const p = makePlayer(asset);
  const meshes = visible(p.rig);
  assert.equal(meshes.length, 5);
  const joints = Object.values(vanguardJoints(p.parts));
  assert.equal(joints.length, 31);
  const used = new Set();
  for (const mesh of meshes) {
    assert.ok(mesh.isSkinnedMesh && mesh.material.isMeshStandardMaterial);
    assert.equal(mesh.skeleton, meshes[0].skeleton);
    assert.ok(mesh.skeleton.bones.every((b, i) => b === joints[i]));
    const a = mesh.geometry.attributes;
    assert.ok(a.normal.array.every(Number.isFinite) && a.uv.array.every(Number.isFinite));
    for (let i = 0; i < a.position.count; i++) {
      used.add(a.skinIndex.getX(i));
      assert.equal(a.skinWeight.getX(i), 1);
    }
  }
  assert.equal(used.size, joints.length);
  const count = () => meshes.reduce((n, m) => n + m.geometry.drawRange.count / 3, 0);
  asset.setQuality('high');
  const high = count();
  asset.setQuality('low');
  assert.ok(count() < high && count() > 0);
  asset.setQuality('medium');
  assert.equal(count(), high);
  asset.setQuality('high');
  assert.ok(high < 16000);
  assert.ok(bytes.length < 600000);
});

test('saved Vanguard colours, bay isolation and repeated suit swaps reuse the same skin', () => {
  const p = makePlayer(asset);
  const hall = buildHallOfArmor(p.scene, new T.Vector3(), asset);
  const bay = hall.group.getObjectByName('Vanguard');
  const skin = p.vanguard.model;
  const visor = skin.getObjectByName('Vanguard_visor').material;
  const tint = visor.color.getHex();
  assert.ok(visor.roughness < p.materials.primary.roughness);
  assert.equal(visor.roughnessMap, null);
  assert.ok(bay.visible && skin.visible);
  assert.equal(skin.children[0].geometry, bay.children[0].geometry);
  assert.notEqual(skin.children[0].skeleton, bay.children[0].skeleton);
  const custom = cloneArmor(preset);
  custom.id = 'custom-preview';
  custom.colors.primary = '#00aa45';
  custom.colors.glow = '#ee33ff';
  const baseline = makePlayer(null);
  const count = p.rig.children.length;
  for (let i = 0; i < 3; i++) {
    for (const suit of ARMOR_PRESETS.slice(1)) {
      p.applyArmor(suit);
      baseline.applyArmor(suit);
      assert.ok(!skin.visible);
      assert.equal(visible(p.rig).length, visible(baseline.rig).length);
      assert.equal(p.materials.primary.roughnessMap, baseline.materials.primary.roughnessMap);
    }
    p.applyArmor(custom);
    assert.equal(p.rig.children.length, count);
    assert.ok(skin.visible);
    assert.equal(skin.children[0].material.color.getHexString(), '00aa45');
    assert.equal(skin.getObjectByName('Vanguard_glow').material.emissive.getHexString(), 'ee33ff');
    assert.equal(visor.color.getHex(), tint);
    assert.equal(bay.children[0].material.color.getHexString(), preset.colors.primary.slice(1));
  }
});

test('flight, visor closure, melee and missile animations preserve the capsule and weapon sockets', () => {
  const p = makePlayer(asset), legacy = makePlayer(null);
  const camera = new T.PerspectiveCamera();
  assert.equal(p.baseRigHeight, legacy.baseRigHeight);
  const capsule = [];
  for (const player of [p, legacy]) {
    player.physics = { rebuildPlayerCapsule: (...args) => capsule.push(args) };
    player.applyArmor(preset, false, true);
    player.physics = null;
    player.reset(new T.Vector3(10, 80, 5));
    player.respawnAnimTimer = 0;
    player.grounded = player.wasGrounded = false;
    player.jetFlight = true;
    player.velocity.set(0, 0, -52);
  }
  assert.deepEqual(capsule[0], capsule[1]);
  const samples = [];
  for (let i = 0; i < 90; i++) {
    for (const player of [p, legacy]) {
      if (i === 35) assert.ok(player.triggerMissiles());
      if (i === 70) assert.ok(player.triggerMelee({}));
      player.fixedStep(1 / 60, { forward: true, boost: i < 35 }, camera, []);
      player.applyInterpolation(1);
      player.root.updateMatrixWorld(true);
    }
    if (!i) assert.ok(p.parts.faceplatePivot.rotation.x < -0.8);
    // The lock has a short intentional overshoot. Inspect the settled pose.
    if (i === Math.ceil(p.visorDropDuration * 60)) {
      assert.ok(Math.abs(p.parts.faceplatePivot.rotation.x) < 0.001 && p.visorLockedEmitted);
    }
    if (i === 32) {
      assert.ok(Math.abs(p.parts.flaps[0].pivot.rotation.y) > 0.2);
      assert.ok(p.parts.nozzles[0].nozzle.rotation.x > p.parts.nozzles[0].baseRotX);
      assert.ok(p.parts.legR.bootFlame.visible);
    }
    assert.deepEqual(p.getMissilePodWorldPositions(), legacy.getMissilePodWorldPositions());
    assert.deepEqual(p.getMuzzleWorldPos(true), legacy.getMuzzleWorldPos(true));
    assert.deepEqual(p.parts.armR.palmGlow.matrixWorld, legacy.parts.armR.palmGlow.matrixWorld);
    const m = p.vanguard.model.children[0];
    m.skeleton.update();
    assert.ok(m.skeleton.boneMatrices.every(Number.isFinite));
    const sample = m.getVertexPosition(0, new T.Vector3());
    assert.ok(Number.isFinite(sample.lengthSq()));
    samples.push(sample);
  }
  assert.ok(samples.some((v) => v.distanceTo(samples[0]) > 0.001));
});
