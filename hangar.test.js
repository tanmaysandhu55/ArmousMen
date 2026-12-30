import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { ARMOR_PRESETS, SAMURAI_PRESETS, cloneArmor } from './src/game/armors.js';
import { SUIT_POWERS, powerKey } from './src/game/combatConfig.js';
import { createHangar, frameHangar, powerDetails } from './src/game/hangar.js';
import { ASSEMBLY_TIME } from './src/game/plateAssembly.js';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { loadVanguard } from './src/game/vanguard.js';

const suits = [...ARMOR_PRESETS, ...SAMURAI_PRESETS];
const bytes = async name => Uint8Array.from(await readFile(new URL('./public/models/' + name + '.glb', import.meta.url))).buffer;
const variants = {};
for (const { frame } of SAMURAI_PRESETS) variants[frame.design] = await bytes('samurai/' + frame.design);
const asset = await loadVanguard(await bytes('vanguard'), variants);
function player() {
  const scene = new T.Scene();
  const sound = { locks: 0, playEquip() { this.locks++; }, ensureContext() {} };
  const p = new IronManPlayer(scene, new VFXManager(scene), sound, null, asset);
  p.applyArmor(suits[0]);
  p.reset(new T.Vector3(0, 0.35, 16));
  return p;
}

test('hangar power text and timings follow the actual design, including saved colour variants', () => {
  const descriptions = new Set();
  for (const suit of suits) {
    const saved = cloneArmor(suit);
    saved.id = 'custom-100';
    const { description, ...power } = powerDetails(saved);
    assert.deepEqual(power, SUIT_POWERS[powerKey(suit)]);
    assert.ok(description.length && !description.includes('undefined'));
    descriptions.add(description);
  }
  assert.equal(descriptions.size, 10);
});

test('all designs assemble without shrinking the skeleton, changing the collider or leaking bones', () => {
  const p = player();
  const meshes = p.vanguard.model.children;
  const base = meshes[0].skeleton;
  const count = () => { let n = 0; p.rig.traverse(() => n++); return n; };
  const original = count();
  const height = p.baseRigHeight;
  for (const suit of suits) {
    p.applyArmor(suit);
    const chestPlate = p.parts.chest.children.find(o => o.material === p.materials.primary);
    const rest = chestPlate.position.clone();
    const anchor = p.parts.chest.position.clone();
    p.startArmorAssembly();
    p.stepArmoryIdle(0.1);
    assert.deepEqual(p.parts.chest.position, anchor);
    assert.equal(p.parts.head.scale.x, 1);
    assert.equal(p.baseRigHeight, height);
    assert.equal(meshes[2].skeleton, base);
    if (p.vanguard.model.visible) {
      assert.notEqual(meshes[0].skeleton, base);
      assert.ok(meshes[0].skeleton.bones[2].position.z > 0.5);
    } else {
      assert.ok(chestPlate.position.distanceTo(rest) > 0.5);
    }
    assert.ok(p.parts.faceplatePivot.rotation.x < -0.5);
    p.startArmorAssembly();
    for (let i = 0; i < 90; i++) p.stepArmoryIdle(1/60);
    assert.equal(p.armorAssemblyTimer, 0);
    assert.ok(Math.abs(p.parts.faceplatePivot.rotation.x) < 1e-6);
    assert.deepEqual(chestPlate.position, rest);
    assert.ok(meshes.every(m => m.skeleton === base));
    assert.equal(count(), original);
  }
  assert.equal(p.sound.locks, suits.length);
});

test('preview camera keeps the armour inside its panel during assembly and rotation', () => {
  const p = player();
  const cam = new T.PerspectiveCamera();
  const point = new T.Vector3();
  p.rig.position.y = 0.39;
  for (const suit of suits) {
    p.applyArmor(suit, true);
    p.rig.rotation.y = -0.32;
    for (const step of [1, 35, 23, 7, 5, 6, 5, 8, 1, 1, 1]) {
      for (let i = 0; i < step; i++) p.stepArmoryIdle(1/60);
      p.rig.rotation.y += step === 1 && !p.armorAssemblyTimer ? Math.PI / 2 : 0;
      p.root.updateMatrixWorld(true);
      const remaining = p.armorAssemblyTimer / ASSEMBLY_TIME;
      for (const [w, h, left, top, width, height] of [
        [1366, 768, 303, 77, 678, 619], [800, 800, 228, 80, 246, 660], [390, 844, 8, 117, 374, 335],
      ]) {
        frameHangar(cam, p.position, w, h, {left, top, width, height}, remaining, p.rig.scale.x);
        cam.updateMatrixWorld();
        const box = new T.Box3();
        p.rig.traverseVisible(o => {
          if (!o.isMesh || (!o.isSkinnedMesh && !o.material.isMeshStandardMaterial)) return;
          for (let i = 0; i < o.geometry.attributes.position.count; i += 5) {
            o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld).project(cam);
            point.set((point.x + 1) * w / 2 - left, (1 - point.y) * h / 2 - top, 0);
            box.expandByPoint(point);
          }
        });
        assert.ok(box.min.x > 0 && box.min.y > 0 && box.max.x < width && box.max.y < height,
          JSON.stringify({ suit: suit.name, remaining, width, height, box }));
      }
    }
    p.rig.rotation.y = 0;
  }
});

test('drag, replay, interrupt and resume restore the camera, player and skeleton', () => {
  const p = player(), cam = new T.PerspectiveCamera();
  const controls = new Map();
  const rig = p.vanguard.model;
  const frame = rig.children[0].skeleton;
  const hall = { setInspection(on) { this.active = on; }, triggerSwapPulse() {} };
  const get = id => {
    if (!controls.has(id)) controls.set(id, {
      addEventListener(type, listener) { this[type] = listener; },
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 220, top: 75, width: 560, height: 550 }),
    });
    return controls.get(id);
  };
  Object.assign(globalThis, {
    document: { getElementById: get }, window: { matchMedia: () => ({ matches: false }) },
    ResizeObserver: class { observe() {} }, innerWidth: 1200, innerHeight: 720,
  });
  try {
    p.applyArmor(SAMURAI_PRESETS[2]);
    const hangar = createHangar(p, cam, hall, p.sound);
    const initial = p.position.clone();
    hangar.show();
    hangar.update(1/60);
    const yaw = p.rig.rotation.y;
    hangar.update(1/60);
    assert.ok(p.rig.rotation.y > yaw);
    const view = get('model-view');
    view.pointerdown({ button: 0, pointerId: 1, isPrimary: true, clientX: 100 });
    view.pointermove({ pointerId: 1, clientX: 200 });
    view.lostpointercapture();
    hangar.update(1/60);
    assert.ok(p.rig.rotation.y > yaw + 1);
    get('replay').click();
    hangar.update(1/60);
    assert.notEqual(rig.children[0].skeleton, frame);
    assert.equal(cam.view.enabled, true);
    hangar.hide();
    assert.equal(p.rig.position.y, 0);
    assert.equal(p.parts.legL.leg.rotation.z, 0);
    assert.deepEqual(p.position, initial);
    assert.equal(hall.active, false);
    assert.equal(p.armorAssemblyTimer, 0);
    assert.equal(rig.children[0].skeleton, frame);
    assert.equal(cam.view.enabled, false);
  } finally {
    for (const key of ['window','document','ResizeObserver','innerWidth','innerHeight']) delete globalThis[key];
  }
});
