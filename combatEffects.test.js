import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { CombatManager } from './src/game/enemies.js';
import { VFXManager } from './src/game/vfx.js';
import { IronManPlayer } from './src/game/player.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { CHIP, FIRE, PLUME, SMOKE, STREAK, WAVE } from './src/game/combatBatch.js';
import { combatShot } from './review/combatScenes.js';

const silent = new Proxy({}, { get: () => () => {} });
const origin = new T.Vector3();
const forward = new T.Vector3(0, 0, -1);
function setup() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  const vfx = new VFXManager(scene),
    fx = vfx.effects;
  const combat = new CombatManager(scene, vfx, silent);
  const player = new IronManPlayer(scene, vfx, silent);
  player.applyArmor(ARMOR_PRESETS[0]);
  player.reset(new T.Vector3(10, 90, 12));
  const present = (dt = 1 / 60) => fx.present(player, combat, vfx, dt);
  const count = (kind) => fx.slots.filter((s) => s.duration && s.kind === kind).length;
  return { scene, camera, vfx, fx, combat, player, present, count };
}

test('melee holds only the hit image for 50ms, misses never freeze', () => {
  const { fx, combat, count } = setup();
  const strike = () => combat.performMeleeStrike(origin, forward, 6, 3, 10, 1, '#ccccff');
  assert.equal(strike().hitCount, 0);
  assert.ok(!fx.holdFrame(0.016));
  combat.spawnEnemy('scout', new T.Vector3(0, 0, -4));
  assert.equal(strike().hitCount, 1);
  assert.equal(combat.enemies[0].hp, 35);
  assert.ok(count(STREAK) > 0 && count(WAVE) === 1);
  assert.ok(!fx.holdFrame(0.016));
  assert.ok(fx.holdFrame(0.033));
  assert.ok(fx.holdFrame(0.016));
  assert.ok(!fx.holdFrame(0.001));
});

test('strike trail follows the correct hand and clears between combos', () => {
  const { player, present, count, fx, vfx } = setup();
  player.meleeMode = 'jab';
  player.meleeTimer = 0.2;
  const left = player.parts.armL.palmGlow;
  present();
  const prev = left.getWorldPosition(new T.Vector3());
  left.position.z += 0.5;
  present();
  const trail = fx.slots.find((s) => s.duration && s.kind === STREAK);
  assert.ok(trail.from.distanceTo(prev) < 1e-5);
  assert.ok(trail.to.distanceTo(left.getWorldPosition(new T.Vector3())) < 1e-5);
  player.meleeMode = 'cross';
  present();
  assert.equal(count(STREAK), 1);
  vfx.update(0.12);
  assert.equal(count(STREAK), 0);
});

test('salvo trails end at the swept collision, keeping damage and street alerts', () => {
  const { fx, vfx, combat, camera, player, count } = setup();
  const events = [];
  vfx.onStreetIncident = (pos, scale, blast) => events.push({ pos: pos.clone(), scale, blast });
  combat.spawnEnemy('scout', new T.Vector3(0, 0, -10));
  combat.fireMissileSalvo(origin, forward, 1, '#ffaa33', 13);
  const shot = combat.playerProjectiles[0];
  shot.vel.copy(forward).multiplyScalar(118);
  combat.update(0.08, player, new T.Vector3(90, 0, 0), camera, silent);
  assert.equal(combat.playerProjectiles.length, 0);
  assert.equal(combat.enemies[0].hp, 32);
  const hits = events.filter((e) => e.blast);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0].pos.distanceTo(new T.Vector3(0, 0, -10)) - 3.9) < 1e-5);
  const trail = fx.slots.find((s) => s.duration && s.kind === STREAK);
  assert.ok(trail.to.equals(hits[0].pos));
  for (const k of [FIRE, SMOKE, CHIP, WAVE]) assert.ok(count(k) > 0);
});
test('delayed salvos emit only after launch and smoke follows damaged enemies', () => {
  const { fx, vfx, combat, player, camera, present, count } = setup();
  combat.spawnEnemy('scout', new T.Vector3(0, 0, -100));
  combat.fireMissileSalvo(origin, forward, 5, '#ffc330', 5, combat.enemies, true);
  combat.update(0.01, player, new T.Vector3(90, 0, 0), camera, silent);
  assert.equal(count(STREAK), 1);
  vfx.clear();
  const enemy = combat.enemies[0];
  enemy.hp = enemy.maxHp * 0.5;
  present();
  assert.equal(count(SMOKE), 0);
  enemy.hp = enemy.maxHp * 0.3;
  const before = enemy.mesh.position.clone();
  present();
  assert.equal(count(SMOKE), 1);
  assert.ok(enemy.mesh.position.equals(before));
  assert.ok(fx.batch.mesh.visible);
});
test('combat views use finite buffers and a bounded pool under repeated bursts on both tiers', () => {
  const { player, camera, combat, vfx, fx, present, count } = setup();
  const mesh = fx.batch.mesh,
    geo = mesh.geometry,
    slots = fx.slots.slice();
  let high;
  for (const low of [false, true]) {
    fx.low = low;
    for (let id = 0; id < 4; id++) {
      combatShot(id, player, combat, vfx, camera, forward, silent);
      assert.ok(geo.instanceCount > 0);
      for (const buf of fx.batch.buffers) assert.ok(buf.array.every(Number.isFinite));
    }
    vfx.clear();
    vfx.spawnHeroLanding(origin);
    assert.equal(vfx.cracks.length, 2);
    if (low) assert.ok(count(SMOKE) < high);
    else high = count(SMOKE);
    assert.ok(count(CHIP) > 0);
    for (let i = 0; i < 80; i++) fx.missileImpact(origin, 0xffca22, 1);
    present();
    assert.ok(geo.instanceCount <= geo.attributes.shape.count);
    assert.ok(fx.slots.every((slot, i) => slot === slots[i]));
    assert.equal(fx.batch.mesh, mesh);
    combat.clear();
    vfx.clear();
    assert.equal(geo.instanceCount, 0);
    assert.equal(mesh.visible, false);
  }
});

test('thruster endpoints move with the actual boot sockets', () => {
  const { player, fx, present } = setup();
  const node = player.parts.legL.bootFlame;
  node.visible = true;
  player.root.updateMatrixWorld(true);
  present();
  const { shape, originPoint, tipPoint } = fx.batch.mesh.geometry.attributes;
  assert.equal(shape.getY(0), PLUME);
  const start = new T.Vector3().fromBufferAttribute(originPoint, 0);
  assert.ok(start.distanceTo(node.getWorldPosition(new T.Vector3())) < 1e-4);
  assert.ok(start.distanceTo(new T.Vector3().fromBufferAttribute(tipPoint, 0)) > 0.1);
});

test('rival dash wakes follow the locked direction without altering the warning or target', () => {
  const { combat, fx, present, player } = setup();
  player.armor = null;
  const boss = combat.spawnEnemy('obsidian', new T.Vector3(0, 20, -9));
  boss.brain.direction.set(0, 0, 1);
  boss.brain.state = 'charge';
  present();
  const geo = fx.batch.mesh.geometry;
  assert.equal(geo.instanceCount, 0);
  boss.brain.state = 'dash';
  present();
  assert.equal(geo.instanceCount, 2);
  const { tipPoint, originPoint } = geo.attributes;
  assert.ok(Math.abs(tipPoint.getZ(0) - originPoint.getZ(0) + 4.5) < 1e-5);
  assert.equal(boss.brain.state, 'dash');
  assert.deepEqual(boss.brain.direction.toArray(), [0, 0, 1]);
});
