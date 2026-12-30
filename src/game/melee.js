import { cancelAir, checkAir, chooseAir } from './aerialCombo.js';
import { Vector3 } from 'three';
import { COMBAT, SWORD } from './combatConfig.js';

// Each branch inherits the damage, cooldown, reach and stagger of its combo slot.
const moves = {
  launch:  { profile: 'jab', duration: 0.24, hit: 0.14, tilt: 1.3, bank: 1.3, label: 'LIFT OFF' },
  pursuit: { profile: 'cross', duration: 0.28, hit: 0.19, tilt: -0.36, bank: -0.36, label: 'AIR CROSS' },
  axe:     { profile: 'kick', duration: 0.44, hit: 0.20, tilt: -1.41, bank: -1.41, reverse: true, label: 'AXE KICK' },
  jab:     { profile: 'jab',   duration: 0.28, hit: 0.10, forward: 14, tilt: 0.35 },
  cross:   { profile: 'cross', duration: 0.32, hit: 0.13, forward: 16, tilt: -0.45, reverse: true },
  heavy:   { profile: 'heavy', duration: 0.46, hit: 0.18, forward: 18, tilt: 0.85 },
  spin:    { profile: 'spin',  duration: 0.50, hit: 0.20, forward: 22, tilt: 0.08, label: 'BLADE STORM' },
  sweep:   { profile: 'heavy', duration: 0.46, hit: 0.18, forward: 10, side: -12, tilt: -0.22, bank: -0.22, reverse: true, label: 'LOW SWEEP' },
  cyclone: { profile: 'spin',  duration: 0.50, hit: 0.20, forward: 14, tilt: 0.21, bank: 0.21, reverse: true, label: 'CYCLONE KICK' },
  rising:  { profile: 'heavy', duration: 0.46, hit: 0.18, forward: 16, side: 9, tilt: 1.14, bank: 1.14, label: 'RISING EDGE' },
  twin:    { profile: 'spin',  duration: 0.50, hit: 0.20, forward: 22, tilt: 0.76, bank: 0.76, label: 'TWIN FANG' },
  kick:    { profile: 'kick',  duration: 0.42, hit: 0.14, tilt: 0.85 },
  slam:    { profile: 'slam',  duration: 0.70, hit: 0 },
};
const routes = {
  neutral: ['jab', 'cross', 'heavy', 'spin'],
  left:    ['jab', 'cross', 'sweep', 'cyclone'],
  right:   ['jab', 'cross', 'rising', 'twin'],
};

export function meleeInput(input) {
  return {
    down: !!input.down, left: !!input.left, right: !!input.right,
    forward: !!input.forward, backward: !!input.backward, boost: !!input.boost,
  };
}

export function breakCombo(p) {
  cancelAir(p);
  p.meleeBufferedInput = p.meleeBufferedTarget = null;
  p.meleeComboStep = p.meleeComboWindow = 0;
  p.meleeRoute = 'neutral';
}

export function tickMelee(p, dt) {
  p.meleeCooldown = Math.max(0, p.meleeCooldown - dt);
  p.meleeTimer = Math.max(0, p.meleeTimer - dt);
  if (p.meleeTimer <= 0 && !p.aerialSlamActive) p.meleeMode = 'none';
  checkAir(p);
  if (p.weaponWheelOpen) return;
  p.meleeComboWindow = Math.max(0, p.meleeComboWindow - dt);
  if (!p.meleeComboWindow) p.meleeComboStep = 0;
  if (p.meleeBufferedInput && p.meleeCooldown <= 0 && (!p.airCombo || p.airCombo.connected)) {
    const input = p.meleeBufferedInput, target = p.meleeBufferedTarget;
    p.meleeBufferedInput = p.meleeBufferedTarget = null;
    // The ground may have been reached while waiting for recovery.
    if (!input.airDive || !p.grounded) p.triggerMelee(input, target);
  }
}

function chooseMove(p, input) {
  // Preserve beat four through the uppercut hop, unless explicitly diving or flying.
  // Recovery outlasts the pose. Check the route, not the active animation.
  const link = p.meleeRoute === 'neutral' && p.meleeComboStep === 3 &&
    p.meleeComboWindow >= COMBAT.comboWindow - COMBAT.melee.heavy.cooldown - 0.12 &&
    !p.jetFlight && !input.down;
  if (!p.grounded && !link) {
    breakCombo(p);
    return input.down || Math.hypot(p.velocity.x, p.velocity.z) < 10 ? 'slam' : 'kick';
  }
  p.meleeComboStep = p.meleeComboStep % 4 + 1;
  if (p.meleeComboStep === 1) p.meleeRoute = 'neutral';
  if (p.meleeComboStep === 3) {
    p.meleeRoute = !!input.left === !!input.right ? 'neutral' : input.left ? 'left' : 'right';
  }
  p.meleeComboWindow = COMBAT.comboWindow;
  return routes[p.meleeRoute][p.meleeComboStep - 1];
}

export function startMelee(p, input, target) {
  if (p.grip?.target || p.meteor.phase || p.powers.cast || p.guard.active || p.isDying || !p.armor ||
      p.aerialSlamActive || p.dodgeTimer > 0.08) return false;
  if (p.meleeCooldown > 0) {
    // Accept one early follow-up during a chain. Preserve the direction
    // sampled on that tap even if the player releases strafe and taps again.
    const linking = p.meleeComboStep > 0 && p.meleeComboStep < 4;
    const ready = linking || p.meleeCooldown <= 0.28 || (p.meleeHitTriggered && p.meleeMode !== 'slam');
    if (ready && (!p.meleeBufferedInput || input.down)) {
      p.meleeBufferedInput = meleeInput(input);
      p.meleeBufferedInput.airDive = input.down && !p.grounded;
      p.meleeBufferedTarget = target;
    }
    return false;
  }
  p.meleeBufferedInput = p.meleeBufferedTarget = null;
  const air = chooseAir(p, input, target);
  if (air === false) return false;
  if (air) target = p.airCombo.target;
  p.mediumLandingTimer = 0;
  p.mediumLandingMode = 'none';
  const dir = new Vector3();
  if (target?.hp > 0) {
    dir.copy(target.mesh.position).sub(p.currPhysicsPos);
    dir.y -= 1.35;
  }
  const locked = dir.lengthSq() > 0.01 && dir.length() <= 22 + (target?.cfg?.radius ?? 0);
  if (locked) {
    dir.normalize();
    p.facingYaw = Math.atan2(-dir.x, -dir.z);
  } else {
    p.facingYaw = p.yaw;
    dir.set(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch));
  }

  const mode = air || chooseMove(p, input);
  const move = moves[mode];
  p.sword?.start(mode);
  p.meleeMode = mode;
  p.meleeTimer = p.meleeDuration = move.duration;
  p.meleeHitAt = move.hit;
  p.meleeHitTriggered = mode === 'slam'; // The landing solver handles this contact.
  p.meleeCooldown = COMBAT.melee[move.profile].cooldown;
  if (air) return true;
  if (mode === 'slam') {
    p.aerialSlamActive = true;
    p.jetFlight = p.boosting = p.takeoffPendingLift = false;
    p.velocity.y = Math.min(p.velocity.y, -56);
    p.velocity.x *= 0.35;
    p.velocity.z *= 0.35;
  } else if (mode === 'kick') {
    p.velocity.copy(dir).multiplyScalar(locked ? 34 : 26);
  } else {
    const sin = Math.sin(p.facingYaw), cos = Math.cos(p.facingYaw);
    p.velocity.x = -sin * move.forward + cos * (move.side ?? 0);
    p.velocity.z = -cos * move.forward - sin * (move.side ?? 0);
    if (mode === 'heavy') {
      p.velocity.y = Math.max(p.velocity.y, 6.2);
      p.takeoffFrames = 2;
      p.grounded = false;
    }
  }
  return true;
}

// Sample the animated limb after posing, correcting for the interpolated render root.
export function emitMeleeContact(p) {
  if (!p.meleeTimer || p.meleeHitTriggered || p.isDying ||
      p.meleeDuration - p.meleeTimer + 1e-9 < p.meleeHitAt) return;
  p.meleeHitTriggered = true;
  const mode = p.meleeMode, move = moves[mode];
  const air = p.airCombo;
  if (air) {
    // Release the steering velocity before gravity resumes.
    p.velocity.set(0, mode === 'pursuit' ? 4 : 0, 0);
  }
  const limbPos = p.getMeleeLimbWorldPos(mode).sub(p.position).add(p.currPhysicsPos);
  const forward = new Vector3(-Math.sin(p.facingYaw), 0, -Math.cos(p.facingYaw));
  const origin = p.currPhysicsPos.clone();
  origin.y += 1.35;
  const weapon = p.weapons?.strike;
  const color = weapon ? p.armor.colors.glow : p.vfxProfile?.bladeColor || p.armor.colors.glow;
  const heavy = move.profile === 'heavy' || move.profile === 'spin';
  const cut = p.sword?.cut;
  const angle = cut ? SWORD[cut.stance].angle : weapon === 'Raijin' ? -1.45 : move.tilt;
  p.vfx.spawnMeleeArc(origin, forward, color, heavy ? 1.35 : 0.95, angle, move.reverse ? -1 : 1, cut ? angle : move.bank ?? 0);
  if (mode === 'twin' || (weapon === 'Tsuru' && (mode === 'heavy' || mode === 'spin'))) p.vfx.spawnMeleeArc(origin, forward, color, 1.35, -move.tilt, -1, -move.tilt);
  if (heavy || mode === 'kick' || air) p.vfx.spawnAnamorphicFlare(limbPos, color, 6.2, 0.16);
  p.combatEvents.push({ type: 'melee_' + move.profile, origin, limbPos, forward, air, cut, weapon, label: move.label });
}
