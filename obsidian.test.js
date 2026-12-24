import test from 'node:test';
import R from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from './src/game/physics.js';
import assert from 'node:assert/strict';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { CombatManager } from './src/game/enemies.js';
import { Guard } from './src/game/guard.js';
import { GUARD, RIVAL } from './src/game/combatConfig.js';
import { WaveManager } from './src/game/waves.js';
import { VFXManager } from './src/game/vfx.js';
import { rivalStatus } from './src/game/obsidian.js';

const noop = () => {};
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: () => null, setItem: noop },
  configurable: true,
});
function setup(fps = 60) {
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    vfx = new VFXManager(scene);
  const sounds = [];
  const sound = new Proxy({}, { get: (_, key) => () => sounds.push(key) });
  const m = new CombatManager(scene, vfx, sound);
  const waves = new WaveManager(m, sound, noop);
  const p = {
    hp: 300,
    maxHp: 300,
    guard: new Guard(),
    position: new Vector3(),
    yaw: 0,
    energy: 100,
    dodgeTimer: 0,
    dodgeInvulnTimer: 0,
    unibeamAnimTimer: 0,
    missileAnimTimer: 0,
    meleeTimer: 0,
    takeDamage(n) {
      this.hp -= n;
    },
  };
  const core = new Vector3(200, 0, 0);
  function tick() {
    vfx.update(1 / fps);
    m.update(1 / fps, p, core, camera, {
      onSpireHit: (n) => waves.damageCore(n),
      onEnemyKilled: (e) => waves.registerKill(e),
    });
  }
  function until(predicate, limit = 8) {
    for (let i = 0; i < fps * limit; i++) {
      if (predicate()) return i / fps;
      tick();
    }
    assert.fail('Missing expected state, last state ' + m.rival?.brain.state);
  }
  return { m, tick, until, p, core, vfx, sounds, waves };
}

test('fifth waves add one rival, retaining carriers, and require the rival kill to advance', () => {
  const { m, p, waves, core, tick } = setup();
  for (const wave of [1, 3, 4, 5, 6, 10, 15]) {
    m.clear();
    waves.spawnWave(wave, core, p);
    assert.equal(m.enemies.filter((e) => e.type === 'obsidian').length, Number(wave % 5 === 0));
    assert.equal(m.enemies.filter((e) => e.type === 'dreadnought').length, Number(wave % 3 === 0));
  }
  m.clear();
  waves.spawnWave(5, core, p);
  for (const e of m.enemies) if (e !== m.rival) e.hp = 0;
  tick();
  waves.update(1 / 60, p, core);
  assert.equal(waves.waitingNextWave, false);
  const prior = waves.score;
  m.rival.hp = 0;
  tick();
  assert.equal(m.rival, null);
  assert.ok(waves.score > prior);
  waves.update(1 / 60, p, core);
  waves.update(3.3, p, core);
  assert.equal(waves.wave, 6);
  assert.equal(m.rival, null);
});

test('practice spawn is unique, awards no points and releases all rig resources on restart', () => {
  const { m, p, core, waves, tick } = setup();
  const e = m.spawnRival(p, core, 1, true);
  assert.equal(e, m.spawnRival(p, core, 1, true));
  assert.equal(m.enemies.length, 1);
  assert.ok(e.mesh.position.z < 0);
  e.hp = 0;
  tick();
  assert.equal(waves.score, 0);
  assert.equal(waves.kills, 0);
  assert.equal(m.pickups.length, 0);
  const b = m.spawnRival(p, core);
  const resources = new Set();
  b.mesh.traverse((o) => {
    if (o.isMesh) {
      resources.add(o.geometry);
      resources.add(o.material);
    }
  });
  const count = resources.size;
  let disposed = 0;
  for (const r of resources) r.addEventListener('dispose', () => disposed++);
  m.clear();
  assert.equal(disposed, count);
  assert.equal(m.rival, null);
  assert.equal(b.mesh.parent, null);
});

test('flight, dodge displacement, block mitigation and low-health change of pace', () => {
  const { m, p, core, until, tick } = setup();
  const e = m.spawnRival(p, core);
  const start = e.mesh.position.clone();
  until(() => e.brain.state === 'charge');
  assert.ok(e.mesh.position.distanceTo(start) > 2);
  until(() => e.brain.state === 'dodge');
  const from = e.mesh.position.clone();
  until(() => e.brain.state === 'orbit');
  assert.ok(Math.abs(e.mesh.position.distanceTo(from) - RIVAL.dodgeDistance) < 0.01);
  until(() => e.brain.state === 'block');
  const hit = () => m.damageEnemy(e, 100, e.mesh.position, '#ffffff');
  hit();
  assert.equal(e.hp, e.maxHp - 100 * (1 - RIVAL.blockedFraction));
  until(() => e.brain.state === 'orbit');
  const old = e.hp;
  hit();
  assert.equal(e.hp, old - 100);
  e.hp = e.maxHp / 2;
  tick();
  assert.equal(e.brain.enraged, false);
  const speed = e.vel.length();
  e.hp -= 1;
  tick();
  assert.equal(e.brain.enraged, true);
  assert.ok(e.vel.length() > speed);
  until(() => e.warningActive);
  assert.equal(rivalStatus(e), 'RIFT BEAM');
  assert.ok(e.rig.guide.visible);
});

for (const attack of ['blast', 'dash', 'beam']) {
  test(attack + ' warns before damage and can be parried, blocked or dodged at 30/60/144 FPS', () => {
    for (const fps of [30, 60, 144])
      for (const defense of ['none', 'parry', 'block', 'dodge']) {
        const { m, p, core, until, tick, sounds } = setup(fps);
        const e = m.spawnRival(p, core);
        if (attack === 'beam') e.hp = e.maxHp * 0.49;
        else e.brain.next = attack;
        until(() => e.warningActive);
        assert.equal(e.brain.attack, attack);
        assert.ok(e.warnMesh.visible);
        assert.equal(p.hp, p.maxHp);
        if (defense === 'block') p.guard.press(p);
        const charge = until(() => !e.warningActive || e.brain.time <= 0.09);
        assert.ok(charge >= RIVAL[attack].warning - 0.1);
        assert.equal(p.hp, p.maxHp);
        assert.equal(sounds.length, 0);
        if (attack === 'blast') {
          until(() => m.enemyProjectiles.length);
          assert.equal(sounds.at(-1), 'playRepulsor');
          until(() => m.enemyProjectiles[0]?.mesh.position.distanceTo(e.brain.target) < 10);
        } else if (attack === 'dash') {
          until(() => e.brain.state === 'dash' && e.brain.time <= 0.1);
        }
        if (defense === 'parry') {
          p.guard.press(p);
          p.guard.liftKey();
        }
        if (defense === 'dodge') p.dodgeInvulnTimer = 0.2;
        until(
          () =>
            e.brain.state === 'stunned' || (e.brain.state === 'recover' && !m.enemyProjectiles.length),
        );
        assert.equal(
          sounds.at(-1),
          { blast: 'playRepulsor', dash: 'playMelee', beam: 'playUnibeam' }[attack],
        );
        const damage = attack === 'blast' ? e.cfg.damage : RIVAL[attack].damage;
        const mult = defense === 'none' ? 1 : defense === 'block' ? 1 - GUARD.damageReduction : 0;
        assert.equal(p.hp, p.maxHp - damage * mult);
        if (defense === 'parry') {
          assert.equal(e.stunTimer, GUARD.stunDuration);
          assert.equal(e.warnMesh.visible, false);
          assert.equal(e.rig.guide.visible, false);
          const pos = e.mesh.position.clone();
          tick();
          assert.deepEqual(e.mesh.position, pos);
          until(() => e.warningActive);
          assert.notEqual(e.brain.attack, attack);
        } else assert.equal(e.stunTimer, 0);
      }
  });
}

test('dash and beam cannot follow a player who moves away after the aim locks', () => {
  for (const attack of ['beam', 'dash']) {
    const { m, p, core, until } = setup();
    const e = m.spawnRival(p, core);
    if (attack === 'beam') e.hp = 300;
    else e.brain.next = attack;
    until(() => e.warningActive && e.brain.time <= 0.12);
    p.position.x += 15;
    until(() => e.brain.state === 'recover');
    assert.equal(p.hp, p.maxHp);
  }
});

test('a building between the player and the rival stops all three attacks', async () => {
  await R.init();
  for (const attack of ['dash', 'blast', 'beam']) {
    const { m, p, core, until, tick, vfx } = setup();
    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    try {
      const physics = new PhysicsWorld(world, new Scene(), vfx, m.sound);
      physics._addFixedBox(0, 5, -12, 50, 18, 1);
      world.step();
      const e = m.spawnRival(p, core);
      m.physics = physics;
      if (attack === 'beam') e.hp = 300;
      else e.brain.next = attack;
      until(() => e.warningActive);
      assert.ok(e.mesh.position.z < -18);
      until(() => e.brain.state === 'recover');
      assert.ok(e.mesh.position.z < -12);
      for (let i = 0; i < 36; i++) tick();
      assert.equal(m.enemyProjectiles.length, 0);
      assert.equal(p.hp, p.maxHp);
    } finally {
      world.free();
    }
  }
});
