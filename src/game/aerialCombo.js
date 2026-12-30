import { Vector3 } from 'three';
import { AERIAL } from './combatConfig.js';

const delta = new Vector3();
const center = new Vector3();
const next = { launch: 'pursuit', pursuit: 'axe' };

function available(e) {
  return e?.hp > 0 && e.mesh.parent && !e.thrown && !e.grippedBy && !e.frozen && !e.roarTime &&
    (e.type === 'scout' || e.type === 'interceptor' || e.type === 'gunship');
}

function visible(physics, origin, target) {
  delta.subVectors(target.mesh.position, origin);
  const distance = delta.length();
  return distance > 0.01 && !physics?.palmSurface?.(origin, delta.normalize(), distance);
}

// Pin only the bot that was actually launched. An interrupted or missed
// follow-up never falls back to a different target or an automatic dive.
export function cancelAir(p) {
  if (!p.airCombo) return;
  if (!p.meleeHitTriggered) {
    p.velocity.clampLength(0, 10);
    p.meleeTimer = 0;
    p.meleeMode = 'none';
  }
  p.airCombo = null;
  p.meleeBufferedInput = p.meleeBufferedTarget = null;
}

export function checkAir(p) {
  const chain = p.airCombo;
  if (!chain) return;
  const { target, mode } = chain;
  if (!available(target) || ((chain.connected || mode !== 'launch') && !target.airMotion) ||
      p.guard.active || p.meteor.phase || p.powers.cast || p.isDying || p.hp <= 0) cancelAir(p);
}

export function chooseAir(p, input, target) {
  if (input.down || input.boost || p.takeoffPendingLift) {
    cancelAir(p);
    return null;
  }
  if (p.airCombo) {
    if (!p.airCombo.connected || !p.airCombo.target.airMotion) return false;
    target = p.airCombo.target;
  } else {
    if (!input.forward || input.backward || p.meleeComboStep || !available(target) ||
        target.airMotion || target.stunTimer > 0) return null;
  }
  center.copy(p.currPhysicsPos);
  center.y += 1.35;
  const mode = p.airCombo ? next[p.airCombo.mode] : 'launch';
  const reach = mode === 'launch' ? AERIAL.startRange : AERIAL.chaseRange;
  const tooFar = center.distanceTo(target.mesh.position) > reach + target.cfg.radius;
  if (tooFar && !p.airCombo) return null;
  if (tooFar || !visible(p.physics, center, target)) {
    cancelAir(p);
    return false;
  }
  p.airCombo = { target, mode, connected: false };
  p.jumpBufferTimer = p.coyoteTimer = 0;
  if (mode !== 'launch') {
    p.grounded = false;
    p.takeoffFrames = 2;
    p.vfx.spawnRing(center, p.armor.colors.glow, 2.6, 0.18, null, true);
  }
  return mode;
}

// Supply velocity to the existing kinematic controller. Never teleport either
// the capsule or the camera, and never change the player's flight toggle.
export function steerAir(p, dt) {
  const chain = p.airCombo;
  if (!chain || p.meleeHitTriggered) return false;
  const { target, mode } = chain;
  delta.subVectors(target.mesh.position, p.currPhysicsPos);
  const horizontal = Math.hypot(delta.x, delta.z);
  if (horizontal > 0.01) p.facingYaw = Math.atan2(-delta.x, -delta.z);
  const gap = Math.min(horizontal, target.cfg.radius + 0.95);
  const remaining = Math.max(dt, p.meleeHitAt - (p.meleeDuration - p.meleeTimer) + dt);
  delta.x += Math.sin(p.facingYaw) * gap;
  delta.z += Math.cos(p.facingYaw) * gap;
  delta.y -= mode === 'axe' ? 0.76 : 1.55;
  if (mode === 'launch' && p.grounded) delta.y = 0;
  p.velocity.copy(delta).divideScalar(remaining).clampLength(0, AERIAL.speed);
  return true;
}

function suspend(combat, target, mode) {
  const drop = mode === 'axe';
  const distance = drop ? -AERIAL.drop : mode === 'launch' ? AERIAL.lift : AERIAL.relaunch;
  const pos = target.mesh.position;
  const travel = combat.physics?.verticalBotTravel?.(pos, target.cfg.radius, distance) ?? distance;
  target.vel.set(0, 0, 0);
  target.airMotion = null;
  if (Math.abs(travel) < 0.35) return;
  target.airMotion = { start: pos.y, travel, time: 0, duration: drop ? AERIAL.dropTime : AERIAL.window };
  target.warningActive = target.warnMesh.visible = false;
  target.warningTimer = 0;
  target.fireTimer = target.cfg.fireInterval;
}

export function advanceAirTarget(e, dt) {
  const motion = e.airMotion;
  if (!motion) return false;
  if (e.frozen || e.roarTime || e.stunTimer > 0) {
    e.airMotion = null;
    return false;
  }
  motion.time = Math.min(motion.duration, motion.time + dt);
  const t = motion.time / motion.duration;
  const drop = motion.travel < 0;
  const offset = drop ? 1 - (1 - t) ** 2 : 4 * t * (1 - t);
  const pos = e.mesh.position;
  const y = motion.start + offset * motion.travel;
  e.vel.y = dt > 0 ? (y - pos.y) / dt : 0;
  pos.y = y;
  if (t >= 1) {
    e.airMotion = null;
    e.vel.set(0, 0, 0);
  }
  return true;
}

// Contact is single-target. Damage, charge, deaths and score stay on the
// ordinary melee path. A blocked chase or failed range check does no damage.
export function resolveAirStrike(combat, p, ev, damage, color) {
  const { mode, target } = ev.air;
  if (p.airCombo !== ev.air || combat.cinematics?.active || !available(target) ||
      !combat.enemies.includes(target) ||
      (mode !== 'launch' && !target.airMotion) ||
      ev.origin.distanceTo(target.mesh.position) > target.cfg.radius + AERIAL.contact ||
      !visible(combat.physics, ev.origin, target)) {
    if (p.airCombo === ev.air) cancelAir(p);
    return 0;
  }
  const pos = target.mesh.position;
  const point = pos.clone().lerp(ev.limbPos, 0.46);
  const impulse = new Vector3(0, mode === 'axe' ? -48 : 26, 0);
  combat.damageEnemy(target, damage, point, color, impulse, true, 'punch');
  combat.vfx.effects?.melee?.(point, color);
  combat.vfx.onStreetIncident?.(point, 1.15, false);
  if (target.hp > 0) suspend(combat, target, mode);
  if (mode === 'axe' || target.hp <= 0 || !target.airMotion) cancelAir(p);
  else ev.air.connected = true;
  return 1;
}
