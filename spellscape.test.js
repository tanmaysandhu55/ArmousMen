import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { ARMOR_PRESETS } from './src/game/armors.js';
import { getSuitVfxProfile } from './src/game/suitModel.js';
import { MultiverseController, MULTIVERSE_THEMES, cycleThemeIndex } from './src/game/multiverse.js';
import { DestructibleManager } from './src/game/destructibles.js';
import { IronManPlayer } from './src/game/player.js';
import { VFXManager } from './src/game/vfx.js';
import { CombatManager } from './src/game/enemies.js';
import { WEAPON_MODES, LANDING_TIERS } from './src/game/combatConfig.js';

function mockVfx() {
  const calls = [];
  return {
    calls,
    spawnRing() {},
    spawnSpark() {},
    spawnExplosion() {},
    spawnDebrisBreakup() {},
    spawnInkSmoke() {},
    spawnDiamondShards() {},
    spawnLandingDust() {},
    spawnHeelSparks() {},
    spawnHeroLanding() {},
    spawnTrail() {},
    spawnSpeedStreak() {},
    spawnChargeSwirl() {},
    spawnAnamorphicFlare() {},
    spawnMeleeArc() {},
    spawnShockwaveDome() {},
    spawnSingularity(...args) {
      calls.push({ type: 'singularity', args });
    },
    setSkyDomeLock() {},
    showSlamTarget() {},
  };
}

function mockSound() {
  return {
    setThrusterLevel() {},
    playExplosion() {},
    playDodge() {},
    playEquip() {},
    playUnibeam() {},
    playMissile() {},
    playMelee() {},
    playRepulsor() {},
    playHit() {},
    playBlock() {},
    playParry() {},
  };
}

test('per-suit VFX signatures distinguish Classic, Stealth, and Nanotech suits', () => {
  const classic = getSuitVfxProfile(ARMOR_PRESETS.find((a) => a.id === 'mk4-vanguard'));
  const stealth = getSuitVfxProfile(ARMOR_PRESETS.find((a) => a.id === 'mk5-nighthawk'));
  const nano = getSuitVfxProfile(ARMOR_PRESETS.find((a) => a.id === 'mk7-interceptor'));

  assert.equal(classic.key, 'classic');
  assert.equal(classic.blastColor, '#fbbf24');
  assert.equal(classic.ribbonColor, '#5ce1ff');

  assert.equal(stealth.key, 'stealth');
  assert.equal(stealth.blastColor, '#a855f7');
  assert.equal(stealth.morphWings, false);

  assert.equal(nano.key, 'nanotech');
  assert.equal(nano.morphWings, true);
  assert.equal(nano.bladeColor, '#ff2e54');
});

test('multiverse theme index cycles Sunny -> Neon Cyber -> Red-Rock Canyon cleanly', () => {
  assert.equal(MULTIVERSE_THEMES.length, 3);
  assert.equal(MULTIVERSE_THEMES[0].key, 'sunny');
  assert.equal(MULTIVERSE_THEMES[1].key, 'cyber');
  assert.equal(MULTIVERSE_THEMES[2].key, 'canyon');
  assert.equal(cycleThemeIndex(0), 1);
  assert.equal(cycleThemeIndex(1), 2);
  assert.equal(cycleThemeIndex(2), 0);
});

test('weapon wheel exports all 5 distinct combat modes', () => {
  const keys = WEAPON_MODES.map((m) => m.key);
  assert.deepEqual(keys, ['repulsor', 'missile', 'blade', 'singularity', 'unibeam']);
});

test('destructible city props shatter under blasts and rebuild cleanly on KeyL restore', () => {
  const scene = new THREE.Scene();
  const mgr = new DestructibleManager(scene, null);
  mgr.populateArcCity([
    new THREE.Vector3(40, 24, -40),
    new THREE.Vector3(-40, 28, -40),
  ]);
  assert.ok(mgr.props.length >= 6);
  const targetProp = mgr.props[0];

  const broken = mgr.shatterAt(targetProp.center, 4.5, new THREE.Vector3(0, 1, 0), mockVfx(), mockSound());
  assert.ok(broken >= 1);
  assert.equal(targetProp.intact, false);
  assert.equal(targetProp.mesh.visible, false);
  assert.equal(mgr.damagedCount, broken);

  const restored = mgr.rebuildAll(mockVfx(), mockSound());
  assert.equal(restored, broken);
  assert.equal(targetProp.intact, true);
  assert.equal(targetProp.mesh.visible, true);
  assert.equal(mgr.damagedCount, 0);
  mgr.update(0.5);
  assert.equal(targetProp.mesh.scale.y, 1);
});

test('player supports visor drop, multiverse pose, singularity event, and momentum medium landing', () => {
  const scene = new THREE.Scene();
  const player = new IronManPlayer(scene, mockVfx(), mockSound(), null);
  player.applyArmor(ARMOR_PRESETS[0], false, true);
  assert.ok(player.visorDropTimer > 0.5);

  player.triggerMultiversePose();
  assert.ok(player.multiversePoseTimer > 0.5);

  const cam = new THREE.PerspectiveCamera(58, 1, 0.1, 1000);
  const fired = player.triggerSingularity(cam);
  assert.equal(fired, true);
  const evs = player.consumeCombatEvents();
  assert.ok(evs.some((e) => e.type === 'singularity'));

  // Simulate falling fast enough for medium-tier momentum landing WITHOUT hard damage
  player.grounded = false;
  player.wasGrounded = false;
  player.airTime = 0.6;
  player.prevVel.set(20, -LANDING_TIERS.mediumSpeed - 1.0, 0);
  player.velocity.set(20, -LANDING_TIERS.mediumSpeed - 1.0, 0);
  player.physics = {
    moveCharacter: (d) => ({
      x: d.x,
      y: d.y,
      z: d.z,
      nextFeetX: player.currPhysicsPos.x + d.x,
      nextFeetY: 0,
      nextFeetZ: player.currPhysicsPos.z + d.z,
      grounded: true,
    }),
    setPlayerFeetPosition() {},
  };

  player.fixedStep(1 / 60, { forward: false, backward: false, left: false, right: false, up: false, down: false, boost: false }, cam, []);
  const postLand = player.consumeCombatEvents();
  assert.ok(postLand.some((e) => e.type === 'medium_landing'));
  assert.ok(player.mediumLandingTimer > 0);
  assert.ok(Math.hypot(player.velocity.x, player.velocity.z) > 12, 'horizontal momentum preserved across medium touchdown');

  // Verify camera bank decays back toward 0 when grounded/non-flight and melee cancels slide override
  player.cameraBankRoll = 0.12;
  for (let i = 0; i < 30; i++) {
    player.fixedStep(1 / 60, { forward: false, backward: false, left: false, right: false, up: false, down: false, boost: false }, cam, []);
  }
  assert.ok(Math.abs(player.cameraBankRoll) < 0.02, 'camera bank roll recovers cleanly when grounded');

  player.mediumLandingTimer = 0.4;
  player.mediumLandingMode = 'slide';
  assert.equal(player.triggerMelee({ down: false }, null), true);
  assert.equal(player.mediumLandingTimer, 0);
  assert.equal(player.mediumLandingMode, 'none');
});

test('rebuildAll lifts overlapping player above rebuilt props cleanly', () => {
  const scene = new THREE.Scene();
  const mgr = new DestructibleManager(scene, null);
  mgr.populateArcCity([new THREE.Vector3(35, 18, -35)]);
  const prop = mgr.props[0];
  mgr.shatterAt(prop.center, 4, new THREE.Vector3(0, 1, 0), mockVfx(), mockSound());
  let liftedY = null;
  mgr.rebuildAll(mockVfx(), mockSound(), (y) => { liftedY = y; }, prop.pos.clone());
  assert.ok(liftedY > prop.pos.y + prop.size.y * 0.9);
});

test('singularity clamps above street level when aimed down & barrage missiles retarget living enemies', () => {
  const scene = new THREE.Scene();
  const vfx = new VFXManager(scene);
  vfx.spawnSingularity(new THREE.Vector3(0, 3, 0), new THREE.Vector3(0, -1, 0), '#a855f7');
  for (let i = 0; i < 20; i++) vfx.update(1 / 60);
  assert.ok(vfx.singularities[0].root.position.y >= 1.4, 'singularity stops above ground surface');

  const combat = new CombatManager(scene, vfx, mockSound(), null, null);
  combat.spawnEnemy('scout', new THREE.Vector3(40, 15, 0), 1);
  combat.spawnEnemy('scout', new THREE.Vector3(60, 15, 0), 1);
  const deadTarget = combat.enemies[0];
  const aliveTarget = combat.enemies[1];
  combat.fireMissileSalvo(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, 1, 0), 2, '#5ce1ff', 25, [deadTarget], true);
  deadTarget.hp = 0; // Primary target dies mid-climb
  combat.playerProjectiles.forEach((p) => { p.life = 0.5; });
  combat.update(1 / 60, { position: new THREE.Vector3(), hp: 100, isDying: false, guard: null }, new THREE.Vector3(0, 19, -12), new THREE.PerspectiveCamera(), {
    onEnemyKilled() {},
    onSpireHit() {},
  });
  const liveMissiles = combat.playerProjectiles.filter((p) => p.kind === 'missile');
  assert.ok(liveMissiles.length > 0);
  assert.equal(liveMissiles[0].target, aliveTarget);
});

test('portal requires a crossing, catches fast passes and resets without a phantom shift', () => {
  const mv = new MultiverseController(new THREE.Scene(), null, {});
  const pass = (x, z, dt = 0.016) => mv.update(dt, 0, new THREE.Vector3(x, 43, z));
  pass(0, -89);
  pass(0, -89, 3);
  assert.equal(mv.themeIndex, 0);
  pass(10, -89);
  pass(10, -95);
  assert.equal(mv.themeIndex, 0);
  pass(0, -110);
  pass(0, -70);
  assert.equal(mv.themeIndex, 1);
  assert.equal(mv.triggerShift(null), null);
  pass(0, -90, 3);
  assert.equal(mv.themeIndex, 1);
  mv.reset();
  pass(0, -96);
  assert.equal(mv.themeIndex, 0);
  assert.deepEqual(mv.currWeights, MULTIVERSE_THEMES[0].weights);
});

test('wheel preserves combo and charge windows, then pod animation launches once', () => {
  const player = new IronManPlayer(new THREE.Scene(), mockVfx(), mockSound());
  player.applyArmor(ARMOR_PRESETS[0], false, true);
  const camera = new THREE.PerspectiveCamera();
  const step = () => player.fixedStep(1 / 60, {}, camera, []);
  player.weaponWheelOpen = true;
  player.meleeComboWindow = player.boostChainTimer = 0.1;
  for (let i = 0; i < 12; i++) step();
  assert.equal(player.meleeComboWindow, 0.1);
  assert.equal(player.boostChainTimer, 0.1);
  player.weaponWheelOpen = false;
  const targets = [{hp: 42}];
  assert.ok(player.triggerMissiles(targets));
  assert.equal(player.triggerMissiles(), false);
  for (let i = 0; i < 7; i++) step();
  assert.equal(player.consumeCombatEvents().length, 0);
  for (let i = 0; i < 26; i++) step();
  const events = player.consumeCombatEvents().filter(e => e.type === 'missiles');
  assert.equal(events.length, 1);
  assert.equal(events[0].targets, targets);
  assert.equal(player.barrageTargets, null);
});

test('barrage leaves sequentially, and boost credit requires a hit', () => {
  const scene = new THREE.Scene();
  const combat = new CombatManager(scene, new VFXManager(scene), mockSound());
  const player = {position: new THREE.Vector3(), hp: 100};
  const camera = new THREE.PerspectiveCamera();
  let hits = 0;
  const step = () => combat.update(1/60, player, new THREE.Vector3(), camera, {
    onBoostHit: () => hits++, onEnemyKilled() {}, onSpireHit() {},
  });
  const start = new THREE.Vector3(0, 10, 0);
  const forward = new THREE.Vector3(0, 0, -1);
  combat.fireMissileSalvo(start, forward, 4, '#5ce1ff', 12, [], true);
  step();
  assert.equal(combat.playerProjectiles.filter(p => p.mesh.visible).length, 1);
  step();
  assert.equal(combat.playerProjectiles.filter(p => p.mesh.visible).length, 2);
  combat.spawnEnemy('scout', new THREE.Vector3(0, 10, -5), 1);
  combat.fireRepulsor(start, forward.clone().negate(), '#ffd166', 5, true);
  step();
  assert.equal(hits, 0);
  combat.fireRepulsor(start, forward, '#ffd166', 5, true);
  step();
  step();
  assert.equal(hits, 1);
});

test('gravity trap anchors to roofs, draws a stunned drone and a kiosk into orbit, and releases resources', () => {
  for (const hz of [30, 60, 120]) {
    const scene = new THREE.Scene();
    const vfx = new VFXManager(scene);
    const manager = new DestructibleManager(scene);
    manager.populateArcCity();
    const prop = manager.props[0];
    const center = prop.center.clone().add(new THREE.Vector3(8, 10, 0));
    const combat = new CombatManager(scene, vfx, mockSound());
    combat.destructibles = manager;
    combat.spawnEnemy('scout', center.clone().add(new THREE.Vector3(14, 0, 0)), 1);
    const enemy = combat.enemies[0];
    const hp = enemy.hp;
    const physics = {surfaceBelow: () => 4};
    vfx.spawnSingularity(center, new THREE.Vector3(0, -1, 0));
    const s = vfx.singularities[0];
    vfx.update(0.75, physics, combat.enemies, combat, false);
    assert.equal(s.life, 0);
    assert.equal(prop.intact, true);
    const tick = () => vfx.update(1/hz, physics, combat.enemies, combat);
    for (let i = 0; i < hz; i++) tick();
    assert.ok(Math.abs(s.groundVortex.position.y + s.root.position.y - 4.12) < 0.001);
    assert.ok(enemy.stunTimer > 0 && enemy.mesh.position.distanceTo(s.root.position) < 12);
    assert.ok(Math.abs(enemy.mesh.position.z - center.z) > 0.5);
    assert.ok(!prop.intact && prop.mesh.visible && prop.mesh.position.distanceTo(prop.pos) > 1);
    for (let i = 0; i < hz * 2; i++) tick();
    assert.ok(enemy.hp < hp);
    assert.equal(vfx.singularities.length, 0);
    assert.equal(s.root.parent, null);
    assert.equal(prop.mesh.visible, false);
    manager.rebuildAll();
    manager.update(0.7);
    assert.deepEqual(prop.mesh.position, prop.pos);
    assert.equal(prop.mesh.rotation.y, 0);
    assert.equal(prop.mesh.scale.y, 1);
    assert.equal(manager.pulses.length, 0);
  }
});

test('a distant facade breaks on the beam path and restores without a new wall collider', () => {
  const mgr = new DestructibleManager(new THREE.Scene());
  const anchors = DestructibleManager.facadeAnchors([
    {tag: 'building', x: 0, y: 15, z: -106, h: 30, w: 12, d: 14},
  ]);
  mgr.populateArcCity([], anchors);
  const facade = mgr.props.find(p => p.kind === 'facade');
  assert.equal(facade.collider, null);
  const beam = new THREE.Line3(new THREE.Vector3(0, 17, 0), new THREE.Vector3(0, 17, -260));
  assert.equal(mgr.shatterAt(new THREE.Vector3(), 5, null, null, null, beam), 1);
  assert.equal(facade.mesh.visible, false);
  assert.equal(mgr.rebuildAll(), 1);
  assert.equal(mgr.rebuildAll(), 0);
  mgr.update(1);
  assert.ok(facade.mesh.visible && facade.mesh.scale.y === 1);
});

test('suit rig closes the visor, spreads both arms, blooms wings and holds a tapped micro-jet', () => {
  const scene = new THREE.Scene();
  const vfx = new VFXManager(scene);
  const player = new IronManPlayer(scene, vfx, mockSound());
  player.applyArmor(ARMOR_PRESETS.find(a => a.id === 'mk9-starburst'), false, true);
  player.reset(new THREE.Vector3(0, 80, 0));
  player.respawnAnimTimer = 0;
  player.grounded = player.wasGrounded = false;
  player.jetFlight = true;
  player.velocity.set(0, 0, -52);
  const camera = new THREE.PerspectiveCamera();
  const step = (input = {}) => player.fixedStep(1 / 60, input, camera, []);
  const parts = player.parts;
  player.triggerMultiversePose();
  step({right: true});
  assert.ok(parts.faceplatePivot.rotation.x < -0.8);
  assert.equal(parts.eyeL.parent, parts.faceplatePivot);
  assert.ok(parts.nanoWings.visible && parts.orbitalRingGroup.visible);
  step();
  assert.ok(parts.microJets.shoulderL.grp.visible && !parts.microJets.shoulderR.grp.visible);
  for (let i = 0; i < 17; i++) step();
  assert.ok(parts.armL.shoulder.rotation.z < -0.9 && parts.armR.shoulder.rotation.z > 0.9);
  assert.ok(!parts.microJets.calfL.grp.visible);
  for (let i = 0; i < 25; i++) step({right: true, boost: true});
  assert.ok(Math.abs(parts.faceplatePivot.rotation.x) < 0.001 && player.visorLockedEmitted);
  assert.ok(!parts.orbitalRingGroup.visible);
  assert.ok(player.cameraBankRoll > 0.01 && player.cameraBankRoll <= THREE.MathUtils.degToRad(8));
  step({backward: true});
  assert.ok(parts.microJets.calfL.grp.visible && parts.microJets.calfR.grp.visible);
  player.rig.updateMatrixWorld(true);
  player.rig.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)));
});

test('holding forward and boost cannot undo a dive and hitstop starts on the contact pose', () => {
  const scene = new THREE.Scene();
  const player = new IronManPlayer(scene, new VFXManager(scene), mockSound());
  player.applyArmor(ARMOR_PRESETS[0]);
  player.reset(new THREE.Vector3(0, 8, 0));
  player.respawnAnimTimer = 0;
  player.grounded = player.wasGrounded = false;
  player.jetFlight = true;
  player.velocity.z = -35;
  assert.ok(player.triggerMelee({down:true}));
  const camera = new THREE.PerspectiveCamera();
  for (let i = 0; i < 30 && !player.grounded; i++) {
    player.fixedStep(1/60, {forward: true, boost: true}, camera, []);
    assert.equal(player.jetFlight, false);
  }
  const slam = player.consumeCombatEvents().find(e => e.type === 'melee_slam');
  assert.equal(slam?.hitstop, LANDING_TIERS.heroHitstop);
  assert.ok(player.parts.pelvisPivot.position.y < 0.7);
  assert.ok(player.parts.legL.knee.rotation.x > 1);
});

test('gentle touchdown puffs at both boots and a medium roll turns around the hips', () => {
  for (const impact of [4, 12]) {
    const fx = mockVfx();
    const rings = [];
    fx.spawnRing = (pos) => rings.push(pos);
    const player = new IronManPlayer(new THREE.Scene(), fx, mockSound());
    player.applyArmor(ARMOR_PRESETS[0]);
    player.grounded = player.wasGrounded = false;
    player.respawnAnimTimer = 0;
    player.airTime = 0.8;
    player.velocity.set(0, -impact, -8);
    player.physics = {
      moveCharacter: d => ({...d, nextFeetX: 0, nextFeetY: 0, nextFeetZ: player.currPhysicsPos.z + d.z, grounded: true}),
      setPlayerFeetPosition() {},
    };
    const cam = new THREE.PerspectiveCamera();
    const step = () => player.fixedStep(1/60, {}, cam, []);
    step();
    if (impact < LANDING_TIERS.mediumSpeed) {
      assert.equal(rings.length, 2);
      assert.ok(rings[0].distanceTo(rings[1]) > 0.1);
      assert.equal(player.mediumLandingMode, 'none');
    } else {
      assert.equal(player.mediumLandingMode, 'roll');
      for (let n = 0; n < 13; n++) step();
      assert.ok(player.parts.pelvisPivot.rotation.x > Math.PI * 0.8);
      assert.ok(Math.abs(player.rig.rotation.x) < Math.PI / 2);
      assert.ok(player.velocity.z < -5);
      for (let n = 0; n < 18; n++) step();
      assert.equal(player.parts.pelvisPivot.rotation.x, 0);
    }
  }
});
