import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import R from '@dimforge/rapier3d-compat';
import { botDeathTrial } from './review/botDeathScene.js';
import { sound } from './src/game/audio.js';

await R.init();
const dt = 1 / 60;
function setup(t) {
  const cues = [];
  const d = botDeathTrial({
    playHit() {},
    playRepulsor() {},
    playUnibeam() {},
    playMissile() {},
    playExplosion() {},
    playBotDeath(...args) {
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
  const w = d.combat.wrecks.pool[0];
  assert.equal(d.points, 120);
  assert.equal(d.combat.enemies.length, 0);
  assert.equal(d.vfx.effects.hold, 0.06);
  assert.equal(w.attack, 'laser');
  assert.deepEqual(cues, [['failure', 'laser', 1]]);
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
    ['failure', 'laser', 1],
    ['impact', 'laser', 1],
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
  assert.equal(d.combat.wrecks.group.children.length, 0);
});
test('Punch reaches the wall on Low, missiles scatter pieces further than lasers', (t) => {
  const { d, cues } = setup(t);
  function run(kind, low = false) {
    d.reset(kind, low);
    advance(d, () => d.combat.wrecks.pool[0]?.broken);
    assert.equal(d.points, 120);
    assert.equal(d.killCount, 1);
    assert.deepEqual(cues.at(-1), ['impact', kind, 1]);
    return d.combat.wrecks.pool[0];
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
test('Multi-kills recycle the shared pool and respect changes to the quality budget', (t) => {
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
  assert.equal(combat.wrecks.pool.length, 4);
  assert.equal(activeBodies(d), 48);
  const original = combat.wrecks.pool[0].parts[0].body;
  const scoutWidth = original.collider(0).halfExtents().x;
  wave('dreadnought');
  assert.equal(combat.wrecks.pool[0].parts[0].body, original);
  assert.ok(original.collider(0).halfExtents().x > scoutWidth * 2.5);
  assert.equal(kills, 17);
  assert.equal(d.world.bodies.len(), 48);
  d.vfx.effects.low = true;
  combat.wrecks.update(dt, player, camera);
  assert.ok(activeBodies(d) <= 12);
  wave('interceptor');
  assert.equal(activeBodies(d), 12);
  d.vfx.effects.low = false;
  wave('gunship');
  assert.equal(activeBodies(d), 48);
  for (const w of combat.wrecks.pool) {
    assert.equal(w.bot.armor.geometry, combat.bots.models.get('gunship').close.armor);
    assert.equal(w.bot.group.scale.x, 1.8);
    assert.equal(w.bot.parts.wing0.parent, w.root);
  }
  assert.equal(d.world.bodies.len(), 48);
  combat.clear();
  assert.equal(d.world.bodies.len(), 0);
  combat.spawnEnemy('obsidian', new Vector3(0, 6, 0));
  combat.rival.hp = 0;
  let bossWrecks = 0;
  d.physics.spawnCrashingWreckage = () => bossWrecks++;
  combat.update(dt, player, core, camera, { onEnemyKilled() {} });
  assert.equal(bossWrecks, 1);
  assert.equal(combat.wrecks.pool.length, 0);
});
test('Distant wrecks reduce geometry and skip the scorch on water', (t) => {
  const { d } = setup(t);
  d.reset('laser');
  d.camera.position.z = 95;
  d.physics.waterAreas = [{ x: 0, y: 0, z: 0, w: 40, h: 1, d: 40 }];
  advance(d, () => d.combat.wrecks.pool[0]?.broken);
  const w = d.combat.wrecks.pool[0];
  assert.equal(w.mark.visible, false);
  assert.equal(activeBodies(d), 6);
  assert.equal(w.bot.armor.geometry, w.bot.models.far.armor);
  assert.equal(d.player.shake, 0);
});
test('Bot sound sources have scheduled stops and respect mute', () => {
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
  engine.playBotDeath('impact', 'laser');
  assert.equal(voices.length, 0);
  engine.muted = false;
  engine.playBotDeath('failure', 'laser');
  engine.playBotDeath('impact', 'missile');
  assert.equal(voices.length, 7);
  for (const v of voices) assert.ok(v.begin >= 5 && v.end > v.begin && v.end < 6);
});

for (const [type, score] of Object.entries({
  scout: 120,
  interceptor: 210,
  gunship: 420,
  dreadnought: 1500,
})) {
  test(type + ' finishes preserve score, rig and contact on both presets', (t) => {
    const { d, cues } = setup(t);
    for (const low of [false, true])
      for (const mode of ['laser', 'missile', 'punch']) {
        d.reset(mode, low, type);
        const enemy = d.combat.enemies[0];
        const geometry = low ? enemy.bot.models.far : enemy.bot.models.close;
        advance(d, () => d.killCount === 1);
        const w = d.combat.wrecks.pool[0];
        assert.equal(d.points, score);
        assert.equal(w.bot.armor.geometry, geometry.armor);
        assert.equal(w.bot.lights.geometry, geometry.lights);
        assert.equal(w.bot.group.scale.x, enemy.cfg.radius / 2);
        assert.equal(w.attack, mode);
        assert.equal(d.vfx.effects.hold, 0.06);
        advance(d, () => w.broken);
        assert.equal(activeBodies(d), low ? 6 : 12);
        assert.equal(w.bot.parts.wing0.parent, low ? w.bot.parts.body : w.root);
        if (mode === 'punch') {
          assert.ok(w.normal.x < -0.99);
          assert.ok(Math.abs(w.mark.position.x - 6.97) < 0.01);
        } else {
          assert.ok(w.normal.y > 0.99);
          assert.ok(Math.abs(w.mark.position.y - 0.03) < 0.01);
        }
        assert.deepEqual(cues.at(-1), ['impact', mode, w.weight]);
        for (const { half } of w.shapes) assert.ok(half.x > 0 && half.y > 0 && half.z > 0);
        advance(d, () => !w.active, 360);
        assert.equal(d.killCount, 1);
        assert.equal(activeBodies(d), 0);
        assert.equal(d.points, score);
      }
  });
}

test('Combat weapons pass the lethal attack through to the shared wreck, including piercing shots', (t) => {
  const { d } = setup(t);
  const { combat, player, camera } = d;
  const origin = new Vector3(0, 7, 3);
  const dir = new Vector3(0, 0, -1);
  const core = new Vector3(-25, 4, 0);
  const color = '#ffa040';
  for (const attack of ['repulsor', 'missile', 'punch', 'unibeam']) {
    combat.clear();
    d.vfx.clear();
    combat.spawnEnemy('interceptor', new Vector3(0, 7, 0));
    const enemy = combat.enemies[0];
    combat.damageEnemy(enemy, 1, enemy.mesh.position, color);
    assert.equal(enemy.finalHit, undefined);
    assert.equal(combat.wrecks.pool.length, 0);
    if (attack === 'repulsor') combat.fireRepulsor(origin, dir, color, enemy.hp);
    if (attack === 'missile') combat.fireMissileSalvo(origin, dir, 1, color, enemy.hp);
    if (attack === 'punch') combat.performMeleeStrike(origin, dir, 5, 2, enemy.hp, 30, color);
    if (attack === 'unibeam') {
      combat.spawnEnemy('gunship', new Vector3(0, 7, -14));
      combat.spawnEnemy('dreadnought', new Vector3(0, 7, -30));
      combat.spawnEnemy('scout', new Vector3(0, 7, -48));
      assert.equal(combat.fireUnibeam(origin, dir, color, 580), 4);
    }
    let kills = 0;
    combat.update(dt, player, core, camera, {
      onEnemyKilled() {
        kills++;
      },
    });
    assert.equal(kills, attack === 'unibeam' ? 4 : 1);
    assert.equal(combat.enemies.length, 0);
    assert.equal(combat.wrecks.pool.length, kills);
    assert.equal(d.vfx.effects.pending, 0.06);
    for (const w of combat.wrecks.pool) {
      assert.equal(w.attack, attack === 'unibeam' || attack === 'repulsor' ? 'laser' : attack);
      assert.equal(w.bot.armor.geometry, combat.bots.models.get(w.type).close.armor);
    }
  }
});
