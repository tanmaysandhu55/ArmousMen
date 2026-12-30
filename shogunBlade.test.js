import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { ARMOR_PRESETS, SAMURAI_PRESETS } from './src/game/armors.js';
import { IronManPlayer } from './src/game/player.js';
import { CombatManager } from './src/game/enemies.js';
import { VFXManager } from './src/game/vfx.js';
import { COMBAT, GUARD } from './src/game/combatConfig.js';
import { PETAL } from './src/game/combatBatch.js';

function setup() {
  const scene = new Scene(), vfx = new VFXManager(scene), camera = new PerspectiveCamera();
  const sound = new Proxy({}, { get: () => () => {} });
  const p = new IronManPlayer(scene, vfx, sound);
  p.applyArmor({ ...SAMURAI_PRESETS[0], id: 'custom-shogun' });
  p.reset(new Vector3());
  p.respawnAnimTimer = 0;
  const m = new CombatManager(scene, vfx, sound, null, p.meteor);
  const kills = [];
  function bot(x, z, type = 'scout') {
    m.spawnEnemy(type, new Vector3(x, 1.35, z));
    const b = m.enemies.at(-1);
    b.stunTimer = 3;
    return b;
  }
  function step() {
    p.fixedStep(1 / 60, {}, camera);
    p.applyInterpolation(1);
  }
  function tick() {
    m.update(1 / 60, p, new Vector3(80, 20, 50), camera,
      { onEnemyKilled: e => kills.push(e), onSpireHit() {} });
  }
  function strike(ev) {
    return m.performMeleeStrike(ev.origin, ev.forward, 5.8, 5, COMBAT.melee.jab.damage,
      26, '#ffbb44', camera, ev.cut);
  }
  function bolt(source) {
    m._fireEnemyBolt(source, p.position);
    const shot = m.enemyProjectiles.at(-1);
    shot.mesh.position.set(0, 1.3, -2.4);
    shot.vel.set(0, 0, 78);
  }
  return { p, m, step, tick, bot, strike, kills, bolt, vfx };
}

test('Shogun carries one sheathed sword, draws to the hand and restores it on swaps', () => {
  const { p, step } = setup();
  step();
  const model = p.sword.model;
  assert.ok(model.saya.visible && !model.display.visible);
  assert.ok(p.triggerMelee({}));
  assert.equal(p.sword.cycle(p), undefined);
  for (let i = 0; i < 6; i++) step();
  const grip = p.parts.armR.hand.localToWorld(new Vector3(0, -0.055, 0));
  assert.ok(model.display.visible && model.display.getWorldPosition(new Vector3()).distanceTo(grip) < 1e-5);
  assert.ok(!p.parts.armL.blade.visible && !p.parts.armR.blade.visible);
  const [ev] = p.consumeCombatEvents();
  assert.ok(ev.limbPos.distanceTo(model.tip(new Vector3())) < 1e-5);
  assert.equal(ev.cut.stance, 'Wind');
  for (let i = 0; i < 13; i++) step();
  assert.ok(ev.cut.sheathed && !model.display.visible);
  p.applyArmor(ARMOR_PRESETS[0]);
  assert.ok(!model.saya.visible);
  assert.equal(p.sword.cycle(p), undefined);
  p.applyArmor(SAMURAI_PRESETS[0]);
  step();
  assert.equal(model, p.sword.model);
  assert.ok(model.saya.visible);
});

test('Wind hits a wider arc and Mountain reaches farther, without hits behind the pilot or through walls', () => {
  for (const stance of ['Wind', 'Mountain']) {
    const { p, m, bot, strike } = setup();
    const wide = bot(7, -3), far = bot(0, -11.4), rear = bot(0, 2), blocked = bot(-1, -5);
    m.physics = { palmSurface: (_, dir) => dir.x < 0 };
    if (stance === 'Mountain') assert.equal(p.sword.cycle(p), stance);
    p.sword.start('jab');
    const result = strike({ origin: new Vector3(0, 1.35, 0), forward: new Vector3(0, 0, -1), cut: p.sword.cut });
    assert.equal(result.hitCount, 1);
    assert.equal(wide.hp < wide.maxHp, stance === 'Wind');
    assert.equal(far.hp < far.maxHp, stance === 'Mountain');
    assert.equal(rear.hp, rear.maxHp);
    assert.equal(blocked.hp, blocked.maxHp);
  }
});

for (const action of ['sheath', 'early kill', 'clear']) {
  test('Moon handles ' + action + ' without duplicate damage or awards', () => {
    const { p, m, bot, step, tick, strike, kills, vfx } = setup();
    p.sword.cycle(p);
    assert.equal(p.sword.cycle(p), 'Moon');
    const e = bot(0, -6);
    e.hp = COMBAT.melee.jab.damage;
    assert.ok(p.triggerMelee({}));
    for (let i = 0; i < 6; i++) step();
    const [ev] = p.consumeCombatEvents();
    assert.equal(strike(ev).hitCount, 1);
    tick();
    assert.equal(e.hp, COMBAT.melee.jab.damage);
    assert.equal(m.pendingCuts.length, 1);
    if (action === 'early kill') m.damageEnemy(e, 99, e.mesh.position, '#ffaaaa');
    if (action === 'clear') m.clear();
    for (let i = 0; i < 13; i++) { step(); tick(); }
    assert.equal(m.pendingCuts.length, 0);
    assert.equal(kills.length, action === 'clear' ? 0 : 1);
    assert.equal(vfx.effects.slots.some(s => s.kind === PETAL && s.duration > 0), action === 'sheath');
    if (action === 'sheath') assert.equal(e.finalHit.attack, 'laser');
  });
}

test('perfect G returns the incoming damage via a real projectile, a late block never returns one', () => {
  for (const mode of ['perfect', 'late', 'wall', 'other suit']) {
    const { p, m, bot, tick, bolt } = setup();
    if (mode === 'other suit') p.applyArmor(ARMOR_PRESETS[0]);
    const e = bot(0, -12);
    p.guard.press(p);
    if (mode === 'late') p.guard.advance(GUARD.parryWindow + 0.01);
    if (mode === 'wall') m.physics = { palmSurface: () => true };
    bolt(e);
    tick();
    assert.equal(m.enemyProjectiles.length, 0);
    assert.equal(m.playerProjectiles.length, Number(mode === 'perfect'));
    assert.equal(p.hp < p.maxHp, mode === 'late');
    for (let i = 0; i < 6; i++) tick();
    assert.equal(e.hp, e.maxHp - (mode === 'perfect' ? e.cfg.damage : 0));
  }
});
