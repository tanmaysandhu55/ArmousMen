import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import R from '@dimforge/rapier3d-compat';
import { scoutTrial } from './review/scoutScene.js';
import { sound } from './src/game/audio.js';

await R.init();
const dt = 1 / 60;
function setup(t) {
  const cues = [];
  const d = scoutTrial({
    playHit() {},
    playExplosion() {},
    playScout(...args) {
      cues.push(args);
    },
  });
  t.after(() => {
    d.combat.clear();
    d.world.free();
  });
  return { d, cues };
}
function advance(d, condition, limit = 150) {
  while (!condition() && limit-- > 0) d.step(dt);
  assert.ok(condition(), 'timed out at ' + d.time);
}
function activeBodies(d) {
  let count = 0;
  d.world.forEachRigidBody((body) => {
    if (body.isEnabled()) count++;
  });
  return count;
}

test('Scout awards points immediately, holds the flash, falls, breaks apart and fades', (t) => {
  const { d, cues } = setup(t);
  d.reset('laser');
  advance(d, () => d.killCount === 1);
  const w = d.combat.scouts.pool[0];
  assert.equal(d.points, 120);
  assert.equal(d.combat.enemies.length, 0);
  assert.equal(d.vfx.effects.hold, 0.06);
  assert.equal(w.attack, 'laser');
  assert.deepEqual(cues, [['failure', 'laser']]);
  assert.equal(d.step(dt), true);
  advance(d, () => w.age >= 0.37);
  assert.equal(w.broken, false);
  assert.equal(w.root.position.y, 6);
  assert.ok(w.bot.parts.head.rotation.x > 0.5);
  advance(d, () => w.broken);
  assert.ok(w.normal.y > 0.99);
  assert.ok(w.mark.visible && d.player.shake > 0 && d.combat.palmLaser.impact.intensity > 0);
  assert.equal(w.parts[1].joint.name, 'head');
  assert.equal(activeBodies(d), 12);
  assert.ok(Math.abs(w.parts[1].body.angvel().x) > 0);
  assert.deepEqual(cues, [
    ['failure', 'laser'],
    ['impact', 'laser'],
  ]);
  const head = w.parts[1].body;
  const x = head.translation().x;
  let falling = false,
    bounced = false;
  for (let i = 0; i < 90; i++) {
    d.step(dt);
    if (head.linvel().y < -1) falling = true;
    if (falling && head.linvel().y > 0.2) bounced = true;
  }
  assert.notEqual(head.translation().x, x);
  assert.ok(bounced);
  advance(d, () => w.age > 5.3, 300);
  assert.ok(w.bot.armor.material.opacity > 0 && w.bot.armor.material.opacity < 1);
  advance(d, () => !w.active);
  assert.equal(activeBodies(d), 0);
  assert.equal(w.mark.visible, false);
  assert.equal(d.killCount, 1);
  d.combat.clear();
  assert.equal(d.world.bodies.len(), 0);
  assert.equal(d.combat.scouts.group.children.length, 0);
});
test('Punch reaches the wall on Low, missiles scatter pieces further than lasers', (t) => {
  const { d, cues } = setup(t);
  function run(kind, low = false) {
    d.reset(kind, low);
    advance(d, () => d.combat.scouts.pool[0]?.broken);
    assert.equal(d.points, 120);
    assert.equal(d.killCount, 1);
    assert.deepEqual(cues.at(-1), ['impact', kind]);
    return d.combat.scouts.pool[0];
  }
  const punch = run('punch', true);
  assert.equal(activeBodies(d), 6);
  assert.ok(punch.normal.x < -0.99 && punch.impact.y > 4);
  assert.equal(punch.bot.armor.geometry, punch.bot.models.far.armor);
  const maxSpeed = (w) => Math.max(...w.parts.map((p) => p.velocity.length()));
  const laser = maxSpeed(run('laser'));
  const missile = run('missile');
  assert.ok(missile.normal.y > 0.99);
  assert.ok(maxSpeed(missile) > laser);
});
test('Multi-kills recycle the Scout pool and respect changes to the quality budget', (t) => {
  const { d } = setup(t);
  d.reset('laser');
  const { combat, player, camera } = d;
  const core = new Vector3(-25, 4, 0);
  let kills = 0;
  function wave(type = 'scout') {
    for (let i = 0; i < 8; i++) combat.spawnEnemy(type, new Vector3(i * 0.1, 6, 0));
    for (const e of combat.enemies) e.hp = 0;
    for (let i = 0; i < 75; i++) {
      d.vfx.update(dt);
      d.physics.step(dt);
      combat.update(dt, player, core, camera, {
        onEnemyKilled() {
          kills++;
        },
      });
    }
  }
  wave();
  assert.equal(kills, 9);
  assert.equal(combat.scouts.pool.length, 4);
  assert.equal(activeBodies(d), 48);
  wave();
  assert.equal(kills, 17);
  assert.equal(d.world.bodies.len(), 48);
  d.vfx.effects.low = true;
  combat.scouts.update(dt, player, camera);
  assert.ok(activeBodies(d) <= 12);
  wave();
  assert.equal(activeBodies(d), 12);
  assert.equal(d.world.bodies.len(), 48);
  combat.clear();
  assert.equal(d.world.bodies.len(), 0);
  let original = 0;
  d.physics.spawnCrashingWreckage = () => {
    original++;
  };
  wave('interceptor');
  assert.equal(original, 8);
  assert.equal(combat.scouts.pool.length, 0);
});
test('Distant wrecks reduce geometry and skip the scorch on water', (t) => {
  const { d } = setup(t);
  d.reset('laser');
  d.camera.position.z = 95;
  d.physics.waterAreas = [{ x: 0, y: 0, z: 0, w: 40, h: 1, d: 40 }];
  advance(d, () => d.combat.scouts.pool[0]?.broken);
  const w = d.combat.scouts.pool[0];
  assert.equal(w.mark.visible, false);
  assert.equal(activeBodies(d), 6);
  assert.equal(w.bot.armor.geometry, w.bot.models.far.armor);
  assert.equal(d.player.shake, 0);
});
test('Scout sound sources have scheduled stops and respect mute', () => {
  const voices = [];
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  function source() {
    const s = {
      connect() {},
      frequency: param,
      start(at) {
        this.begin = at;
      },
      stop(at) {
        this.end = at;
      },
    };
    voices.push(s);
    return s;
  }
  const engine = Object.create(sound);
  engine.ctx = {
    currentTime: 5,
    createGain: () => ({ gain: param, connect() {} }),
    createOscillator: source,
    createBufferSource: source,
    createBiquadFilter: () => ({ frequency: param, connect() {} }),
  };
  engine.muted = true;
  engine.playScout('impact', 'laser');
  assert.equal(voices.length, 0);
  engine.muted = false;
  engine.playScout('failure', 'laser');
  engine.playScout('impact', 'missile');
  assert.equal(voices.length, 7);
  for (const v of voices) assert.ok(v.begin >= 5 && v.end > v.begin && v.end < 6);
});
