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
  return { p, step, input, vfx, scene, sound };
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
