import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { WaveManager } from './src/game/waves.js';
import { CombatManager } from './src/game/enemies.js';
import {
  ARMOR_PRESETS,
  loadCustomArmors,
  saveCustomArmors,
  saveSelectedArmorId,
  loadSelectedArmorId,
} from './src/game/armors.js';
import { buildSculptedSuitRig, applySuitAppearance } from './src/game/suitModel.js';
const noop = () => {},
  fx = new Proxy({}, { get: () => noop });
const wave = () => new WaveManager({ enemies: [] }, fx, noop);
const combat = () => new CombatManager(new Scene(), fx, fx);
const storage = { getItem: () => null, setItem: noop };
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
test('storage denied or invalid', () => {
  storage.getItem = () => {
    throw Error('blocked');
  };
  try {
    assert.equal(wave().bestWave, 1);
    storage.getItem = () => 'NaN';
    assert.equal(wave().bestScore, 0);
    storage.getItem = () => JSON.stringify([null, {}, ARMOR_PRESETS[0]]);
    assert.deepEqual(loadCustomArmors(), [ARMOR_PRESETS[0]]);
  } finally {
    storage.getItem = () => null;
  }
});
test('wave rewards cannot reverse defeat', () => {
  for (const [hp, core] of [
    [0, 90],
    [90, 0],
    [50, 100],
  ]) {
    const w = wave(),
      player = { hp, maxHp: 100 };
    w.coreHp = core;
    w.update(0.01, player);
    assert.equal(w.coreHp, hp && core ? 165 : core);
    assert.equal(player.hp, hp && core ? 78 : hp);
  }
});
test('projectile crosses player at low FPS', () => {
  for (const fps of [10, 30, 60, 144]) {
    const m = combat(),
      p = {
        position: new Vector3(),
        hp: 100,
        takeDamage(n) {
          this.hp -= n;
        },
      };
    m.enemyProjectiles.push({
      mesh: { position: new Vector3(-5, 1.3, 0) },
      life: 0,
      maxLife: 1,
      vel: new Vector3(100, 0, 0),
      damage: 10,
      pool: [],
    });
    for (let i = 0; i < Math.ceil(fps / 10); i++)
      m.update(1 / fps, p, new Vector3(90, 0, 0), new PerspectiveCamera(), fx);
    assert.equal(p.hp, 90);
  }
});
test('repulsor and missile hit the first target on the shot path', () => {
  for (const kind of ['repulsor', 'missile']) {
    const m = combat();
    for (const x of [11, 5]) m.spawnEnemy('scout', new Vector3(x, 0, 0));
    m.fireRepulsor(new Vector3(), new Vector3(1, 0, 0), '#ffffff', 10);
    const shot = m.playerProjectiles[0];
    shot.kind = kind;
    if (kind === 'missile') shot.vel.x = 118;
    m.update(
      0.1,
      { position: new Vector3(100, 0, 0) },
      new Vector3(90, 0, 0),
      new PerspectiveCamera(),
      fx,
    );
    assert.deepEqual(
      m.enemies.map((e) => e.hp),
      [45, 35],
    );
    assert.equal(m.playerProjectiles.length, 0);
  }
});
test('restart disposes private geometry exactly once', () => {
  const m = combat(),
    counts = new Map();
  for (const type of ['scout', 'interceptor', 'gunship', 'dreadnought'])
    m.spawnEnemy(type, new Vector3());
  m.group.traverse((o) => {
    const g = o.geometry;
    if (!g || counts.has(g)) return;
    counts.set(g, 0);
    g.addEventListener('dispose', () => counts.set(g, counts.get(g) + 1));
  });
  m.clear();
  m.clear();
  for (const [g, n] of counts) assert.equal(n, g === m.warnGeo ? 0 : 1);
});
test('3D rig material colors follow suit selection', () => {
  const { rig, parts, materials } = buildSculptedSuitRig(ARMOR_PRESETS[0].colors);
  for (const { colors, frame } of ARMOR_PRESETS) {
    applySuitAppearance(rig, materials, parts, colors, frame);
    for (const k of ['primary', 'secondary', 'accent', 'glow'])
      assert.equal('#' + materials[k].color.getHexString(), colors[k].toLowerCase());
  }
});
import R from '@dimforge/rapier3d-compat';
import { PhysicsWorld, CHARACTER_PHYSICS_CONFIG } from './src/game/physics.js';
import { IronManPlayer } from './src/game/player.js';

test('Rapier landing, wall contact and close camera obstruction', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 }),
    scene = new Scene();
  const pw = new PhysicsWorld(world, scene, fx, fx);
  pw._addFixedBox(0, -1, 0, 50, 1, 50);
  pw._addFixedBox(5, 5, 0, 0.5, 5, 50);
  const player = new IronManPlayer(scene, fx, fx);
  player.initPhysics(pw, new Vector3(0, 3, 0));
  const suit = structuredClone(ARMOR_PRESETS[0]);
  player.applyArmor(suit);
  const initial = pw.playerCollider;
  for (let i = 0; i < 100; i++) {
    suit.colors.primary = '#1234' + i.toString(16).padStart(2, '0');
    player.applyArmor(suit);
    assert.equal(pw.playerCollider, initial);
  }
  suit.frame.bulk += 0.1;
  player.applyArmor(suit);
  assert.notEqual(pw.playerCollider, initial);
  world.step();

  for (let i = 0; i < 90; i++) {
    pw.moveCharacter(new Vector3(0, -0.2, 0));
    world.step();
  }
  assert.ok(Math.abs(pw.playerBody.translation().y - pw.playerCenterOffset) < 0.05);
  for (let i = 0; i < 20; i++) {
    pw.moveCharacter(new Vector3(1, 0, 0), false);
    world.step();
  }
  const edge = pw.playerBody.translation().x + pw.capsuleRadius;
  assert.ok(edge <= 4.501 && edge > 4.35);
  const camera = pw.castCameraSphere(new Vector3(3.8, 2, 0), new Vector3(9, 2, 0));
  assert.ok(camera.x >= 3.8 && camera.x <= 4.12);
  world.free();
});
import { createControls } from './src/game/controls.js';
test('held aliases and focus loss', () => {
  const { input, key, reset } = createControls();
  key('KeyW', true);
  key('ArrowUp', true);
  key('KeyW', false);
  assert.equal(input.forward, true);
  key('ShiftLeft', true);
  input.firing = true;
  reset();
  assert.ok(Object.values(input).every((v) => v === false));
  key('KeyW', true);
  key('KeyW', false);
  assert.equal(input.forward, false);
});
test('save wave reached before a kill, then restart', () => {
  const records = new Map();
  storage.getItem = (key) => records.get(key);
  storage.setItem = (key, value) => records.set(key, value);
  try {
    const m = combat(),
      w = new WaveManager(m, fx, noop);
    w.reset();
    assert.equal(m.enemies.length, 5);
    w.registerKill(m.enemies[0]);
    m.clear();
    const player = { hp: 80, maxHp: 100 };
    w.update(0.01, player);
    for (let i = 0; i < 33; i++) w.update(0.1, player);
    assert.equal(w.wave, 2);
    assert.equal(wave().bestWave, 2);
    assert.equal(wave().bestScore, w.score);
    m.clear();
    w.reset();
    assert.equal(w.score, 0);
    assert.equal(w.bestWave, 2);
    m.clear();
  } finally {
    storage.getItem = () => null;
    storage.setItem = noop;
  }
});
test('damage, cooldowns, missile targets, reset and pool reuse', () => {
  const p = new IronManPlayer(new Scene(), fx, fx);
  p.applyArmor(ARMOR_PRESETS[0]);
  p.reset(new Vector3());
  p.takeDamage(12);
  assert.equal(p.hp, p.maxHp - 12);
  for (const fire of ['triggerUnibeam', 'triggerMissiles']) {
    assert.equal(p[fire](), true);
    assert.equal(p[fire](), false);
  }
  p.reset(new Vector3());
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.triggerMissiles(), true);
  assert.equal(p.triggerUnibeam(), true);
  const m = combat();
  m.spawnEnemy('scout', new Vector3(20, 0, 0));
  m.spawnEnemy('scout', new Vector3(8, 0, 0));
  const launch = () => m.fireMissileSalvo(new Vector3(), new Vector3(1, 0, 0), 4, '#ffffff', 20);
  launch();
  assert.equal(m.playerProjectiles[0].target, m.enemies[1]);
  const first = new Set(m.playerProjectiles.map((p) => p.mesh));
  m.clear();
  launch();
  assert.ok(m.playerProjectiles.every((p) => first.has(p.mesh)));
  m.clear();
});
test('fixed-step flight and landing at different display rates', async () => {
  await R.init();
  const results = [];
  for (const fps of [30, 60, 144]) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 }),
      scene = new Scene();
    try {
      const pw = new PhysicsWorld(world, scene, fx, fx);
      pw._addFixedBox(0, -1, 0, 500, 1, 500);
      const p = new IronManPlayer(scene, fx, fx),
        pos = new Vector3(0, 0.02, 0);
      p.initPhysics(pw, pos);
      p.applyArmor(ARMOR_PRESETS[0]);
      p.reset(pos);
      world.step();
      const { input } = createControls(),
        camera = new PerspectiveCamera();
      const dt = CHARACTER_PHYSICS_CONFIG.fixedTimestep;
      let acc = 0;
      function simulate(seconds) {
        for (let frame = 0; frame < fps * seconds; frame++) {
          acc += 1 / fps;
          while (acc + 1e-10 >= dt) {
            p.fixedStep(dt, input, camera);
            pw.step(dt);
            acc -= dt;
          }
          p.applyInterpolation(acc / dt);
        }
      }
      simulate(1);
      p.toggleJetFlight();
      input.forward = true;
      input.up = true;
      simulate(2);
      const top = p.currPhysicsPos.clone();
      assert.ok(top.y > 1 && Math.abs(top.z) > 1);
      results.push(top);
      input.up = input.forward = false;
      p.toggleJetFlight();
      simulate(7);
      assert.ok(p.grounded && Math.abs(p.currPhysicsPos.y) < 0.1);
    } finally {
      world.free();
    }
  }
  for (const pos of results) assert.ok(pos.distanceTo(results[0]) < 0.001);
});

test('custom suit colors and selected ID survive a storage round trip', () => {
  const records = new Map();
  storage.getItem = (key) => records.get(key);
  storage.setItem = (key, value) => records.set(key, value);
  try {
    const suit = structuredClone(ARMOR_PRESETS[0]);
    suit.id = 'custom-1';
    suit.name = 'A < B';
    suit.colors = { primary: '#123456', secondary: '#abcdef', accent: '#001122', glow: '#ee3344' };
    saveCustomArmors([suit]);
    saveSelectedArmorId(suit.id);
    const [saved] = loadCustomArmors();
    assert.deepEqual(saved, suit);
    assert.equal(loadSelectedArmorId(), saved.id);
    const { rig, materials, parts } = buildSculptedSuitRig(ARMOR_PRESETS[0].colors);
    applySuitAppearance(rig, materials, parts, saved.colors, saved.frame);
    for (const [k, color] of Object.entries(saved.colors))
      assert.equal('#' + materials[k].color.getHexString(), color);
  } finally {
    storage.getItem = () => null;
    storage.setItem = noop;
  }
});
