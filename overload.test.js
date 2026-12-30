import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ARMOR_PRESETS, SAMURAI_PRESETS } from './src/game/armors.js';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { CombatManager } from './src/game/enemies.js';
import { PhysicsWorld } from './src/game/physics.js';
import { OVERLOAD, COMBAT, RIVAL } from './src/game/combatConfig.js';

const origin = new T.Vector3(0, 50, 0);
const forward = new T.Vector3(0, 0, -1);
const tint = '#00aaff';
function setup() {
  const scene = new T.Scene();
  const vfx = new VFXManager(scene);
  const cues = [];
  const sound = new Proxy({}, { get: (_, name) => () => cues.push(name) });
  const p = new IronManPlayer(scene, vfx, sound);
  const combat = new CombatManager(scene, vfx, sound, null, p.meteor);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.reset(origin);
  p.respawnAnimTimer = 0;
  const camera = new T.PerspectiveCamera();
  const tick = dt => {
    p.fixedStep(dt, {}, camera);
    p.applyInterpolation(1);
    return p.consumeCombatEvents().filter(e => ['unibeam','overload'].includes(e.type));
  };
  return { p, combat, vfx, cues, tick, scene, sound };
}

test('one release on the open-chest frame across step rates, independent from Q', () => {
  for (const rate of [30, 60, 120, 144]) {
    const { p, tick, cues } = setup();
    assert.ok(p.triggerOverload());
    assert.ok(!p.triggerOverload() && !p.triggerUnibeam());
    assert.equal(p.unibeamCooldown, 0);
    assert.equal(cues.filter(c => c === 'playOverloadCharge').length, 1);
    let fired = 0;
    for (let i = 1; i <= rate; i++) {
      for (const ev of tick(1 / rate)) {
        assert.equal(ev.type, 'overload');
        assert.equal(i, Math.ceil(OVERLOAD.charge * rate));
        assert.ok(Math.abs(p.chestProgress - 0.4) < 0.001);
        assert.ok(ev.muzzle.toArray().every(Number.isFinite));
        fired++;
      }
    }
    assert.equal(fired, 1);
    assert.ok(!p.triggerOverload());
    assert.ok(p.triggerUnibeam());
    assert.equal(p.unibeamCooldown, COMBAT.unibeamCooldown);
    assert.ok(Math.abs(p.overloadCooldown - (OVERLOAD.cooldown - 1)) < 1e-6);
    const events = [];
    for (let i = 0; i < rate; i++) events.push(...tick(1/rate));
    assert.deepEqual(events.map(e => e.type), ['unibeam']);
  }
});

test('Vanguard family only, no charge while guarding, no swap exploit or ghost shot after death', () => {
  const { p, tick } = setup();
  for (const armor of ARMOR_PRESETS.slice(1)) {
    p.applyArmor(armor);
    assert.equal(p.triggerOverload(), false);
  }
  for (const armor of SAMURAI_PRESETS) {
    p.applyArmor({ ...armor, id: 'custom-' + armor.id });
    assert.equal(p.hasOverload, false);
    assert.equal(p.triggerOverload(), false);
  }
  p.applyArmor(ARMOR_PRESETS[0]);
  p.guard.press(p);
  assert.ok(!p.triggerOverload());
  p.guard.release();
  assert.ok(p.triggerOverload());
  p.applyArmor(ARMOR_PRESETS[1]);
  p.applyArmor(ARMOR_PRESETS[0]);
  assert.ok(!p.triggerOverload());
  for (let i = 0; i < 60; i++) assert.deepEqual(tick(1/60), []);
  p.reset(origin);
  p.respawnAnimTimer = 0;
  assert.ok(p.triggerOverload());
  p.startDeathSequence();
  assert.ok(!p.overloadActive);
  for (let i = 0; i < 32; i++) assert.deepEqual(tick(1/60), []);
});

test('wide shot pierces multiple bots exactly once, respects range, block and cutscenes', () => {
  const { combat, cues } = setup();
  for (const [x, z] of [[0,-8], [5,-26], [12,-35], [0,6], [0,-OVERLOAD.range-5]]) {
    combat.spawnEnemy('scout', new T.Vector3(x,50,z), 10);
  }
  const boss = combat.spawnEnemy('obsidian', new T.Vector3(0,50,-70));
  boss.brain.state = 'block';
  combat.cinematics = { active: true };
  assert.equal(combat.fireOverload(origin, forward, tint), 0);
  combat.cinematics.active = false;
  assert.equal(combat.fireOverload(origin, forward, tint), 3);
  assert.equal(cues.filter(c => c === 'playOverloadRelease').length, 1);
  assert.deepEqual(combat.enemies.slice(0,5).map(e => e.maxHp - e.hp), [OVERLOAD.damage, OVERLOAD.damage, 0, 0, 0]);
  assert.equal(boss.hp, boss.maxHp - OVERLOAD.damage * (1 - RIVAL.blockedFraction));
});

test('fixed geometry blocks the center and targets behind side cover', async () => {
  await RAPIER.init();
  const { combat, scene, vfx, sound } = setup();
  const world = new RAPIER.World({ x:0, y:0, z:0 });
  try {
    const physics = combat.physics = new PhysicsWorld(world, scene, vfx, sound);
    physics._addFixedBox(0,50,-42,10,8,1);
    physics._addFixedBox(3,50,-15,1,5,1);
    world.step();
    for (const [x,z] of [[0,-10],[6,-30],[0,-60]]) {
      combat.spawnEnemy('scout', new T.Vector3(x,50,z));
    }
    assert.equal(combat.fireOverload(origin, forward, tint), 1);
    assert.deepEqual(combat.enemies.map(e => e.hp <= 0), [true,false,false]);
    assert.equal(combat.enemies[0].finalHit.attack, 'laser');
    assert.ok(vfx.effects.slots.some(s => s.duration && Math.abs(s.to.z + 41) < 0.001));
  } finally {
    world.free();
  }
});

test('beam filaments use fewer pooled slots on Low and expire cleanly', () => {
  const { vfx } = setup();
  const counts = [];
  for (const quality of ['low','medium','high']) {
    vfx.effects.quality = quality;
    vfx.spawnOverloadBeam(origin, new T.Vector3(0,120,0), tint, OVERLOAD.radius);
    const active = vfx.effects.slots.filter(s => s.duration);
    assert.ok(active.every(s => s.to.toArray().every(Number.isFinite)));
    counts.push(active.length);
    vfx.effects.tick(1);
    assert.ok(vfx.effects.slots.every(s => !s.duration));
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
});


test('boosting at low render rates uses the release pose and simulation position', () => {
  const { p } = setup();
  p.grounded = p.wasGrounded = false;
  p.jetFlight = true;
  p.velocity.set(0, 0, -85);
  assert.ok(p.triggerOverload());
  const camera = new T.PerspectiveCamera();
  for (let i = 1; i <= 30; i++) {
    p.fixedStep(1/60, { forward: true, boost: true }, camera);
    if (i % 4 === 0) p.applyInterpolation(0.5);
  }
  const shot = p.consumeCombatEvents().find(e => e.type === 'overload');
  p.applyInterpolation(1);
  assert.ok(shot.muzzle.distanceTo(p.getMuzzleWorldPos(true)) < 0.001);
});

test('generated power cues use the master bus, respect mute and stop their oscillators', async () => {
  const { sound } = await import('./src/game/audio.js');
  const audio = new sound.constructor();
  const stops = [], buses = [];
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} };
  audio.master = {};
  audio.ctx = {
    currentTime: 10,
    createOscillator: () => ({ frequency: param, connect() {}, start() {}, stop(t) { stops.push(t); } }),
    createGain: () => ({ gain: param, connect(target) { buses.push(target); } }),
  };
  audio.playOverloadCharge(OVERLOAD.charge);
  audio.playOverloadRelease();
  audio.muted = true;
  audio.playOverloadCharge(OVERLOAD.charge);
  audio.playOverloadRelease();
  assert.deepEqual(stops, [10 + OVERLOAD.charge, 10 + OVERLOAD.charge, 10.24, 10.48]);
  assert.equal(buses.length, 4);
  assert.ok(buses.every(bus => bus === audio.master));
});
