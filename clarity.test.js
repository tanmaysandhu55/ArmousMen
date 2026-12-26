import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { CombatManager } from './src/game/enemies.js';
import { createHintTimer } from './src/game/controls.js';
import { VFXManager } from './src/game/vfx.js';

test('the short beam still pierces distant targets and keeps the entire destruction ray', () => {
  const vfx = new VFXManager(new Scene());
  const damage = [];
  let ray;
  const combat = {
    enemies: [],
    vfx,
    sound: { playUnibeam() {} },
    damageEnemy(enemy, amount) { damage.push([enemy.mesh.position.z, amount]); },
    destructibles: { shatterAt(...args) { ray = args[5]; } },
  };
  const fire = () => CombatManager.prototype.fireUnibeam.call(
    combat, new Vector3(), new Vector3(0, 0, 1), '#5ce1ff', 31,
  );
  assert.equal(fire(), 0);
  const pulse = vfx.beams[0];
  assert.equal(pulse.mesh.geometry.parameters.height, 48);
  assert.ok(pulse.mesh.geometry.parameters.radiusBottom < 0.4);
  vfx.update(0.2);
  assert.equal(vfx.beams.length, 0);
  assert.equal(pulse.mesh.parent, null);
  combat.enemies = [242, 25, 270].map((z) => ({
    mesh: { position: new Vector3(0, 0, z) }, cfg: { radius: 1 },
  }));
  assert.equal(fire(), 2);
  assert.deepEqual(damage, [[242, 31], [25, 31]]);
  assert.equal(vfx.beams[0].mesh.geometry.parameters.height, 243);
  assert.equal(ray.distance(), 260);
  vfx.clear();
  assert.equal(vfx.beams.length, 0);
});

test('jet ribbons clear the camera quickly without shortening missile exhaust', () => {
  const vfx = new VFXManager(new Scene());
  const origin = new Vector3();
  const dir = new Vector3(0, 0, -1);
  vfx.spawnTrail(origin, '#ffffff', 0.3, dir, true);
  vfx.spawnTrail(origin, '#ffffff', 0.3, dir);
  const [jet, , missile] = vfx.particles;
  assert.ok(jet.startScale < missile.startScale && jet.streakLen < missile.streakLen);
  vfx.update(0.1);
  assert.equal(vfx.particles.length, 2);
  assert.ok(vfx.particles.includes(missile));
  vfx.clear();
});

test('control hints expire after ten active seconds and refresh on demand', () => {
  for (const fps of [30, 60, 144]) {
    const classes = new Set();
    const hud = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
    const hints = createHintTimer(hud);
    hints.show();
    for (let i = 1; i < 10 * fps; i++) hints.advance(1 / fps);
    assert.equal(classes.size, 0);
    hints.advance(1 / fps);
    assert.ok(classes.has('hints-expired'));
    hints.show();
    hints.advance(9);
    hints.show();
    hints.advance(9.9);
    assert.equal(classes.size, 0);
    hints.advance(0.11);
    assert.ok(classes.has('hints-expired'));
  }
});
