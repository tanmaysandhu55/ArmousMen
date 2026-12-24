import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { IronManPlayer } from './src/game/player.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { PhysicsWorld, CHARACTER_PHYSICS_CONFIG } from './src/game/physics.js';
import { CombatManager } from './src/game/enemies.js';
import { createControls } from './src/game/controls.js';
import { VFXManager } from './src/game/vfx.js';
import { METEOR } from './src/game/combatConfig.js';
await R.init();
const dt = CHARACTER_PHYSICS_CONFIG.fixedTimestep;
function setup(y = 0.03) {
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    vfx = new VFXManager(scene);
  const calls = [];
  const sound = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) => {
          calls.push([name, ...args]);
        },
    },
  );
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const physics = new PhysicsWorld(world, scene, vfx, sound);
  physics._addFixedBox(0, -1, 0, 500, 1, 500);
  const p = new IronManPlayer(scene, vfx, sound),
    pos = new Vector3(0, y, 0);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.initPhysics(physics, pos);
  p.reset(pos);
  p.respawnAnimTimer = 0;
  world.step();
  const m = new CombatManager(scene, vfx, sound, physics, p.meteor);
  const { input } = createControls();
  function tick(enemies = m.enemies) {
    p.fixedStep(dt, input, camera, enemies);
    physics.step(dt);
    p.applyInterpolation(1);
  }
  function start() {
    p.meteor.gain(METEOR.capacity);
    assert.ok(p.meteor.start(p));
  }
  return { p, m, vfx, physics, world, input, tick, start, calls, camera };
}
function until(t, predicate) {
  for (let i = 0; i < 360; i++) {
    if (predicate()) return i;
    t.tick();
  }
  assert.fail('Unexpected Meteor phase: ' + t.p.meteor.phase);
}

test('only live hits and successful parries charge the meter, with no overfill', () => {
  const { p, m, world } = setup();
  try {
    assert.equal(p.meteor.start(p), false);
    const dir = new Vector3(0, 0, -1);
    m.spawnEnemy('scout', new Vector3(0, 1, -10));
    const e = m.enemies[0];
    const origin = new Vector3(0, 1, 0);
    m.fireUnibeam(origin, new Vector3(1, 0, 0), '#ffffff', 1);
    assert.equal(p.meteor.charge, 0);
    m.fireUnibeam(origin, dir, '#ffffff', 1);
    assert.equal(p.meteor.charge, METEOR.perHit);
    m.performMeleeStrike(origin, dir, 8, 8, 1, 2, '#ffffff');
    assert.equal(p.meteor.charge, 2 * METEOR.perHit);
    p.guard.press(p);
    assert.equal(m.resolveEnemyHit(p, e, 5, origin, dir), 'parry');
    assert.equal(m.resolveEnemyHit(p, e, 5, origin, dir), 'block');
    assert.equal(p.meteor.charge, 2 * METEOR.perHit + METEOR.perParry);
    e.hp = 0;
    m.damageEnemy(e, 100, origin, '#ffffff');
    assert.equal(p.meteor.charge, 2 * METEOR.perHit + METEOR.perParry);
    p.meteor.gain(999);
    assert.equal(p.meteor.charge, METEOR.capacity);
    assert.equal(p.meteor.start(p), false);
    p.guard.liftKey();
    assert.ok(p.meteor.start(p));
    assert.equal(p.meteor.charge, 0);
  } finally {
    world.free();
  }
});

test('apex locks once, stays fixed after aim changes, then hits once on physical contact', () => {
  const t = setup();
  const { p, m, world, start, input, calls, vfx, tick } = t;
  try {
    m.spawnEnemy('scout', new Vector3(2, 7, -24));
    m.spawnEnemy('scout', new Vector3(0, 7, 12));
    start();
    assert.equal(p.triggerMelee(input), false);
    assert.equal(p.triggerDodge(input), false);
    assert.equal(p.triggerUnibeam(), false);
    assert.equal(p.triggerMissiles(), false);
    p.toggleJetFlight();
    p.onSpacePressed();
    p.guard.press(p);
    assert.equal(p.guard.active, false);
    p.guard.liftKey();
    assert.equal(p.meteor.start(p), false);
    until(t, () => p.meteor.phase === 'lock');
    assert.ok(p.position.y > 20);
    const target = p.meteor.target.clone();
    assert.equal(target.x, 2);
    assert.equal(target.z, -24);
    m.enemies[0].mesh.position.set(-12, 5, 4);
    p.yaw = 1.1;
    input.boost = true;
    input.forward = true;
    until(t, () => p.meteor.phase === 'dive');
    assert.deepEqual(p.meteor.target, target);
    assert.equal(p.combatEvents.length, 0);
    assert.equal(vfx.cracks.length, 0);
    assert.ok(!calls.some(([name]) => name === 'playExplosion'));
    until(t, () => !p.meteor.phase);
    assert.ok(p.grounded && !p.jetFlight);
    assert.equal(p.hp, p.maxHp);
    assert.ok(p.cameraShake >= METEOR.shake);
    assert.equal(vfx.cracks.length, 2);
    assert.equal(calls.filter(([name]) => name === 'playExplosion').length, 1);
    const events = p.consumeCombatEvents();
    assert.deepEqual(
      events.map((e) => e.type),
      ['meteor'],
    );
    assert.ok(events[0].origin.distanceTo(target) < 0.15);
    assert.equal(p.meteor.cooldown, METEOR.cooldown);
    p.meteor.gain(METEOR.capacity);
    assert.equal(p.meteor.start(p), false);
    for (let i = 0; i < 10; i++) tick();
    assert.equal(p.consumeCombatEvents().length, 0);
    p.meteor.advance(METEOR.cooldown);
    assert.ok(p.meteor.ready);
  } finally {
    world.free();
  }
});

test('shockwave expands over time, hits each target once and cannot charge itself', () => {
  for (const fps of [30, 60, 144]) {
    const { world, p, m, vfx, camera } = setup();
    try {
      for (const x of [3, 21, 60]) {
        m.spawnEnemy('gunship', new Vector3(x, 2, 0), 10);
        m.enemies.at(-1).stunTimer = 2;
      }
      const [close, far, out] = m.enemies;
      const core = new Vector3(100, 100, 100);
      const frame = () => {
        vfx.update(1 / fps);
        m.update(1 / fps, p, core, camera, {});
      };
      m.startShockwave(new Vector3(), '#ffee55');
      assert.equal(vfx.cracks.length, 2);
      frame();
      assert.equal(close.hp, close.maxHp - METEOR.damage);
      assert.equal(far.hp, far.maxHp);
      for (let i = 0; i < fps; i++) frame();
      assert.equal(close.hp, close.maxHp - METEOR.damage);
      assert.equal(far.hp, far.maxHp - METEOR.damage);
      assert.equal(out.hp, out.maxHp);
      assert.equal(p.meteor.charge, 0);
      assert.equal(m.shockwave, null);
      m.startShockwave(new Vector3(), '#fff');
      m.clear();
      assert.equal(m.shockwave, null);
    } finally {
      world.free();
    }
  }
});

test('street, rooftop, wall, and maximum flight height produce grounded impacts without self damage', () => {
  for (const stage of ['street', 'roof', 'wall', 'sky']) {
    const t = setup(stage === 'sky' ? 255 : 0.03);
    const { p, world, physics, start } = t;
    try {
      if (stage === 'roof') physics._addFixedBox(0, 4, -18, 6, 4, 6);
      if (stage === 'wall') physics._addFixedBox(0, 32, -11, 5, 32, 1);
      if (stage === 'sky') {
        p.jetFlight = true;
        p.grounded = false;
      }
      world.step();
      start();
      until(t, () => !p.meteor.phase);
      assert.equal(p.hp, p.maxHp);
      assert.ok(p.grounded);
      assert.ok(p.position.distanceTo(p.meteor.target) < 0.15);
      assert.ok(Math.abs(p.position.y - (stage === 'roof' ? 8 : 0)) < 0.15);
      if (stage === 'wall') assert.ok(p.position.z > -10);
      assert.deepEqual(
        p.consumeCombatEvents().map((e) => e.type),
        ['meteor'],
      );
    } finally {
      world.free();
    }
  }
});

test('low ceilings keep the full charge and allow a retry', () => {
  const { world, p, physics } = setup();
  try {
    physics._addFixedBox(0, 5, 0, 12, 1, 12);
    world.step();
    p.meteor.gain(METEOR.capacity);
    assert.equal(p.meteor.start(p), false);
    assert.equal(p.meteor.ready, true);
    assert.ok(p.meteor.blocked > 0);
    p.teleportTo(new Vector3(30, 0.03, 0));
    world.step();
    assert.equal(p.meteor.start(p), true);
  } finally {
    world.free();
  }
});

test('armory round trip saves the lock, target mesh is reused and death cancels the move', () => {
  const t = setup();
  const { p, start, vfx, world } = t;
  try {
    start();
    until(t, () => p.meteor.phase === 'lock');
    const at = p.position.clone(),
      lock = p.meteor.target.clone();
    p.teleportTo(new Vector3());
    p.teleportTo(at);
    assert.deepEqual(p.meteor.target, lock);
    vfx.showSlamTarget(lock, '#ffffff', 1);
    const marker = vfx.slamTarget;
    vfx.showSlamTarget(null);
    assert.equal(marker.visible, false);
    vfx.showSlamTarget(lock, '#fffaaa', 0.2);
    assert.equal(marker, vfx.slamTarget);
    vfx.clear();
    assert.equal(marker.visible, false);
    until(t, () => p.meteor.phase === 'dive');
    p.startDeathSequence();
    assert.equal(p.meteor.phase, null);
    assert.equal(p.consumeCombatEvents().length, 0);
    p.reset(new Vector3());
    assert.equal(p.meteor.cooldown, 0);
    assert.equal(p.meteor.charge, 0);
  } finally {
    world.free();
  }
});

test('ordinary V aerial slam still uses its own event with no Meteor charge required', () => {
  const t = setup(10);
  const { p, input, world } = t;
  try {
    p.grounded = false;
    p.wasGrounded = false;
    assert.ok(p.triggerMelee(input));
    until(t, () => p.grounded);
    assert.deepEqual(
      p.consumeCombatEvents().map((e) => e.type),
      ['melee_slam'],
    );
    assert.equal(p.meteor.cooldown, 0);
  } finally {
    world.free();
  }
});
