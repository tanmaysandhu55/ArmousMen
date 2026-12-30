import { frameFlight } from './src/game/flightCamera.js';
import { resolveAirStrike } from './src/game/aerialCombo.js';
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
import { COMBAT } from './src/game/combatConfig.js';

await R.init();
const dt = CHARACTER_PHYSICS_CONFIG.fixedTimestep;

function arena(t, ledge = false) {
  const scene = new Scene(), camera = new PerspectiveCamera(), vfx = new VFXManager(scene);
  const sound = new Proxy({}, { get: () => () => {} });
  const world = new R.World({ x: 0, y: -32, z: 0 });
  t.after(() => world.free());
  const physics = new PhysicsWorld(world, scene, vfx, sound);
  physics._addFixedBox(0, ledge ? -11 : -1, 0, 100, 1, 100);
  if (ledge) physics._addFixedBox(0, -1, 5, 10, 1, 10);
  const p = new IronManPlayer(scene, vfx, sound), pos = new Vector3(0, 0.03, 0);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.initPhysics(physics, pos);
  p.reset(pos);
  p.respawnAnimTimer = 0;
  world.step();
  const { input } = createControls();
  function step(n = 1) {
    for (let i = 0; i < n; i++) {
      vfx.update(dt);
      p.fixedStep(dt, input, camera);
      physics.step(dt);
      p.applyInterpolation(1);
    }
  }
  return { p, step, input, vfx, scene, sound, physics, camera };
}

for (const [side, third, fourth] of [
  ['neutral', 'heavy', 'spin'], ['left', 'sweep', 'cyclone'], ['right', 'rising', 'twin'],
]) {
  test(side + ' combo buffers the third direction, lands four contacts and recovers', t => {
    const { p, input, step, vfx } = arena(t);
    assert.ok(p.triggerMelee(input));
    const order = [], events = [];
    for (let i = 0; i < 115; i++) {
      step();
      for (const e of p.consumeCombatEvents()) {
        order.push(p.meleeMode);
        events.push(e.type);
        const elapsed = p.meleeDuration - p.meleeTimer;
        assert.ok(elapsed >= p.meleeHitAt - 1e-9 && elapsed < p.meleeHitAt + dt);
        assert.ok(p.getMeleeLimbWorldPos(p.meleeMode).distanceTo(e.limbPos) < 1e-5);
        if (p.meleeMode === 'cyclone') {
          assert.ok(e.limbPos.y > p.position.y + 0.9);
          assert.ok(e.limbPos.z < p.position.z - 0.6);
        }
        if (p.meleeMode === 'twin') {
          const arcs = vfx.arcs;
          assert.equal(arcs.length, 2);
          const normal = arc => new Vector3(0, 0, 1).applyQuaternion(arc.outer.mesh.quaternion);
          assert.ok(Math.abs(normal(arcs[0]).dot(normal(arcs[1]))) < 0.2);
        }
        if (order.length === 4) continue;
        if (order.length === 2 && side !== 'neutral') input[side] = true;
        assert.equal(p.triggerMelee(input), false);
        input.left = input.right = false;
      }
    }
    assert.deepEqual(order, ['jab', 'cross', third, fourth]);
    assert.deepEqual(events, ['melee_jab', 'melee_cross', 'melee_heavy', 'melee_spin']);
    assert.ok(p.grounded && !p.aerialSlamActive);
    assert.equal(p.meleeMode, 'none');
    assert.ok(Math.abs(p.parts.pelvisPivot.rotation.y) < 0.1);
  });
}

test('the wheel preserves a queued direction, dodge clears it, and timeout starts a new jab', t => {
  const { p, step, input } = arena(t);
  p.triggerMelee(input);
  step(16);
  p.triggerMelee(input);
  step(9);
  p.triggerMelee({ left: true });
  p.weaponWheelOpen = true;
  step(25);
  assert.equal(p.meleeComboStep, 2);
  p.weaponWheelOpen = false;
  step();
  assert.equal(p.meleeMode, 'sweep');
  step(12);
  p.triggerMelee(input);
  assert.ok(p.triggerDodge(input));
  step(60);
  assert.deepEqual(p.consumeCombatEvents().map(e => e.type), ['melee_jab', 'melee_cross', 'melee_heavy']);
  p.triggerMelee(input);
  step(Math.ceil(COMBAT.comboWindow / dt) + 1);
  p.triggerMelee(input);
  assert.equal(p.meleeMode, 'jab');
});

test('a buffered fourth tap over a ledge finishes the uppercut after its animation ends', t => {
  const { p, step, input } = arena(t, true);
  p.triggerMelee(input);
  step(16);
  p.triggerMelee(input);
  step(18);
  p.triggerMelee(input);
  step(12);
  p.triggerMelee(input);
  step(16);
  assert.equal(p.grounded, false);
  assert.equal(p.meleeMode, 'none');
  step();
  assert.equal(p.meleeMode, 'spin');
});

for (const ledge of [true, false]) {
  test(ledge ? 'dive overrides the uppercut over a ledge' : 'landing cancels a queued dive without a phantom spin', t => {
    const { p, step, input } = arena(t, ledge);
    p.triggerMelee(input);
    step(16);
    p.triggerMelee(input);
    step(18);
    p.triggerMelee(input);
    step(12);
    assert.equal(p.grounded, false);
    p.triggerMelee({ down: true });
    step(50);
    const expected = ['melee_jab', 'melee_cross', 'melee_heavy'];
    if (ledge) expected.push('melee_slam');
    assert.deepEqual(p.consumeCombatEvents().map(e => e.type), expected);
    assert.ok(p.grounded);
  });
}

test('a destroyed target cannot trigger another melee hit or kill', t => {
  const { scene, vfx, sound } = arena(t);
  const combat = new CombatManager(scene, vfx, sound);
  combat.spawnEnemy('scout', new Vector3(0, 1, -3));
  const strike = () => combat.performMeleeStrike(new Vector3(0, 1, 0),
    new Vector3(0, 0, -1), 5.8, 5, 999, 26, '#ffcc00');
  assert.deepEqual(strike(), { hitCount: 1, killedCount: 1 });
  assert.deepEqual(strike(), { hitCount: 0, killedCount: 0 });
});

test('fast taps preserve the selected route without queuing repeat attacks', t => {
  const { p, step } = arena(t);
  for (const input of [{}, {}, { right: true }, {}]) {
    p.triggerMelee(input);
    step(12);
  }
  step(70);
  const hits = p.consumeCombatEvents();
  assert.equal(hits.length, 4);
  assert.deepEqual(hits.slice(-2).map(e => e.label), ['RISING EDGE', 'TWIN FANG']);
  assert.equal(p.meleeBufferedInput, null);
  assert.equal(p.meleeMode, 'none');
});

function airArena(t, type = 'gunship', flying = false) {
  const { p, vfx, scene, sound, camera, physics, input } = arena(t);
  const m = new CombatManager(scene, vfx, sound, physics, p.meteor);
  const origin = new Vector3(0, flying ? 20 : 0.03, 0);
  if (flying) {
    p.teleportTo(origin);
    p.jetFlight = true;
    p.grounded = false;
  }
  const core = new Vector3(100, 12, -65);
  m.spawnEnemy(type, new Vector3(0, origin.y + 4, -9));
  const bot = m.enemies[0];
  bot.targetMode = 'player';
  bot.orbitAngle = 0.42;
  const contacts = [], killed = [];
  const callbacks = { onEnemyKilled: e => killed.push(e), onSpireHit() {} };
  let accumulator = 0;
  function tick(frames = 1, hz = 60) {
    for (let i = 0; i < frames; i++) {
      accumulator += 60 / hz;
      while (accumulator >= 1) {
        accumulator--;
        p.fixedStep(dt, input, camera, m.enemies);
        physics.step(dt);
      }
      for (const ev of p.consumeCombatEvents()) {
        if (!ev.air) continue;
        const damage = COMBAT.melee[ev.type.slice(6)].damage;
        const hit = resolveAirStrike(m, p, ev, damage, '#ffffff');
        if (hit) contacts.push([ev.air.mode, p.currPhysicsPos.y, bot.mesh.position.y]);
      }
      p.applyInterpolation(1);
      m.update(1 / hz, p, core, camera, callbacks);
      vfx.update(1 / hz);
    }
  }
  return { p, m, physics, bot, contacts, killed, tick, input, camera };
}

for (const hz of [30, 60, 120]) {
  for (const flying of [false, true]) {
    test('air chain hits one bot three times at ' + hz + ' Hz from ' + (flying ? 'flight' : 'ground'), t => {
      const { p, m, bot, tick, contacts } = airArena(t, 'gunship', flying);
      const startY = p.position.y;
      assert.ok(p.triggerMelee({ forward: true }, bot));
      tick(hz / 6, hz);
      assert.ok(bot.airMotion);
      m.spawnEnemy('scout', p.position.clone().add(new Vector3(1, 3, -4)));
      const nearer = m.enemies[1];
      p.triggerMelee({}, nearer);
      tick(hz / 3, hz);
      p.triggerMelee({}, nearer);
      tick(hz / 3, hz);
      assert.deepEqual(contacts.map(c => c[0]), ['launch', 'pursuit', 'axe']);
      assert.ok(contacts[1][1] > startY + 4, 'player actually climbed');
      assert.ok(contacts[2][2] > contacts[1][2] + 1, 'second hit lifts the same bot higher');
      assert.equal(nearer.hp, nearer.maxHp);
      assert.equal(bot.hp, bot.maxHp - 36 - 46 - 62);
      assert.equal(p.airCombo, null);
      assert.equal(p.jetFlight, flying);
      tick(hz / 3, hz);
      assert.ok(!bot.airMotion);
      assert.ok(bot.mesh.position.y < contacts[2][2] - 5 && bot.mesh.position.y >= bot.cfg.radius - 0.1);
      assert.equal(contacts.length, 3);
    });
  }
}

test('a lethal cross uses the ordinary kill path and clears buffered kicks', t => {
  const { p, bot, tick, contacts, killed } = airArena(t, 'scout');
  p.triggerMelee({ forward: true }, bot);
  tick(10);
  p.triggerMelee({});
  tick(9);
  p.triggerMelee({});
  tick(45);
  assert.deepEqual(contacts.map(c => c[0]), ['launch', 'pursuit']);
  assert.deepEqual(killed, [bot]);
  assert.equal(p.airCombo, null);
  assert.equal(p.meleeBufferedInput, null);
  assert.equal(p.meleeMode, 'none');
});

test('pursuit stops on interruption and AI resumes after the release window', t => {
  const { p, bot, tick, contacts } = airArena(t);
  p.triggerMelee({ forward: true }, bot);
  tick(11);
  p.triggerMelee({});
  tick(7);
  assert.equal(p.meleeMode, 'pursuit');
  p.triggerDodge({ left: true });
  assert.equal(p.airCombo, null);
  tick(66);
  assert.equal(contacts.length, 1);
  assert.ok(!bot.airMotion && bot.fireTimer < bot.cfg.fireInterval);
});

test('blocked approach cannot start through a wall or deal delayed contact damage', t => {
  const { p, physics, bot, tick, contacts } = airArena(t);
  physics._addFixedBox(0, 6, -2, 10, 6, 0.4);
  physics.world.step();
  assert.equal(p.triggerMelee({ forward: true }, bot), false);
  tick(20);
  assert.equal(contacts.length, 0);
  assert.equal(bot.hp, bot.maxHp);
});

test('a ceiling limits the launch and follow-up checks line of sight again', t => {
  const { p, physics, bot, tick, contacts } = airArena(t);
  physics._addFixedBox(0, 11, -9, 10, 0.5, 4);
  physics.world.step();
  p.triggerMelee({ forward: true }, bot);
  tick(12);
  assert.ok(bot.airMotion);
  const top = 10.5 - bot.cfg.radius;
  assert.ok(bot.airMotion.start + bot.airMotion.travel <= top + 0.01);
  p.triggerMelee({});
  tick(5);
  physics._addFixedBox(0, 6, -6, 10, 6, 0.2);
  physics.world.step();
  tick(18);
  assert.equal(contacts.length, 1);
  assert.ok(bot.mesh.position.y <= top + 0.01);
  assert.equal(p.airCombo, null);
});

test('bosses keep the original melee route', t => {
  const { p, bot } = airArena(t, 'dreadnought');
  p.triggerMelee({ forward: true }, bot);
  assert.equal(p.meleeMode, 'jab');
  assert.ok(!p.airCombo);
});

test('the camera keeps the launched bot and the pilot in view during the chase', t => {
  const { p, physics, bot, camera, tick, input } = airArena(t);
  camera.fov = 58;
  camera.aspect = 16 / 9;
  camera.updateProjectionMatrix();
  camera.position.set(1, 2, 6);
  const lag = new Vector3();
  input.forward = true;
  p.triggerMelee(input, bot);
  for (let i = 0; i < 38; i++) {
    if (i === 19) p.triggerMelee(input, bot);
    tick();
    frameFlight(camera, p, physics, lag, dt, i * dt, 0);
    for (const joint of [p.parts.head, p.parts.legL.foot, p.parts.legR.foot, bot.mesh]) {
      const v = joint.getWorldPosition(new Vector3()).project(camera);
      assert.ok(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) <= 1, 'frame ' + i + ' ' + v.toArray());
    }
  }
});

test('jet flight, direct damage and target removal release a pursuit without firing at a replacement', t => {
  for (const interrupt of ['flight', 'damage', 'remove']) {
    const { p, m, bot, tick, contacts } = airArena(t);
    p.triggerMelee({ forward: true }, bot);
    tick(11);
    p.triggerMelee({});
    tick(7);
    if (interrupt === 'flight') p.toggleJetFlight();
    else if (interrupt === 'damage') p.takeDamage(1);
    else m.clear();
    tick(30);
    assert.equal(p.airCombo, null);
    assert.equal(contacts.length, 1);
  }
});
