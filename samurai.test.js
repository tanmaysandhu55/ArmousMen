import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { ARMOR_PRESETS, SAMURAI_PRESETS, cloneArmor, loadCustomArmors, saveCustomArmors } from './src/game/armors.js';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { buildHallOfArmor } from './src/game/hallOfArmor.js';
import { loadVanguard } from './src/game/vanguard.js';

const bytes = async path => Uint8Array.from(await readFile(new URL('./public/models/' + path + '.glb', import.meta.url))).buffer;
const variants = {};
for (const { frame } of SAMURAI_PRESETS) variants[frame.design] = await bytes('samurai/' + frame.design);
const asset = await loadVanguard(await bytes('vanguard'), variants);
const original = ARMOR_PRESETS[0];
const sound = new Proxy({}, { get: () => () => {} });
function makePlayer() {
  const scene = new T.Scene();
  return new IronManPlayer(scene, new VFXManager(scene), sound, null, asset);
}
function meshes(player) {
  const visible = [];
  player.rig.traverseVisible(o => { if (o.isMesh) visible.push(o); });
  return visible;
}

test('samurai skins share geometry with their bay, restoring Vanguard and standard finishes on exit', () => {
  const p = makePlayer();
  const hall = buildHallOfArmor(p.scene, new T.Vector3(), asset);
  const colliders = structuredClone(hall.colliders);
  const standard = p.materials.primary.roughnessMap;
  const { model } = p.vanguard;
  const originalGeo = model.children[0].geometry;
  const skeleton = model.children[0].skeleton;
  const initial = p.rig.children.length;
  p.applyArmor(original);
  const brushed = p.materials.primary.roughnessMap;
  const geometries = new Set();
  assert.equal(SAMURAI_PRESETS.length, 4);
  for (const tier of ['high', 'low', 'medium']) {
    asset.setQuality(tier);
    for (const suit of SAMURAI_PRESETS) {
      p.applyArmor(suit, true);
      for (let frame = 0; frame < 90; frame++) p.stepArmoryIdle(1/60);
      assert.equal(p.armorAssemblyTimer, 0);
      assert.ok(p.parts.armL.shoulder.rotation.z < -0.14);
      hall.displayArmor(suit);
      hall.update(1/60, 1, suit.id);
      const bay = hall.group.getObjectByName(suit.frame.design);
      const visible = meshes(p);
      assert.equal(visible.length, 5);
      assert.ok(visible.every(m => m.skeleton === skeleton));
      assert.ok(visible.every(m => m.name.startsWith(suit.frame.design + '_')));
      assert.equal(bay.children[0].geometry, visible[0].geometry);
      const shoulder = skeleton.bones.indexOf(p.parts.armL.shoulder);
      assert.equal(bay.children[0].skeleton.bones[shoulder].rotation.z, p.parts.armL.shoulder.rotation.z);
      assert.notEqual(bay.children[0].skeleton, skeleton);
      assert.equal(p.rig.children.length, initial);
      assert.equal(p.rig.userData.shadowVariant, suit.frame.design.toLowerCase());
      const count = visible.reduce((n, m) => n + m.geometry.drawRange.count / 3, 0);
      assert.ok(tier === 'low' ? count > 0 && count < 25000 : count > 30000 && count < 50000);
      assert.ok(p.materials.primary.vertexColors && p.materials.primary.bumpMap?.isTexture);
      geometries.add(visible[0].geometry);
    }
    p.applyArmor(original);
    hall.displayArmor(original);
    assert.equal(model.children[0].geometry, originalGeo);
    assert.equal(hall.group.getObjectByName('Vanguard').children[0].geometry, originalGeo);
    assert.equal(p.materials.primary.roughnessMap, brushed);
    assert.equal(p.materials.primary.bumpMap, null);
    assert.equal(p.materials.primary.vertexColors, false);
    p.applyArmor(ARMOR_PRESETS[1]);
    assert.equal(model.visible, false);
    assert.equal(p.materials.primary.roughnessMap, standard);
  }
  assert.equal(geometries.size, 4);
  assert.deepEqual(hall.colliders, colliders);
});

test('saved custom samurai paint survives a new ID and re-equipping', t => {
  const stored = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (k,v) => stored.set(k,v), getItem: k => stored.get(k),
  } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  const p = makePlayer();
  const custom = cloneArmor(SAMURAI_PRESETS[1]);
  custom.id = 'custom-123';
  custom.colors.primary = '#00bbcd';
  custom.colors.glow = '#99aa55';
  saveCustomArmors([custom]);
  const [loaded] = loadCustomArmors();
  p.applyArmor(loaded);
  assert.equal(p.vanguard.model.name, 'Oni');
  assert.equal(p.materials.primary.color.getHexString(), '00bbcd');
  assert.equal(p.materials.glow.emissive.getHexString(), '99aa55');
  p.applyArmor(SAMURAI_PRESETS[1]);
  assert.equal(p.materials.primary.color.getHexString(), SAMURAI_PRESETS[1].colors.primary.slice(1));
});

test('samurai flight, melee and missiles keep Vanguard stats, capsule and weapon sockets', () => {
  const camera = new T.PerspectiveCamera();
  for (const suit of SAMURAI_PRESETS) {
    const p = makePlayer(), reference = makePlayer();
    assert.deepEqual(suit.stats, original.stats);
    const sizes = [];
    for (const player of [p, reference]) {
      player.physics = { rebuildPlayerCapsule: (...args) => sizes.push(args) };
      player.applyArmor(player === p ? suit : original, false, true);
      player.physics = null;
      player.reset(new T.Vector3(3, 90, 8));
      player.respawnAnimTimer = 0;
      player.grounded = player.wasGrounded = false;
      player.jetFlight = true;
      player.velocity.set(0, 0, -52);
    }
    assert.deepEqual(sizes[0], sizes[1]);
    for (let i = 0; i < 90; i++) {
      for (const player of [p, reference]) {
        if (i === 35) assert.ok(player.triggerMissiles());
        if (i === 70) assert.ok(player.triggerMelee({}));
        player.fixedStep(1/60, { forward: true, boost: i < 35 }, camera, []);
        player.applyInterpolation(1);
        player.root.updateMatrixWorld(true);
      }
      assert.deepEqual(p.getMissilePodWorldPositions(), reference.getMissilePodWorldPositions());
      assert.deepEqual(p.getMuzzleWorldPos(true), reference.getMuzzleWorldPos(true));
      assert.deepEqual(p.position, reference.position);
      const rig = p.vanguard.model.children[0].skeleton;
      rig.update();
      assert.ok(rig.boneMatrices.every(Number.isFinite));
    }
    assert.ok(p.visorLockedEmitted);
  }
});
