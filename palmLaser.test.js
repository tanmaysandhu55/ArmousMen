import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { CombatManager } from './src/game/enemies.js';
import { PhysicsWorld } from './src/game/physics.js';
import { VFXManager } from './src/game/vfx.js';

function setup(world) {
  const scene = new T.Scene(),
    vfx = new VFXManager(scene),
    fx = new Proxy({}, { get: () => () => {} });
  const stage = {};
  const combat = new CombatManager(
    scene,
    vfx,
    fx,
    world ? new PhysicsWorld(world, scene, vfx, fx) : null,
    null,
    stage,
  );
  const camera = new T.PerspectiveCamera();
  const tick = (dt) =>
    combat.update(dt, { position: new T.Vector3(100, 0, 0) }, new T.Vector3(90, 0, 0), camera, fx);
  return { combat, laser: combat.palmLaser, stage, tick };
}

test('palm tracks the firing hand while the original projectile resolves the first hit during charge', () => {
  const { combat, laser, tick } = setup();
  const palm = new T.Object3D();
  combat.spawnEnemy('scout', new T.Vector3(10, 0, 0));
  const enemy = combat.enemies[0];
  combat.fireRepulsor(new T.Vector3(), new T.Vector3(1, 0, 0), '#ffd166', 10, false, palm);
  palm.position.y = 1.5;
  tick(0.05);
  assert.equal(enemy.hp, 35);
  assert.equal(combat.playerProjectiles.length, 0);
  const { startPoint, endPoint } = laser.batch.beams.data;
  assert.equal(startPoint.getY(0), 1.5);
  assert.ok(Math.abs(endPoint.getX(0) - (10 - enemy.cfg.radius - 1.15)) < 1e-5);
  assert.ok(laser.muzzle.intensity > 0 && laser.impact.intensity > 0);
  assert.ok(laser.batch.dots >= 20);
  tick(0.2);
  assert.equal(laser.muzzle.intensity, 0);
});

test('ground clips only light, sparks bounce and scorch fades out', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    world.createCollider(R.ColliderDesc.cuboid(10, 1, 10).setTranslation(0, -1, 0));
    world.createCollider(R.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, 2, 0).setSensor(true));
    world.step();
    const { combat, laser, tick } = setup(world);
    combat.fireRepulsor(new T.Vector3(0, 4, 0), new T.Vector3(0, -1, 0), '#abcdef', 10);
    const shot = combat.playerProjectiles[0],
      s = shot.laser;
    tick(0.025);
    assert.ok(shot.mesh.position.y < 0);
    assert.equal(combat.playerProjectiles.length, 1);
    assert.ok(Math.abs(s.end.y) < 1e-5);
    assert.ok(s.stamp.visible);
    const spark = s.sparks[0];
    let bounced = false;
    for (let i = 0; i < 30; i++) {
      const previous = spark.vel.y;
      tick(1 / 60);
      assert.ok(spark.pos.y >= -1e-5);
      if (previous < 0 && spark.vel.y > 0) bounced = true;
    }
    assert.ok(bounced);
    for (let i = 0; i < 100; i++) tick(1 / 60);
    assert.ok(!s.active && !s.stamp.visible);
    assert.equal(laser.impact.intensity, 0);
  } finally {
    world.free();
  }
});

test('sustained alternating fire reuses buffers and clears both lights and all hand references on restart', () => {
  const { combat, laser, tick, stage } = setup();
  const palms = [new T.Object3D(), new T.Object3D()];
  const count = laser.group.children.length,
    buffer = laser.batch.sparks.data.centerPoint;
  for (let i = 0; i < 240; i++) {
    if (i % 6 === 0)
      combat.fireRepulsor(
        new T.Vector3(),
        new T.Vector3(1, 0, 0),
        '#55ccff',
        10,
        false,
        palms[(i / 6) % 2],
      );
    tick(1 / 60);
    assert.ok(laser.batch.dots <= buffer.count);
    assert.equal(laser.batch.lines, combat.playerProjectiles.length);
  }
  assert.equal(laser.group.children.length, count);
  assert.equal(laser.batch.sparks.data.centerPoint, buffer);
  combat.clear();
  assert.equal(stage.palmLights.length, 2);
  assert.ok(stage.palmLights.every((l) => l.intensity === 0));
  assert.ok(laser.slots.every((s) => !s.active && !s.shot && !s.target && !s.anchor));
  assert.equal(laser.batch.dots + laser.batch.lines, 0);
});

test('a wall clips the beam without intercepting damage or changing boost callbacks', () => {
  const { combat, laser } = setup();
  combat.physics = {
    palmSurface: () => ({ timeOfImpact: 4, normal: new T.Vector3(-1, 0, 0) }),
  };
  combat.spawnEnemy('scout', new T.Vector3(10, 0, 0));
  combat.fireRepulsor(new T.Vector3(), new T.Vector3(1, 0, 0), '#55ccff', 17, true);
  const hits = [];
  combat.update(
    0.05,
    { position: new T.Vector3(100, 0, 0) },
    new T.Vector3(90, 0, 0),
    new T.PerspectiveCamera(),
    { onBoostHit: (color) => hits.push(color) },
  );
  assert.equal(laser.batch.beams.data.endPoint.getX(0), 4);
  assert.equal(combat.enemies[0].hp, 28);
  assert.deepEqual(hits, ['#55ccff']);
  assert.equal(combat.playerProjectiles.length, 0);
});
