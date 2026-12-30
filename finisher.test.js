import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Scene, PerspectiveCamera, Vector3 } from 'three';
import { IronManPlayer } from './src/game/player.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { CombatManager } from './src/game/enemies.js';
import { VFXManager } from './src/game/vfx.js';
import { PhysicsWorld } from './src/game/physics.js';
import { FINISH, METEOR, SCENES } from './src/game/combatConfig.js';
import { RivalScenes } from './src/game/rivalScenes.js';
import { finisherTarget } from './src/game/botFinisher.js';

await R.init();

function setup(t, flying = false, type = 'scout') {
  const scene = new Scene(), camera = new PerspectiveCamera(58, 16 / 9, 0.1, 500);
  const vfx = new VFXManager(scene), sounds = [], kills = [];
  const sound = new Proxy({}, { get: (_, k) => () => sounds.push(k) });
  const physics = new PhysicsWorld(new R.World({ x: 0, y: -32, z: 0 }), scene, vfx, sound);
  t.after(() => physics.world.free());
  physics._addFixedBox(0, -1, 0, 100, 1, 100);
  if (flying) physics._addFixedBox(0, 5, -7, 6, 1, 4);
  const p = new IronManPlayer(scene, vfx, sound);
  const pos = new Vector3(0, flying ? 20 : 0.03, 0);
  p.applyArmor(ARMOR_PRESETS[flying ? 2 : 0]);
  p.initPhysics(physics, pos);
  p.reset(pos);
  p.respawnAnimTimer = 0;
  p.jetFlight = flying;
  p.grounded = !flying;
  physics.world.step();
  camera.position.set(0, pos.y + 2, 5);
  camera.lookAt(0, pos.y + 2, -8);
  const m = new CombatManager(scene, vfx, sound, physics, p.meteor);
  const c = new RivalScenes(m, p, camera);
  m.spawnEnemy(type, new Vector3(0, pos.y + 2.6, -7));
  const e = m.enemies[0];
  e.hp = e.maxHp * FINISH.health;
  const tick = () => m.update(1 / 60, p, new Vector3(85, 16, -75), camera,
    { onEnemyKilled: enemy => kills.push(enemy.cfg.score), onSpireHit() {} });
  return { p, physics, camera, e, m, c, sounds, kills, tick };
}

for (const flying of [false, true]) {
  const kind = flying ? 'skyHammer' : 'breaker';
  for (const hz of [30, 60, 144, 0]) {
    test(kind + ' at ' + (hz ? hz + ' Hz' : 'immediate skip') + ' awards one normal kill', t => {
      const { p, physics, camera, e, m, c, sounds, kills, tick } = setup(t, flying);
      const eye = camera.position.clone(), pilot = p.rig.position.clone(), pos = e.mesh.position.clone();
      const body = physics.playerBody.translation(), hp = e.hp;
      c.requestFinish();
      assert.ok(c.beginIfNeeded());
      assert.equal(c.kind, kind);
      let disposed = 0;
      for (const fx of [c.shot.pulse, c.shot.burst]) {
        for (const resource of [fx.geometry, fx.material]) {
          resource.addEventListener('dispose', () => disposed++);
        }
      }
      m.damageEnemy(e, 999, pos, '#ffffff');
      tick();
      assert.equal(e.hp, hp);
      assert.equal(e.barBg.visible, false);
      if (!hz) c.key('Enter', false);
      const hit = flying ? FINISH.diveHit : FINISH.punchHit;
      let checked = false;
      for (let i = 0; c.active && i <= Math.ceil(SCENES[kind] * hz); i++) {
        c.step(1 / (hz || 60));
        if (!c.active || checked || c.time < hit) continue;
        camera.updateMatrixWorld();
        const ndc = c.shot.contact.clone().project(camera);
        assert.ok(Math.abs(ndc.x) < 0.9 && Math.abs(ndc.y) < 0.9 && Math.abs(ndc.z) < 1);
        const fist = p.parts.armR.hand.localToWorld(new Vector3(0, -0.055, 0));
        assert.ok(fist.distanceTo(c.shot.contact) < 0.001);
        assert.ok(c.shot.pulse.visible && c.shot.burst.visible);
        checked = true;
      }
      assert.equal(checked, Boolean(hz));
      assert.equal(c.active, false);
      assert.equal(disposed, 4);
      assert.equal(sounds.filter(s => s === 'playMelee').length, hz ? 1 : 0);
      assert.ok(camera.position.equals(eye) && camera.fov === 58);
      assert.ok(p.rig.position.equals(pilot));
      assert.deepEqual(physics.playerBody.translation(), body);
      assert.equal(e.hp, 0);
      assert.equal(e.finalHit.attack, 'punch');
      assert.equal(p.meteor.charge, METEOR.perHit);
      assert.ok(Math.abs(e.mesh.position.y - (flying ? 6 + e.cfg.radius + 0.05 : pos.y)) < 0.01);
      tick();
      tick();
      assert.deepEqual(kills, [e.cfg.score]);
      assert.equal(m.wrecks.pool.filter(w => w.active).length, 1);
    });
  }
}

test('rejects healthy, distant, occluded and stale targets', t => {
  const { p, camera, m, c, physics, e } = setup(t);
  const target = () => finisherTarget(m, p, camera);
  e.hp += 0.01;
  assert.equal(target(), null);
  e.hp = 1;
  e.mesh.position.z = -35;
  assert.equal(target(), null);
  e.mesh.position.z = -7;
  assert.equal(target(), e);
  c.requestFinish();
  physics._addFixedBox(0, 3, -4, 5, 4, 0.5);
  physics.world.step();
  assert.equal(target(), null);
  assert.equal(c.beginIfNeeded(), false);
});

test('grab hands off to Core Breaker with insufficient height, cancel restores the bot', t => {
  const { p, camera, m, c, e } = setup(t, false, 'interceptor');
  p.grounded = false;
  assert.ok(p.grip.start(p, m, camera));
  const initial = e.mesh.position.clone(), hp = e.hp;
  c.requestFinish();
  assert.ok(c.beginIfNeeded());
  assert.equal(c.kind, 'breaker');
  assert.equal(p.grip.target, null);
  c.step(1.5);
  c.cancel();
  assert.equal(e.hp, hp);
  assert.ok(e.mesh.position.equals(initial) && e.barBg.visible && m.vfx.group.visible);
});

test('a scheduled boss entrance wins over a queued finish', t => {
  const { p, m, c, e } = setup(t, false, 'gunship');
  c.requestFinish();
  assert.equal(c.pending, e);
  m.spawnRival(p, new Vector3(30, 20, -20));
  assert.ok(c.beginIfNeeded());
  assert.equal(c.kind, 'entrance');
  c.key('Enter', false);
  c.step(0.01);
  assert.equal(c.beginIfNeeded(), false);
  assert.equal(e.hp, e.maxHp * FINISH.health);
});

test('carrier is ineligible regardless of health', t => {
  const { c } = setup(t, false, 'dreadnought');
  c.requestFinish();
  assert.equal(c.beginIfNeeded(), false);
});
