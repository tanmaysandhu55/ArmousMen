import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Scene, Vector3 } from 'three';
import { PhysicsWorld } from './src/game/physics.js';
import { drive, traffic, sizes, roofs } from './src/arcCity/mobility.js';
import { Batch } from './src/arcCity/geometry.js';
import { buildDowntownStreetscape } from './src/arcCity/streetscape.js';
import { coach, curbParking } from './src/arcCity/mobility.js';
await R.init();
function setup(car, pos) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const pw = new PhysicsWorld(world, new Scene(), {}, {});
  pw._addFixedBox(0, -1, 0, 50, 1, 50);
  pw.createPlayerController(pos, 2, 1);
  pw.syncTraffic([car], pos);
  world.step();
  return pw;
}
test('a walking player cannot pass through a sedan', () => {
  const p = setup({ kind: 0, x: 0, z: 0, heading: 0 }, new Vector3(0, 0.02, -4));
  try {
    for (let i = 0; i < 100; i++) {
      p.moveCharacter(new Vector3(0, -0.032, 0.08));
      p.world.step();
    }
    const z = p.getPlayerFeetPosition().z;
    assert.ok(z < -1.3 && z > -1.7, 'feet z = ' + z);
  } finally {
    p.world.free();
  }
});

test('all seven vehicles block high-speed side entry and support roof landings', () => {
  for (let kind = 0; kind < sizes.length; kind++) {
    const car = { x: 0, z: 0, kind, heading: Math.PI / 2 };
    const pw = setup(car, new Vector3(-5, 0.02, 0));
    try {
      for (let i = 0; i < 8; i++) {
        pw.moveCharacter(new Vector3(2, 0, 0), false);
        pw.world.step();
      }
      assert.ok(pw.getPlayerFeetPosition().x < -1.3, 'side ' + kind);
      pw.setPlayerFeetPosition(new Vector3(0, 8, 0));
      pw.world.step();
      for (let i = 0; i < 20; i++) {
        pw.moveCharacter(new Vector3(0, -0.9, 0), false);
        pw.world.step();
      }
      assert.ok(Math.abs(pw.getPlayerFeetPosition().y - roofs[kind]) < 0.05, 'roof ' + kind);
      car.retired = true;
      pw.syncTraffic([], new Vector3());
      assert.equal(pw.trafficBodies.size, 0);
    } finally {
      pw.world.free();
    }
  }
});
test('driver stops before a stationary player then moves when clear', () => {
  const cars = traffic(1),
    c = cars[0];
  const point = c.path.sample(c.d + 14, {});
  const pos = new Vector3(point.x, 0, point.z);
  for (let i = 0; i < 180; i++) drive(cars, 1 / 60, 1, pos);
  assert.equal(c.v, 0);
  assert.ok(Math.hypot(c.x - pos.x, c.z - pos.z) > c.size / 2 + 0.55);
  pos.y = 12;
  drive(cars, 1 / 60, 1, pos);
  assert.ok(c.v > 0);
});
test('moving colliders follow the vehicle and leave no invisible obstacle', () => {
  const c = { kind: 0, x: 0, z: 0, heading: 0 };
  const p = setup(c, new Vector3(0, 0.02, -4));
  try {
    for (let i = 0; i < 60; i++) {
      c.x += 0.15;
      p.syncTraffic([c], p.getPlayerFeetPosition());
      p.world.step();
    }
    assert.ok(Math.abs(p.trafficBodies.get(c).translation().x - 9) < 0.001);
    for (let i = 0; i < 100; i++) {
      p.moveCharacter(new Vector3(0, -0.032, 0.08));
      p.world.step();
    }
    assert.ok(p.getPlayerFeetPosition().z > 3);
    p.syncTraffic([c], new Vector3(99, 0, 0));
    assert.equal(p.trafficBodies.size, 0);
  } finally {
    p.world.free();
  }
});
test('the built streets contain seven signed stalls and collidable furniture', () => {
  const batches = { steamAnchors: [] };
  for (const k of ['structure', 'roads', 'signs', 'leaves', 'neon', 'facade']) batches[k] = new Batch();
  const shapes = [];
  buildDowntownStreetscape(
    {
      scene: new Scene(),
      solid: (...args) => shapes.push(args),
      light() {},
      contact() {},
      tick: (f) => f(1),
    },
    batches,
    {},
  );
  assert.equal(shapes.filter((s) => s[3] === 4.46).length, 7);
  assert.equal(shapes.filter((s) => s[3] === 3.76).length, 6);
  // The seven market signs sit below 3.1 m. District marquees share this batch.
  const signs = batches.signs.geometry();
  const pos = signs.getAttribute('position');
  let stalls = 0;
  for (const i of signs.index.array) if (pos.getY(i) < 3.1) stalls++;
  assert.equal(stalls, 7 * 6);
  assert.ok(signs.index.count - stalls > 40 * 6);
  signs.dispose();
});
test('parked vehicles use the same collision layer', () => {
  const parked = curbParking();
  const car = parked[0],
    pos = new Vector3(car.x, 0.02, car.z + 8);
  const pw = setup(car, pos);
  try {
    pw.syncTraffic(parked, pos);
    pw.world.step();
    assert.ok(pw.trafficBodies.has(car));
    for (let i = 0; i < 90; i++) {
      pw.moveCharacter(new Vector3(0, 0, -0.12), false);
      pw.world.step();
    }
    assert.ok(pw.getPlayerFeetPosition().z > car.z + 2);
  } finally {
    pw.world.free();
  }
});

test('a moving coach blocks the suit at rail height and leaves the street clear', () => {
  const train = { kind: coach.kind, x: 0, z: 0, heading: 0 };
  const pos = new Vector3(0, 11.45, -4);
  const pw = setup(train, pos);
  try {
    const ray = y => new R.Ray({ x: 0, y, z: -4 }, { x: 0, y: 0, z: 1 });
    assert.equal(pw.world.castRay(ray(2), 8, true), null);
    for (let i = 0; i < 5; i++) {
      pw.moveCharacter(new Vector3(0, 0, 1.6), false);
      pw.world.step();
    }
    assert.ok(pw.getPlayerFeetPosition().z < -coach.halfWidth);
    train.x = 15;
    pw.syncTraffic([train], pos);
    pw.world.step();
    assert.equal(pw.world.castRay(ray(13.9), 8, true), null);
  } finally {
    pw.world.free();
  }
});
