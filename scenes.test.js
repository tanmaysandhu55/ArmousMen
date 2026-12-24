import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { IronManPlayer } from './src/game/player.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { CombatManager } from './src/game/enemies.js';
import { VFXManager } from './src/game/vfx.js';
import { RivalScenes } from './src/game/rivalScenes.js';
import { SCENES, RIVAL } from './src/game/combatConfig.js';

const dt = 1 / 60;
function setup(practice = false, armor = ARMOR_PRESETS[0]) {
  const scene = new Scene(),
    camera = new PerspectiveCamera(58, 16 / 9, 0.1, 500);
  const vfx = new VFXManager(scene),
    calls = [];
  const sound = new Proxy({}, { get: (_, key) => () => calls.push(key) });
  const p = new IronManPlayer(scene, vfx, sound);
  p.applyArmor(armor);
  p.reset(new Vector3(4, 1, -5));
  const core = new Vector3(120, 8, 23);
  const m = new CombatManager(scene, vfx, sound);
  const c = new RivalScenes(m, p, camera);
  const e = m.spawnRival(p, core, 1, practice);
  const killed = [];
  const tick = () =>
    m.update(dt, p, core, camera, {
      onEnemyKilled: (x) => killed.push(x),
      onSpireHit: () => assert.fail('core damage'),
    });
  const dash = () =>
    m.resolveEnemyHit(p, e, RIVAL.dash.damage, p.position, new Vector3(0, 0, 1), 0, 'dash');
  const skip = () => {
    c.key('Enter', false);
    c.step(dt);
    assert.ok(!c.active);
  };
  const intro = () => {
    assert.ok(c.beginIfNeeded());
    assert.equal(c.kind, 'entrance');
    skip();
  };
  const clash = () => {
    intro();
    assert.equal(dash(), 'clash');
    assert.ok(c.beginIfNeeded());
    assert.equal(c.kind, 'clash');
  };
  return { scene, camera, vfx, p, m, c, e, killed, tick, dash, skip, intro, clash, calls };
}
function run(c, fps = 60, frame = () => {}) {
  let n = 0;
  while (c.active && n < fps * 7) {
    c.step(1 / fps);
    if (c.active) frame();
    n++;
  }
  assert.ok(!c.active);
  assert.ok(n / fps >= 3 && n / fps <= 6);
  assert.ok(Math.abs(n / fps - SCENES[c.kind]) <= 1 / fps + 1e-6);
}
test('entrance pauses AI, shots and both damage directions and restores camera and poses', () => {
  const { m, p, e, c, camera, tick, vfx } = setup();
  camera.position.set(3, 4, 9);
  camera.lookAt(p.position);
  const before = camera.clone(),
    from = e.mesh.position.clone(),
    rot = e.mesh.quaternion.clone();
  m.spawnEnemy('scout', new Vector3(2, 3, 6));
  const other = m.enemies[1],
    start = other.mesh.position.clone();
  m._fireEnemyBolt(other, p.position);
  m.enemyProjectiles[0].mesh.position.copy(p.position);
  m.startShockwave(other.mesh.position, '#ffffff');
  assert.ok(c.beginIfNeeded());
  run(c, 60, () => {
    tick();
    assert.equal(m.resolveEnemyHit(p, e, 12, p.position, new Vector3(0, 0, 1)), 'paused');
    m.damageEnemy(e, 10, e.mesh.position, '#ffffff');
    assert.equal(p.hp, p.maxHp);
    assert.equal(e.hp, e.maxHp);
    assert.equal(m.shockwave.elapsed, 0);
    assert.equal(m.enemyProjectiles[0].life, 0);
    assert.deepEqual(other.mesh.position, start);
    assert.equal(vfx.group.visible, false);
  });
  assert.deepEqual(e.mesh.position, from);
  assert.ok(e.mesh.quaternion.angleTo(rot) < 1e-6);
  assert.deepEqual(camera.position, before.position);
  assert.ok(camera.quaternion.angleTo(before.quaternion) < 1e-6);
  assert.equal(camera.fov, before.fov);
  assert.equal(vfx.group.visible, true);
  assert.ok(!c.beginIfNeeded());
  tick();
  assert.ok(p.hp < p.maxHp);
});

test('live dash collision triggers once and tap victory pushes Obsidian away at 30, 60 and 144 FPS', () => {
  for (const fps of [30, 60, 144]) {
    const { p, e, c, tick, intro, dash, calls } = setup();
    intro();
    e.brain.next = 'dash';
    for (let i = 0; i < 300 && !e.clashPending; i++) tick();
    assert.ok(e.clashPending);
    assert.equal(p.hp, p.maxHp);
    assert.ok(c.beginIfNeeded());
    const start = e.mesh.position.clone();
    let next = SCENES.tapStart + 0.12;
    run(c, fps, () => {
      if (c.time >= next) {
        c.key('KeyV', false);
        next += 0.28;
      }
    });
    assert.equal(c.result, 'player');
    assert.equal(c.taps, SCENES.tapsToWin);
    assert.equal(calls.filter((x) => x === 'playMelee').length, 1);
    assert.equal(e.brain.state, 'repelled');
    for (let i = 0; i < 30; i++) tick();
    assert.ok(e.mesh.position.distanceTo(start) > 10);
    assert.equal(dash(), 'hit');
    assert.ok(!c.beginIfNeeded());
  }
});
test('held V and taps outside the clash window do not win, loss applies a single impulse without damage', () => {
  const { p, c, clash } = setup();
  clash();
  c.key('KeyV', false);
  run(c, 60, () => {
    c.key('KeyV', true);
    if (c.time > SCENES.tapEnd) c.key('KeyV', false);
  });
  assert.equal(c.taps, 0);
  assert.equal(c.result, 'rival');
  assert.ok(p.velocity.z > 20);
  assert.equal(p.hp, p.maxHp);
  assert.ok(!c.beginIfNeeded());
});
test('guard, parry, dodge and a missed dash preserve the next clash opportunity', () => {
  const { p, c, intro, dash, e, tick } = setup();
  intro();
  p.dodgeInvulnTimer = 0.2;
  assert.equal(dash(), 'dodge');
  p.dodgeInvulnTimer = 0;
  p.guard.press(p);
  assert.equal(dash(), 'parry');
  assert.equal(dash(), 'block');
  p.guard.release();
  for (let i = 0; i < 400; i++) {
    tick();
    if (e.brain.state === 'dash') {
      p.position.x += 12;
      break;
    }
  }
  for (let i = 0; i < 36; i++) tick();
  assert.ok(!c.beginIfNeeded());
  assert.ok(!e.clashed);
});
test('Enter skips an unresolved clash neutrally, restores joints and releases impact resources', () => {
  const { p, c, m, clash, skip } = setup();
  const original = p.rig.position.clone(),
    arm = p.parts.armR.shoulder.quaternion.clone(),
    count = m.group.children.length;
  clash();
  c.step(1);
  c.key('KeyV', false);
  const burst = c.shot.burst;
  let releases = 0;
  for (const resource of [burst.geometry, burst.material])
    resource.addEventListener('dispose', () => releases++);
  skip();
  assert.equal(c.result, null);
  assert.equal(releases, 2);
  assert.equal(m.group.children.length, count);
  assert.deepEqual(p.rig.position, original);
  assert.ok(p.parts.armR.shoulder.quaternion.angleTo(arm) < 1e-6);
  assert.equal(p.velocity.length(), 0);
  assert.ok(!c.beginIfNeeded());
});
test('lethal hit waits for the slow-motion finisher, then cleanup and scoring happen exactly once', () => {
  for (const practice of [false, true])
    for (const skipped of [false, true]) {
      const { m, e, c, tick, killed, intro, skip } = setup(practice);
      intro();
      m.damageEnemy(e, e.maxHp, e.mesh.position, '#ffffff');
      tick();
      assert.equal(m.rival, e);
      assert.ok(c.beginIfNeeded());
      assert.equal(c.kind, 'finisher');
      if (skipped) skip();
      else
        run(c, 60, () => {
          tick();
          assert.equal(killed.length, 0);
          assert.equal(m.rival, e);
        });
      assert.equal(e.finished, true);
      assert.ok(!c.beginIfNeeded());
      tick();
      tick();
      assert.equal(killed.length, practice ? 0 : 1);
      assert.equal(m.rival, null);
      assert.equal(e.mesh.parent, null);
    }
});
test('suit palms and rival fists meet in frame for each preset, without moving the player body', () => {
  for (const armor of ARMOR_PRESETS) {
    const { p, c, e, camera, clash } = setup(false, armor);
    const pos = p.position.clone(),
      feet = p.currPhysicsPos.clone();
    clash();
    run(c, 30, () => {
      camera.updateMatrixWorld();
      for (const head of [
        p.parts.head.getWorldPosition(new Vector3()),
        e.rig.torso.localToWorld(new Vector3(0, 1.25, 0)),
      ]) {
        head.project(camera);
        assert.ok(Math.abs(head.x) < 0.9 && Math.abs(head.y) < 0.84 && Math.abs(head.z) < 1);
      }
      if (c.acceptingTaps) {
        const palm = p.parts.armR.palmGlow.getWorldPosition(new Vector3());
        const fist = e.rig.arms[0].localToWorld(new Vector3(0, -1.63, 0.07));
        assert.ok(palm.distanceTo(fist) < 0.002);
      }
      assert.deepEqual(p.position, pos);
      assert.deepEqual(p.currPhysicsPos, feet);
    });
  }
});

test('clearing combat during a clash restores the camera and allows a new entrance', () => {
  const { p, c, m, camera, clash, vfx } = setup();
  const initial = camera.position.clone();
  clash();
  c.step(1);
  m.clear();
  assert.equal(c.active, false);
  assert.equal(m.rival, null);
  assert.equal(vfx.group.visible, true);
  assert.deepEqual(camera.position, initial);
  m.spawnRival(p, new Vector3(90, 0, 0));
  assert.ok(c.beginIfNeeded());
  assert.equal(c.kind, 'entrance');
  c.cancel();
});
