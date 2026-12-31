import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from './src/game/physics.js';
import { buildHallOfArmor } from './src/game/hallOfArmor.js';
import { createNexus } from './src/arcCity/nexus.js';

const base = new T.Vector3(0, 0.35, 16);
const scene = new T.Scene();
const hall = buildHallOfArmor(scene, base);
const camera = new T.PerspectiveCamera(58, 16/9, 0.1, 1000);
camera.position.set(1.75, 3.30, 21.264);

test('fresh start clears the pad without moving the inspection origin or bays', () => {
  const [pad, ...bays] = hall.colliders;
  const gap = hall.launchPoint.y - (pad.y + pad.halfHeight);
  assert.ok(gap > 0 && gap < 0.025);
  assert.deepEqual(hall.padWorldPos, base);
  assert.equal(bays.length, 6);
  assert.equal(pad.radius, 4.5);
  assert.equal(hall.launchPoint.x, pad.x);
  assert.equal(hall.launchPoint.z, pad.z);
});

test('the shoulder view and central flight path stay open throughout equip', () => {
  const ray = new T.Raycaster();
  const target = new T.Vector3();
  hall.triggerSwapPulse('#ff5522');
  for (let i = 0; i <= 30; i++) {
    hall.update(1/30, i/30, null, camera);
    scene.updateMatrixWorld(true);
    for (const y of [0.92, 1.65, 2.55]) {
      target.set(0, y, 16);
      ray.far = camera.position.distanceTo(target);
      ray.set(camera.position, target.sub(camera.position).normalize());
      const hits = ray.intersectObject(hall.group).filter(h => h.object.name !== 'Suit scanner');
      assert.equal(hits.length, 0);
    }
  }
  for (const x of [-0.85, 0, 0.85]) {
    ray.set(new T.Vector3(x,1.5,16),new T.Vector3(0,0.32,-1).normalize());
    ray.far = 17;
    assert.equal(ray.intersectObject(hall.group).length, 0);
  }
  const scanner = hall.group.getObjectByName('Suit scanner');
  assert.ok(scanner.position.y < 0.5);
  hall.setInspection(true);
  hall.triggerSwapPulse('#ffa855');
  hall.update(0.4, 1.4, null, camera);
  assert.ok(scanner.position.y < 0.4);
  hall.setInspection(false);
});

test('core tracks shield health with one light and trims detail on Low and at distance', () => {
  const world = new T.Scene();
  const origin = new T.Vector3(0,19.5,-12);
  const core = createNexus(world,origin);
  const mount = world.getObjectByName('Arc Nexus');
  assert.deepEqual(mount.position,origin);
  const lights = mount.children.filter(child => child.isLight);
  assert.equal(lights.length,1);
  const drawables = () => {
    let n = 0;
    mount.traverseVisible(child => { if (child.isMesh) n++; });
    return n;
  };
  core.update(0.1,0.1,1,'high',base);
  const high = drawables();
  assert.equal(lights[0].color.getHex(),0x5ce1ff);
  core.update(0.1,0.2,0,'low',base);
  assert.equal(lights[0].color.getHex(),0xff3b3b);
  assert.ok(drawables() < high);
  core.update(0.1,0.3,1,'high',new T.Vector3(0,300,0));
  assert.ok(drawables() < high);
  core.update(0.1,0.4,1,'high',base);
  assert.equal(drawables(), high);
});

test('the physics capsule settles on the deck and can launch through the centre', async () => {
  await R.init();
  const world = new R.World({x: 0, y: -9.81, z: 0});
  try {
    const pw = new PhysicsWorld(world, new T.Scene(), {}, {});
    pw._buildHallOfArmorColliders(hall);
    pw.createPlayerController(hall.launchPoint, 2.58, 1);
    world.step();
    for (let i = 0; i < 20; i++) {
      pw.moveCharacter(new T.Vector3(0,-0.032,0));
      world.step();
    }
    const feet = pw.getPlayerFeetPosition();
    assert.ok(Math.abs(feet.y - hall.launchPoint.y) < 0.05, 'standing height ' + feet.y);
    for (let i = 0; i < 60; i++) {
      pw.moveCharacter(new T.Vector3(0,0.1,-0.25), false);
      world.step();
    }
    const end = pw.getPlayerFeetPosition();
    assert.ok(end.z < 1.1 && end.y > 6.5);
  } finally {
    world.free();
  }
});
