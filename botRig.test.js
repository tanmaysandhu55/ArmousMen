import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { CombatManager } from './src/game/enemies.js';
import { poseBot } from './src/game/botRig.js';
import { VFXManager } from './src/game/vfx.js';

const types = ['scout', 'interceptor', 'gunship', 'dreadnought'];
const silent = new Proxy({}, { get: () => () => {} });
const origin = new T.Vector3();
const cam = new T.PerspectiveCamera();
const player = { position: new T.Vector3(0, 0, 60) };
const spire = new T.Vector3(60, 10, 60);
function setup() {
  const scene = new T.Scene();
  const quality = { detail: 1 };
  const manager = new CombatManager(scene, new VFXManager(scene), silent, null, null, { quality });
  const spawn = (type, pos = origin) => {
    manager.spawnEnemy(type, pos);
    return manager.enemies.at(-1);
  };
  return { scene, manager, spawn, quality };
}

test('articulated plates use one rigid joint each and share two draws across both detail levels', () => {
  const { spawn, scene, quality } = setup();
  for (const type of types) {
    const e = spawn(type),
      r = e.bot;
    assert.equal(r.skeleton.bones.length, 12);
    assert.equal(r.armor.skeleton, r.lights.skeleton);
    const at = cam.clone();
    at.position.z = e.cfg.radius * 26;
    quality.detail = 1;
    poseBot(e, 1 / 60, at);
    assert.ok(r.near);
    for (const part of ['armor', 'lights']) {
      const g = r.models.close[part];
      const { skinIndex, skinWeight, position } = g.attributes;
      assert.equal(skinIndex.count, position.count);
      for (let i = 0; i < position.count; i++) {
        assert.ok(skinIndex.getX(i) < 12);
        assert.equal(skinWeight.getX(i), 1);
      }
      assert.ok(g.index.count > r.models.far[part].index.count);
    }
    quality.detail = 0.5;
    poseBot(e, 1 / 60, at);
    assert.ok(!r.near);
    assert.equal(r.armor.geometry, r.models.far.armor);
    assert.equal(r.lights.geometry, r.models.far.lights);
    scene.updateMatrixWorld(true);
    r.skeleton.update();
    assert.ok(r.skeleton.boneMatrices.every(Number.isFinite));
    assert.ok(r.armor.geometry.index.count + r.lights.geometry.index.count < 3000);
  }
});

test('poses never change any of the four hit spheres, projectile damage or score values', () => {
  const { manager, spawn } = setup();
  for (const [i, type] of types.entries()) {
    const e = spawn(type),
      r = [2.1, 2.4, 3.6, 6.4][i];
    assert.equal(e.cfg.radius, r);
    assert.equal(e.cfg.score, [120, 210, 420, 1500][i]);
    assert.equal(e.cfg.damage, [7, 10, 14, 18][i]);
    e.warningActive = true;
    e.warningTimer = 0.4;
    e.hitRecoil = 1;
    poseBot(e, 0.15, cam);
    assert.deepEqual(e.mesh.position.toArray(), [0, 0, 0]);
    assert.deepEqual(e.mesh.scale.toArray(), [1, 1, 1]);
    const hp = e.hp;
    for (const offset of [0.01, -0.01]) {
      manager.fireRepulsor(
        new T.Vector3(-9, r + 1.15 + offset, 0),
        new T.Vector3(1, 0, 0),
        '#ffffff',
        7,
      );
    }
    manager.update(0.1, player, spire, cam, silent);
    assert.equal(e.hp, hp - 7);
    assert.equal(manager.playerProjectiles.length, 1);
    manager.clear();
  }
});

test('idle hover, banking, wind-up, shot recoil and stagger read the existing combat events', () => {
  const { manager, spawn } = setup();
  const e = spawn('scout');
  e.orbitAngle = 0;
  const r = e.bot;
  poseBot(e, 0.1, cam);
  assert.notEqual(r.parts.body.position.y, 0);
  e.vel.x = e.cfg.speed;
  poseBot(e, 0.1, cam);
  assert.ok(r.parts.body.rotation.z < 0);
  e.fireTimer = 0;
  const step = (dt) => manager.update(dt, player, spire, cam, silent);
  step(0.01);
  assert.equal(e.warningTimer, 0.42);
  for (let i = 0; i < 40; i++) step(0.01);
  assert.ok(r.aim > 0.95);
  assert.equal(manager.enemyProjectiles.length, 0);
  step(0.021);
  assert.equal(manager.enemyProjectiles.length, 1);
  assert.equal(manager.enemyProjectiles[0].damage, 7);
  assert.ok(r.kick > 0.8);
  manager.damageEnemy(e, 3, origin, '#ffffff');
  step(0.01);
  assert.ok(r.parts.head.rotation.x > 0.06);
  assert.equal(e.hp, 42);
});

test('destroying one instance frees its bone texture without losing another instance or leaking cached detail levels', () => {
  const { manager, spawn } = setup();
  const a = spawn('gunship'),
    b = spawn('gunship');
  assert.equal(a.bot.armor.geometry, b.bot.armor.geometry);
  assert.notEqual(a.bot.skeleton, b.bot.skeleton);
  a.bot.skeleton.computeBoneTexture();
  let textures = 0,
    meshes = 0;
  a.bot.skeleton.boneTexture.addEventListener('dispose', () => textures++);
  for (const pair of Object.values(b.bot.models))
    for (const g of Object.values(pair)) g.addEventListener('dispose', () => meshes++);
  a.hp = 0;
  manager.update(0.01, player, spire, cam, silent);
  assert.equal(textures, 1);
  assert.equal(meshes, 0);
  assert.equal(manager.enemies[0], b);
  manager.clear();
  manager.clear();
  assert.equal(meshes, 4);
  assert.equal(manager.bots.models.size, 0);
});

test('palm scorch follows the struck plate on a translated rig and disappears on despawn', () => {
  const { manager, spawn } = setup();
  const enemy = spawn('scout', new T.Vector3(10, 0, 0));
  manager.fireRepulsor(origin, new T.Vector3(1, 0, 0), '#ffffff', 1);
  const mark = manager.playerProjectiles[0].laser;
  manager.update(0.05, player, spire, cam, silent);
  assert.ok(mark.stamp.visible && mark.mount.isBone);
  const before = mark.stamp.position.clone();
  mark.mount.position.y += 0.15;
  manager.palmLaser.update(0.01);
  assert.ok(mark.stamp.position.distanceTo(before) > 0.1);
  enemy.hp = 0;
  manager.update(0.01, player, spire, cam, silent);
  assert.equal(mark.stamp.visible, false);
});
