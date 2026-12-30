import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { ARMOR_PRESETS, SAMURAI_PRESETS } from './src/game/armors.js';
import { SUIT_POWERS, powerKey } from './src/game/combatConfig.js';
import { CombatManager } from './src/game/enemies.js';
import { IronManPlayer } from './src/game/player.js';
import { resolvePower } from './src/game/powerCombat.js';
import { VFXManager } from './src/game/vfx.js';
import { PhysicsWorld } from './src/game/physics.js';

const suits = [...ARMOR_PRESETS, ...SAMURAI_PRESETS];
const origin = new T.Vector3();
const camera = new T.PerspectiveCamera();
const callbacks = { onEnemyKilled() {}, onSpireHit() {} };
const sound = new Proxy({}, { get: () => () => {} });
const armor = key => suits.find(s => powerKey(s) === key);

function setup(key, hz = 60) {
  const scene = new T.Scene(), fx = new VFXManager(scene);
  const p = new IronManPlayer(scene, fx, sound);
  const c = new CombatManager(scene, fx, sound);
  p.applyArmor(armor(key));
  p.reset(origin);
  p.respawnAnimTimer = 0;
  const events = [];
  function spawn(x, z, type = 'dreadnought') {
    c.spawnEnemy(type, new T.Vector3(x, 1.4, z));
    return c.enemies.at(-1);
  }
  function run(frames) {
    for (let i = 0; i < frames; i++) {
      p.fixedStep(1/hz, {}, camera);
      p.physics?.step(1/hz);
      p.applyInterpolation(1);
      for (const e of p.consumeCombatEvents()) {
        if (e.type !== 'suitPower') continue;
        events.push({ ...e, hits: resolvePower(c, p, e) });
      }
      p.rig.updateMatrixWorld(true);
      assert.ok(p.parts.armR.hand.matrixWorld.elements.every(Number.isFinite));
    }
  }
  const update = dt => c.update(dt, p, new T.Vector3(0, 0, -80), camera, callbacks);
  return { p, c, fx, events, spawn, run, update };
}

test('ten designs have ten powers and icons, even with new save IDs', () => {
  const keys = suits.map(powerKey);
  assert.equal(new Set(keys).size, 10);
  assert.equal(new Set(keys.map(k => SUIT_POWERS[k].icon)).size, 10);
  for (const suit of suits) {
    const custom = JSON.parse(JSON.stringify(suit));
    custom.id = 'custom-101';
    custom.colors.primary = '#aaaaaa';
    assert.equal(powerKey(custom), powerKey(suit));
    assert.ok(SUIT_POWERS[powerKey(custom)].cooldown > 0);
  }
});

test('switches cancel charging, cosmetics retain cooldown, restart clears it', () => {
  const {p,run,events} = setup('Oni');
  assert.ok(p.powers.start(p));
  run(6);
  p.applyArmor(armor('Tsuru'));
  assert.ok(p.powers.start(p));
  p.applyArmor({ ...armor('Oni'), id: 'custom-red' });
  assert.ok(!p.powers.start(p));
  run(50);
  assert.equal(events.length, 0);
  p.reset(origin);
  p.respawnAnimTimer = 0;
  assert.ok(p.powers.start(p));
  p.startDeathSequence();
  run(34);
  assert.equal(events.length, 0);
});

test('Chain Lightning jumps to five distinct enemies and dashes', () => {
  const {p,spawn,run,events,c} = setup('interceptor');
  for (let i = 0; i < 7; i++) spawn(0,-24-i*21);
  assert.ok(p.powers.start(p));
  run(60);
  assert.equal(events[0].hits, 5);
  assert.equal(c.enemies.filter(e => e.hp < e.maxHp).length, 5);
  assert.ok(p.position.z < -12);
});

test('Quake Slam requires ground and launches nearby bots', () => {
  const {p,spawn,run} = setup('titan');
  const bot = spawn(1,-8), far = spawn(0,-74);
  p.grounded = false;
  assert.ok(!p.powers.start(p));
  p.grounded = true;
  assert.ok(p.powers.start(p));
  run(40);
  assert.ok(bot.vel.y > 10 && bot.hp < bot.maxHp);
  assert.equal(far.hp, far.maxHp);
});

test('Phase Cloak breaks on one triple hit or after five seconds', () => {
  for (const attack of [true, false]) {
    const {p,spawn,run,c} = setup('nighthawk');
    const bot = spawn(0,-12);
    assert.ok(p.powers.start(p));
    run(15);
    assert.equal(p.powers.cloak, 5);
    assert.equal(p.rig.visible, false);
    assert.equal(c.resolveEnemyHit(p, bot, 30, origin, origin), 'cloaked');
    if (attack) {
      c.damageEnemy(bot, 10, origin, '#ffffff');
      c.damageEnemy(bot, 10, origin, '#ffffff');
      assert.equal(bot.hp, bot.maxHp - 40);
    } else run(300);
    assert.equal(p.powers.cloak, 0);
    assert.equal(p.rig.visible, true);
  }
});

test('Solar Nova burns on four simulation ticks and pauses during cinematics', () => {
  const {p,spawn,run,update,c} = setup('starburst');
  const bot = spawn(0,-14), cfg = SUIT_POWERS.starburst;
  p.powers.start(p);
  run(30);
  c.cinematics = { active: true };
  update(2);
  assert.equal(bot.hp, bot.maxHp - cfg.damage);
  c.cinematics.active = false;
  for (let i = 0; i < 120; i++) update(1/60);
  assert.equal(bot.hp, bot.maxHp - cfg.damage - cfg.ticks * cfg.burn);
});

test('Cryo Burst stops movement and shatters a frozen bot but spares the boss from instant death', () => {
  const {p,spawn,run,c,update} = setup('sentinel');
  const bot = spawn(0,-14), boss = spawn(9,-18,'obsidian');
  const initial = bot.mesh.position.clone();
  p.powers.start(p);
  run(30);
  update(0.1);
  assert.ok(bot.frozen > 0 && boss.frozen > 0);
  assert.deepEqual(bot.mesh.position, initial);
  c.damageEnemy(bot, 1, initial, '#ffffff');
  c.damageEnemy(boss, 1, boss.mesh.position, '#ffffff');
  assert.equal(bot.hp, 0);
  assert.ok(boss.hp > 0 && boss.hp < boss.maxHp - 25);
});

test('Iaijutsu follows the swept path, cannot dash through a wall or slice through it', async () => {
  await R.init();
  const {p,spawn,run,fx,c} = setup('Shogun');
  const world = new R.World({x:0,y:-9.81,z:0});
  try {
    const phys = new PhysicsWorld(world,p.scene,fx,sound);
    phys._addFixedBox(0,-1,0,100,1,100);
    phys._addFixedBox(0,4,-13,10,6,0.6);
    world.step();
    p.physics = c.physics = phys;
    p.initPhysics(phys,new T.Vector3(0,3,0));
    world.step();
    run(90);
    assert.ok(p.grounded && Math.abs(p.position.y) < 0.05);
    const a = spawn(0,-6,'gunship'), b = spawn(0,-19,'gunship');
    p.powers.start(p);
    const behind = spawn(0, 4, 'gunship');
    run(20);
    assert.equal(p.parts.armR.katana.visible, true);
    run(25);
    assert.equal(p.parts.armR.katana.visible, false);
    assert.equal(behind.hp, behind.maxHp);
    assert.ok(p.position.z < -8 && p.position.z > -13);
    assert.ok(a.hp < a.maxHp);
    assert.equal(b.hp,b.maxHp);
  } finally { world.free(); }
});

test('Demon Roar stuns and pushes only the forward cone', () => {
  const {p,spawn,run,update} = setup('Oni');
  const front = spawn(0,-10), back = spawn(0,10);
  p.powers.start(p);
  run(30);
  update(0.1);
  assert.ok(front.stunTimer > 1 && front.mesh.position.z < -10);
  assert.equal(back.hp,back.maxHp);
});

test('Crane Dance and Thunder Drums strike on three beats at 30, 60 and 120 Hz', () => {
  for (const rate of [30,60,120]) for (const key of ['Tsuru','Raijin']) {
    const {p,run,events,spawn,c} = setup(key,rate);
    for (let i = 0; i < 5; i++) spawn(0,-9-4*i);
    p.powers.start(p);
    run(2*rate);
    const count = key === 'Tsuru' ? 1 : 3;
    assert.deepEqual(events.map(e => e.hits), [count,count,count]);
    for (const [i,e] of c.enemies.entries()) assert.equal(e.maxHp - e.hp, i < count ? SUIT_POWERS[key].damage * 3 : 0);
  }
});
