import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { IronManPlayer } from './src/game/player.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { CombatManager } from './src/game/enemies.js';
import { VFXManager } from './src/game/vfx.js';
import { PhysicsWorld } from './src/game/physics.js';
import { GRAB } from './src/game/combatConfig.js';
import { resolveAirStrike } from './src/game/aerialCombo.js';

await R.init();

function setup(t) {
  const scene = new Scene(), camera = new PerspectiveCamera(), vfx = new VFXManager(scene);
  const sound = new Proxy({}, { get: () => () => {} });
  const physics = new PhysicsWorld(new R.World({ x: 0, y: -32, z: 0 }), scene, vfx, sound);
  t.after(() => physics.world.free());
  physics._addFixedBox(0, -1, 0, 400, 1, 400);
  const p = new IronManPlayer(scene, vfx, sound);
  const pos = new Vector3(0, 0.03, 0);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.initPhysics(physics, pos);
  p.reset(pos);
  p.respawnAnimTimer = 0;
  physics.world.step();
  const combat = new CombatManager(scene, vfx, sound, physics, p.meteor);
  const kills = [];
  const core = new Vector3(85, 16, -75);
  const callbacks = { onEnemyKilled: e => kills.push(e), onSpireHit() {} };
  function bot(type = 'scout', x = 0, y = 3, z = -9) {
    combat.spawnEnemy(type, new Vector3(x, y, z));
    const e = combat.enemies.at(-1);
    e.targetMode = 'player';
    e.orbitAngle = 0.4;
    e.fireTimer = 10;
    return e;
  }
  function step(n, hz = 60) {
    for (let frame = 0; frame < n; frame++) {
      for (let i = 0; i < 60 / hz; i++) {
        p.fixedStep(1 / 60, {}, camera, combat.enemies);
        physics.step(1 / 60);
      }
      for (const ev of p.consumeCombatEvents()) {
        if (ev.air) resolveAirStrike(combat, p, ev, 36, '#ffff00');
      }
      p.applyInterpolation(1);
      combat.update(1 / hz, p, core, camera, callbacks);
      vfx.update(1 / hz);
    }
  }
  const grab = () => p.grip.start(p, combat, camera);
  return { p, vfx, physics, combat, kills, bot, step, grab };
}

for (const hz of [15, 30, 60]) {
  test('throw at ' + hz + ' Hz hits only the first bot and records both kills once', t => {
    const { p, bot, step, grab, kills } = setup(t);
    const held = bot();
    const first = bot('interceptor', -3, 3, -24);
    const far = bot('scout', -3, 3, -39);
    first.stunTimer = far.stunTimer = 3;
    assert.ok(grab());
    assert.equal(p.grip.target, held);
    step(20);
    assert.ok(held.mesh.position.distanceTo(p.grip.socket) < 0.1);
    p.grip.release(far.mesh.position);
    step(2, hz);
    assert.equal(held.hp, held.maxHp);
    step(hz, hz);
    assert.equal(kills.length, 2);
    assert.ok(kills.includes(first) && kills.includes(held));
    assert.equal(far.hp, far.maxHp);
    assert.equal(p.grip.target, null);
    assert.equal(held.grippedBy, null);
  });
}

test('a quick tap completes the pull and a thin wall stops the bot before the target', t => {
  const { p, physics, bot, step, grab } = setup(t);
  const held = bot('gunship', 0, 5, -9);
  const enemy = bot('scout', -4, 5, -27);
  enemy.stunTimer = 3;
  physics._addFixedBox(0, 6, -15, 15, 6, 0.04);
  physics.world.step();
  assert.ok(grab());
  p.grip.release(enemy.mesh.position);
  step(9);
  assert.ok(held.grippedBy && !held.thrown);
  step(9, 15);
  assert.equal(held.hp, held.maxHp - GRAB.impactDamage);
  assert.equal(enemy.hp, enemy.maxHp);
  assert.ok(held.mesh.position.z > -15);
  assert.ok(!held.grippedBy && !held.thrown);
  assert.ok(!grab(), 'cooldown');
});

test('an unobstructed miss releases back into normal AI without damage', t => {
  const { p, bot, step, grab } = setup(t);
  const held = bot();
  assert.ok(grab());
  p.grip.release(new Vector3(-3, 5, -200));
  step(37);
  assert.ok(held.thrown);
  step(100);
  assert.equal(held.hp, held.maxHp);
  assert.ok(!held.thrown && !held.grippedBy && held.fireTimer < held.cfg.fireInterval);
  assert.equal(p.grip.cooldown, 0);
});

test('bosses, hidden bots, distant bots and bots behind the player cannot be pulled', t => {
  const { physics, grab, bot } = setup(t);
  bot('dreadnought');
  bot('obsidian');
  bot('scout', 0, 3, 5);
  bot('scout', 0, 3, -35);
  assert.equal(grab(), false);
  bot();
  physics._addFixedBox(0, 5, -4, 12, 5, 0.3);
  physics.world.step();
  assert.equal(grab(), false);
});

test('an aerial launch can transition into a grip and cancels the queued pursuit', t => {
  const { p, bot, grab, step } = setup(t);
  const target = bot('gunship', 0, 4, -9);
  p.triggerMelee({ forward: true }, target);
  step(10);
  p.triggerMelee({});
  assert.ok(p.airCombo?.connected);
  assert.ok(grab());
  assert.equal(p.airCombo, null);
  assert.equal(p.meleeBufferedInput, null);
  assert.equal(target.airMotion, null);
  step(24);
  assert.equal(target.hp, target.maxHp - 36);
  assert.equal(p.grip.target, target);
  assert.equal(p.triggerMelee({}), false);
});

test('hold timeout, dodge, death, damage, reset and wave clear always release a bot', t => {
  for (const action of ['timeout', 'dodge', 'death', 'hit', 'reset', 'clear', 'blur']) {
    const { p, combat, bot, grab, step } = setup(t);
    const target = bot();
    assert.ok(grab());
    step(10);
    if (action === 'timeout') step(Math.ceil(60 * GRAB.maxHold));
    if (action === 'dodge') p.triggerDodge({ left: true });
    if (action === 'death') p.startDeathSequence();
    if (action === 'hit') p.takeDamage(1);
    if (action === 'reset') p.reset(new Vector3());
    if (action === 'clear') combat.clear();
    if (action === 'blur') p.grip.drop();
    assert.equal(p.grip.target, null, action);
    assert.ok(!target.grippedBy && !target.thrown, action);
    assert.equal(target.hp, target.maxHp);
  }
});

test('flight holds a bot with bounded tether effects on both graphics presets', t => {
  const { p, combat, bot, grab, step, vfx } = setup(t);
  p.teleportTo(new Vector3(0, 40, 0));
  p.jetFlight = true;
  p.grounded = false;
  const held = bot('interceptor', 0, 42, -8);
  assert.ok(grab());
  step(20);
  p.yaw = 0.75;
  step(15);
  assert.ok(held.mesh.position.distanceTo(p.grip.socket) < 0.1);
  assert.ok(p.jetFlight);
  const counts = [];
  for (const quality of ['high','low']) {
    vfx.effects.quality = quality;
    vfx.effects.present(p, combat, vfx, 1 / 60);
    counts.push(vfx.effects.batch.mesh.geometry.instanceCount);
  }
  assert.ok(counts[0] > counts[1] && counts[0] < 64);
});
