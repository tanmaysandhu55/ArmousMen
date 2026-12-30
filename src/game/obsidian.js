import * as THREE from 'three';
import { RIVAL, SCENES } from './combatConfig.js';
import { buildObsidian, poseObsidian } from './obsidianModel.js';

// A single rival owns its rig and scratch vectors for the entire encounter.
export function createObsidian(cfg, pos, hpMult) {
  const rig = buildObsidian(cfg);
  rig.group.position.copy(pos);
  const maxHp = Math.round(cfg.hp * hpMult);
  const enemy = {
    type: 'obsidian',
    cfg,
    mesh: rig.group,
    rig,
    hullMat: rig.hullMat,
    warnMesh: rig.warnMesh,
    hp: maxHp,
    maxHp,
    vel: new THREE.Vector3(),
    hitFlash: 0,
    stunTimer: 0,
    brain: {
      age: 0,
      side: 1,
      enraged: false,
      next: 'blast',
      attack: null,
      target: new THREE.Vector3(),
      locked: new THREE.Vector3(),
      goal: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      origin: new THREE.Vector3(),
      end: new THREE.Vector3(),
    },
  };
  enter(enemy, 'orbit', RIVAL.openingDelay);
  poseObsidian(enemy);
  return enemy;
}

function enter(e, state, duration) {
  const b = e.brain;
  b.state = state;
  b.time = b.duration = duration;
  e.warningActive = state === 'charge';
}

export function stunObsidian(e) {
  enter(e, 'stunned', e.stunTimer);
  poseObsidian(e);
}

export function repelObsidian(e, away, physics) {
  const b = e.brain;
  b.origin.copy(e.mesh.position);
  b.end.copy(b.origin).addScaledVector(away, SCENES.rivalPush);
  b.end.y += 2.5;
  if (physics) b.end.copy(physics.castCameraSphere(b.origin, b.end));
  enter(e, 'repelled', SCENES.rivalPushTime);
}

export function rivalStatus(e) {
  const b = e.brain;
  return statusLabels[b.state === 'charge' ? b.attack : b.state];
}

const statusLabels = {
  blast: 'BLAST',
  beam: 'RIFT BEAM',
  orbit: 'TRACKING',
  stunned: 'STUNNED',
  recover: 'RECOVERING',
  repelled: 'KNOCKBACK',
  block: 'BLOCKING',
  dash: 'DASH STRIKE',
  dodge: 'EVADING',
};

function recover(e) {
  enter(e, 'recover', RIVAL.recovery / (e.brain.enraged ? RIVAL.enrageMultiplier : 1));
}

// Keep melee and beam in the same contact-time queue as incoming projectiles.
function strike(combat, e, damage, contactTime) {
  const b = e.brain;
  combat.pendingHits.push({ attack: b.attack, source: e, damage, point: b.target, vel: b.direction, contactTime });
}

function fire(combat, e, contactTime) {
  const b = e.brain;
  const pos = e.mesh.position;
  if (b.attack === 'dash') {
    b.direction.subVectors(b.locked, pos).normalize();
    const reach = Math.max(0, pos.distanceTo(b.locked) - 2.45);
    b.end.copy(pos).addScaledVector(b.direction, reach);
    b.end.y = Math.max(b.end.y, b.locked.y + 1.05);
    // The city sphere sweep excludes the player and loose debris.
    if (combat.physics) b.end.copy(combat.physics.castCameraSphere(pos, b.end));
    b.origin.copy(pos);
    const speed = RIVAL.dash.speed * (b.enraged ? RIVAL.enrageMultiplier : 1);
    enter(e, 'dash', Math.max(0.12, pos.distanceTo(b.end) / speed));
    combat.vfx.spawnRing(pos, e.cfg.color, 3, 0.22, b.end);
    return;
  }
  if (b.attack === 'blast') {
    // Fire from the extended palm, along the direction shown by the warning.
    e.rig.arms[1].localToWorld(b.origin.set(0, -1.65, 0.09));
    combat._fireEnemyBolt(e, b.locked, b.origin);
    combat.vfx.spawnMuzzleFlash(b.origin, e.cfg.color, 1.35);
    combat.sound.playRepulsor();
  } else {
    b.direction.subVectors(b.locked, pos).normalize();
    b.end.copy(pos).addScaledVector(b.direction, RIVAL.beam.range);
    if (combat.physics) b.end.copy(combat.physics.castCameraSphere(pos, b.end));
    // Leave b.end intact for the wall-clipped hit test below.
    const reach = Math.min(pos.distanceTo(b.end), pos.distanceTo(b.target) + 4);
    combat.vfx.spawnBeam(pos, pos.clone().addScaledVector(b.direction, reach), e.cfg.color, 0.32, 0.18);
    combat.sound.playUnibeam();
    const along = b.goal.subVectors(b.target, pos).dot(b.direction);
    b.goal.copy(pos).addScaledVector(b.direction, along);
    if (
      along >= 0 &&
      along <= pos.distanceTo(b.end) &&
      b.goal.distanceTo(b.target) <= RIVAL.beam.radius
    ) {
      strike(combat, e, RIVAL.beam.damage, contactTime);
    }
  }
  recover(e);
}

export function updateObsidian(combat, e, player, dt) {
  const b = e.brain;
  const pos = e.mesh.position;
  if (!player.powers?.cloak) {
    b.target.copy(player.position);
    b.target.y += 1.3;
  }
  b.age += dt;
  e.hitFlash = Math.max(0, e.hitFlash - dt);
  if (!b.enraged && e.hp < e.maxHp * 0.5) {
    b.enraged = true;
    b.next = 'beam';
    combat.vfx.spawnRing(pos, e.cfg.color, 6, 0.42, b.target);
  }
  const speed = b.enraged ? RIVAL.enrageMultiplier : 1;
  const contactTime = Math.min(b.time, dt);
  b.time = Math.max(0, b.time - dt);
  if (b.state === 'stunned') {
    e.stunTimer = b.time;
    if (!b.time) enter(e, 'orbit', e.cfg.fireInterval / speed);
  } else if (b.state === 'repelled') {
    pos.lerpVectors(b.origin, b.end, 1 - (b.time / b.duration) ** 3);
    e.mesh.lookAt(b.target);
    if (!b.time) recover(e);
  } else if (b.state === 'orbit') {
    // Circle the player's current altitude and close the gap before winding up.
    b.direction.subVectors(pos, b.target);
    const distance = b.direction.length();
    b.direction.y = 0;
    if (b.direction.lengthSq() < 0.001) b.direction.z = 1;
    b.direction.normalize();
    const radius = b.next === 'dash' ? 22 : 31;
    b.goal.copy(b.target).addScaledVector(b.direction, radius);
    const strafe = b.attack ? 11 : 2;
    b.goal.x += b.side * b.direction.z * strafe;
    b.goal.z -= b.side * b.direction.x * strafe;
    b.goal.y += 5 + Math.sin(b.age * 1.6) * 2.2;
    e.vel
      .subVectors(b.goal, pos)
      .multiplyScalar(2.5 * speed)
      .clampLength(0, e.cfg.speed * speed);
    pos.addScaledVector(e.vel, dt);
    e.mesh.lookAt(b.target);
    if (!b.time && !player.powers?.cloak && distance <= 46 && distance > 9 && !player.isDying && player.hp > 0) {
      b.attack = b.next;
      b.next = b.attack === 'blast' ? 'dash' : b.attack === 'dash' && b.enraged ? 'beam' : 'blast';
      b.locked.copy(b.target);
      e.vel.set(0, 0, 0);
      enter(e, 'charge', RIVAL[b.attack].warning);
    }
  } else if (b.state === 'charge') {
    const lockTime = b.attack === 'beam' ? RIVAL.beam.lockTime : b.attack === 'dash' ? 0.21 : 0.12;
    if (b.time > lockTime) b.locked.copy(b.target);
    e.mesh.lookAt(b.locked);
    e.rig.guide.scale.z = RIVAL.beam.range;
    if (!b.time) fire(combat, e, contactTime);
  } else if (b.state === 'dash') {
    pos.lerpVectors(b.origin, b.end, 1 - b.time / b.duration);
    if (!b.time) {
      if (
        pos.distanceTo(b.target) <= RIVAL.dash.reach &&
        (!combat.physics ||
          combat.physics.castCameraSphere(pos, b.target).distanceToSquared(b.target) < 0.01) &&
        b.goal.subVectors(b.target, pos).dot(b.direction) > 0
      ) {
        strike(combat, e, RIVAL.dash.damage, contactTime);
      } else {
        combat.sound.playMelee(true);
      }
      recover(e);
    }
  } else if (b.state === 'recover' && !b.time) {
    if (b.attack === 'dash') enter(e, 'block', RIVAL.blockDuration);
    else {
      b.side *= -1;
      b.origin.copy(pos);
      b.direction.subVectors(pos, b.target);
      b.direction.y = 0;
      if (b.direction.lengthSq() < 1e-6) b.direction.set(0, 0, 1);
      else b.direction.normalize();
      b.end
        .set(b.direction.z, 0, -b.direction.x)
        .multiplyScalar(b.side * RIVAL.dodgeDistance)
        .add(pos);
      enter(e, 'dodge', RIVAL.dodgeDuration / speed);
    }
  } else if (b.state === 'dodge') {
    const t = 1 - b.time / b.duration;
    pos.lerpVectors(b.origin, b.end, t * t * (3 - 2 * t));
    if (!b.time) enter(e, 'orbit', e.cfg.fireInterval / speed);
  } else if (b.state === 'block') {
    e.mesh.lookAt(b.target);
    if (!b.time) enter(e, 'orbit', e.cfg.fireInterval / speed);
  }
  poseObsidian(e);
}
