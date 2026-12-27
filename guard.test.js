import { STREAK } from './src/game/combatBatch.js';
import { VFXManager } from './src/game/vfx.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { IronManPlayer } from './src/game/player.js';
import { CombatManager } from './src/game/enemies.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { GUARD, COMBAT } from './src/game/combatConfig.js';
import { createControls } from './src/game/controls.js';

const dt = 1 / 60;
const core = new Vector3(100, 10, 0);
const noop = () => {};
function setup() {
  const camera = new PerspectiveCamera(),
    scene = new Scene(),
    effects = new VFXManager(scene);
  const sound = new Proxy({}, { get: () => noop });
  const p = new IronManPlayer(scene, effects, sound);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.reset(new Vector3());
  p.respawnAnimTimer = 0;
  const m = new CombatManager(scene, effects, sound);
  const { input } = createControls();
  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      effects.update(dt);
      p.fixedStep(dt, input, camera);
      p.applyInterpolation(1);
      m.update(dt, p, core, camera, { onSpireHit: noop });
    }
  }
  function enemy() {
    m.spawnEnemy('scout', new Vector3(15, 5, 0));
    return m.enemies.at(-1);
  }
  function bolt(e, seconds, damage = 12) {
    m._fireEnemyBolt(e, p.position);
    const b = m.enemyProjectiles.at(-1);
    b.mesh.position.copy(p.position).add(new Vector3(-2.2 - seconds * 78, 1.3, 0));
    b.vel.set(78, 0, 0);
    b.damage = damage;
  }
  return { p, m, camera, effects, tick, input, enemy, bolt };
}

test('holding G raises both arms, drains arc power, blocks once the parry window closes and releases cleanly', () => {
  const { p, m, enemy, bolt, tick, input } = setup();
  p.guard.press(p);
  tick(60);
  assert.ok(Math.abs(p.energy - (100 - GUARD.energyPerSecond)) < 1e-6);
  assert.ok(p.parts.armL.elbow.rotation.x < -1.5 && p.parts.armR.elbow.rotation.x < -1.5);
  assert.equal(p.triggerMelee(input), false);
  assert.equal(p.triggerMissiles(), false);
  assert.equal(p.triggerUnibeam(), false);
  const e = enemy();
  bolt(e, 0.005);
  tick();
  assert.equal(p.hp, p.maxHp - 12 * (1 - GUARD.damageReduction));
  assert.equal(e.stunTimer, 0);
  assert.equal(p.stumbleTimer, 0);
  assert.equal(m.enemyProjectiles.length, 0);
  p.guard.liftKey();
  const energy = p.energy;
  tick();
  assert.ok(p.energy > energy);
  bolt(e, 0.005);
  tick();
  assert.equal(p.hp, p.maxHp - 12 * (2 - GUARD.damageReduction));
});
test('a tap parries a bolt, cancels a warning, freezes the shooter and then resumes', () => {
  const { p, m, enemy, bolt, tick, effects, camera } = setup();
  const e = enemy(),
    other = enemy();
  e.warningActive = true;
  e.warningTimer = 0.38;
  p.guard.press(p);
  p.guard.liftKey();
  bolt(e, 0.01);
  tick();
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.velocity.x, 0);
  assert.equal(p.guard.active, false);
  assert.equal(e.stunTimer, GUARD.stunDuration);
  assert.equal(e.warningActive, false);
  assert.equal(e.warnMesh.visible, false);
  assert.equal(other.stunTimer, 0);
  assert.ok(effects.effects.slots.some((s) => s.duration && s.kind === STREAK));
  assert.ok(effects.rings.length > 0);
  assert.ok(Math.abs(p.guard.scaleDelta(0.1) - 0.1 * GUARD.slowScale) < 1e-8);
  assert.ok(
    Math.abs(p.guard.scaleDelta(0.2) - (0.2 - (GUARD.slowDuration - 0.1) * (1 - GUARD.slowScale))) <
      1e-8,
  );
  assert.equal(p.guard.scaleDelta(0.1), 0.1);
  const at = e.mesh.position.clone();
  m.update(0.4, p, core, camera, {});
  assert.deepEqual(e.mesh.position, at);
  assert.equal(m.enemyProjectiles.length, 0);
  tick(60);
  assert.equal(e.stunTimer, 0);
  assert.ok(e.mesh.position.distanceTo(at) > 0);
  assert.equal(effects.rings.length, 0);
  assert.equal(effects.particles.length, 0);
  assert.ok(effects.effects.slots.every((s) => !s.duration));
});
test('the earliest contact gets the only parry, even when bolts are processed in reverse', () => {
  const { p, m, enemy, bolt, camera } = setup();
  const a = enemy(),
    b = enemy();
  p.guard.press(p);
  bolt(a, 0.012);
  bolt(b, 0.026);
  m.update(0.04, p, core, camera, {});
  assert.ok(a.stunTimer > 0);
  assert.equal(b.stunTimer, 0);
  assert.equal(p.hp, p.maxHp - 12 * (1 - GUARD.damageReduction));
  p.guard.press(p);
  assert.equal(p.guard.window, 0);
  p.guard.liftKey();
  p.guard.press(p);
  assert.equal(p.guard.window, 0);
  p.guard.advance(GUARD.parryCooldown);
  p.guard.liftKey();
  p.guard.press(p);
  assert.equal(p.guard.window, GUARD.parryWindow);
});
test('impact timing is consistent at 30, 60, and 144 FPS for taps and holds', () => {
  for (const fps of [30, 60, 144])
    for (const tap of [true, false])
      for (const delta of [-0.003, 0.003]) {
        const { p, m, enemy, bolt, camera } = setup();
        const e = enemy();
        p.guard.press(p);
        if (tap) p.guard.liftKey();
        bolt(e, GUARD.parryWindow + delta);
        for (let i = 0; i < fps * 0.25; i++) m.update(1 / fps, p, core, camera, {});
        assert.equal(p.hp, p.maxHp - (delta < 0 ? 0 : tap ? 12 : 12 * (1 - GUARD.damageReduction)));
      }
});
test('exhaustion requires release, dodge wins and environmental damage bypasses guard', () => {
  const { p, m, tick, input, enemy, bolt } = setup();
  p.energy = 0.1;
  p.guard.press(p);
  tick();
  assert.equal(p.energy, 0);
  assert.ok(p.guard.exhausted);
  tick(45);
  assert.equal(p.guard.active, false);
  p.guard.liftKey();
  p.guard.press(p);
  assert.ok(p.guard.active);
  p.takeDamage(8);
  assert.equal(p.hp, p.maxHp - 8);
  assert.equal(p.triggerDodge(input), true);
  const e = enemy();
  bolt(e, 0.01);
  tick();
  assert.equal(e.stunTimer, 0);
  assert.equal(p.hp, p.maxHp - 8);
  assert.equal(m.enemyProjectiles.length, 0);
  tick(30);
  assert.equal(p.guard.active, true);
  assert.equal(p.guard.window, 0);
  p.guard.release();
  assert.equal(p.guard.active, false);
  p.guard.press(p);
  p.startDeathSequence();
  assert.equal(p.guard.held, false);
  p.reset(new Vector3());
  assert.equal(p.guard.cooldown, 0);
  assert.equal(p.guard.slow, 0);
});
test('guard does not protect the core or stun an unrelated enemy after a shooter despawns', () => {
  const { p, m, enemy, bolt, camera } = setup();
  const e = enemy();
  p.guard.press(p);
  bolt(e, 0.004);
  const b = m.enemyProjectiles[0];
  b.mesh.position.copy(core);
  let damage = 0;
  m.update(dt, p, core, camera, { onSpireHit: (n) => (damage += n) });
  assert.equal(damage, 12);
  assert.equal(e.stunTimer, 0);
  assert.ok(p.guard.window > 0);
  bolt(e, 0.004);
  e.hp = 0;
  const survivor = enemy();
  m.update(dt, p, core, camera, { onEnemyKilled: noop });
  assert.equal(survivor.stunTimer, 0);
  assert.equal(p.hp, p.maxHp);
});
test('V combo still emits a single strike per animation with original cooldowns', () => {
  const { p, input, tick } = setup();
  for (const move of ['jab', 'cross', 'heavy']) {
    assert.equal(p.triggerMelee(input), true);
    assert.equal(p.meleeMode, move);
    assert.equal(p.meleeCooldown, COMBAT.melee[move].cooldown);
    tick(32);
    assert.deepEqual(
      p.consumeCombatEvents().map((e) => e.type),
      ['melee_' + move],
    );
  }
});
