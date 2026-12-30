import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { ARMOR_PRESETS, SAMURAI_PRESETS } from './src/game/armors.js';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { CombatManager } from './src/game/enemies.js';
import { RivalShot } from './src/game/rivalShot.js';

const variants = SAMURAI_PRESETS.filter(a => a.frame.design !== 'Shogun');

function setup(armor, hz = 60) {
  const scene = new Scene(), camera = new PerspectiveCamera();
  const sound = new Proxy({}, { get: () => () => {} });
  const vfx = new VFXManager(scene);
  const p = new IronManPlayer(scene, vfx, sound);
  p.applyArmor({ ...armor, id: 'custom-' + armor.id });
  p.reset(new Vector3());
  p.respawnAnimTimer = 0;
  function step() {
    p.fixedStep(1 / hz, {}, camera);
    p.applyInterpolation(1);
    return p.consumeCombatEvents();
  }
  return { p, step, camera, vfx, scene, sound };
}

for (const armor of variants) {
  const design = armor.frame.design;
  test(design + ' draws for guard, hides for a finisher and reuses the set after a swap', () => {
    const { p, step, camera, vfx, scene, sound } = setup(armor);
    step();
    assert.equal(p.weapons.cache.size, 0);
    p.guard.press(p);
    step();
    const weapons = p.weapons.group;
    assert.ok(weapons.visible);
    assert.equal(weapons.children.length, design === 'Oni' ? 1 : 2);
    assert.equal(p.sword.active, false);
    if (design !== 'Oni') assert.equal(weapons.children[0].geometry, weapons.children[1].geometry);
    const combat = new CombatManager(scene, vfx, sound);
    combat.spawnEnemy('scout', new Vector3(0, 2, -6));
    const shot = new RivalShot('breaker', p, combat.enemies[0], camera, combat);
    assert.equal(weapons.visible, false);
    shot.restore();
    assert.ok(weapons.visible);
    p.stepArmoryIdle(1 / 60);
    assert.equal(weapons.visible, false);
    step();
    p.applyArmor(ARMOR_PRESETS[0]);
    assert.equal(weapons.visible, false);
    p.applyArmor(armor);
    step();
    assert.equal(p.weapons.group, weapons);
    assert.equal(p.weapons.cache.size, 1);
    p.reset(new Vector3());
    assert.equal(weapons.visible, false);
  });

  test(design + ' has one contact at the moving weapon tip per combo beat at 30, 60 and 120 Hz', () => {
    for (const hz of [30, 60, 120]) {
      const { p, step } = setup(armor, hz);
      const contacts = [];
      for (let i = 0; i < 4; i++) {
        p.grounded = true;
        assert.ok(p.triggerMelee({}));
        do {
          for (const event of step()) {
            if (!event.type.startsWith('melee_')) continue;
            contacts.push(event.type);
            assert.equal(event.weapon, design);
            assert.equal(event.cut, null);
            assert.ok(!p.parts.armL.blade.visible && !p.parts.armR.blade.visible);
            const { group, tip } = p.weapons.cache.get(design);
            const lead = p.weapons.lead;
            const weapon = group.children[lead];
            const hand = (lead ? p.parts.armL : p.parts.armR).hand;
            const grip = hand.localToWorld(new Vector3(0, -0.055, 0));
            assert.ok(weapon.getWorldPosition(new Vector3()).distanceTo(grip) < 1e-5);
            assert.ok(event.limbPos.distanceTo(weapon.localToWorld(tip.clone())) < 1e-5);
          }
        } while (p.meleeCooldown > 0);
      }
      assert.deepEqual(contacts, ['melee_jab', 'melee_cross', 'melee_heavy', 'melee_spin']);
      for (let i = 0; i < hz; i++) step();
      assert.equal(p.weapons.group.visible, false);
    }
  });

  test(design + ' keeps Z power beats separate from melee damage', () => {
    const { p, step } = setup(armor);
    assert.ok(p.powers.start(p));
    const beats = [];
    for (let i = 0; i < 100; i++) {
      for (const event of step()) {
        assert.equal(event.type, 'suitPower');
        beats.push(event.beat);
        assert.equal(Boolean(p.weapons.group?.visible), design !== 'Oni');
        assert.equal(p.weapons.strike, null);
      }
    }
    assert.deepEqual(beats, design === 'Oni' ? [0] : [0, 1, 2]);
    assert.ok(!p.weapons.group?.visible);
  });
}

test('Low uses fewer streaks for a Raijin strike', () => {
  function emitted(low) {
    const { p, step, vfx } = setup(variants.find(a => a.frame.design === 'Raijin'));
    vfx.effects.low = low;
    p.triggerMelee({});
    for (let i = 0; i < 15; i++) step();
    return vfx.effects.cursor;
  }
  assert.ok(emitted(true) < emitted(false));
});
