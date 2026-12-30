import * as THREE from 'three';
import { METEOR } from './combatConfig.js';

// A special moves the same capsule as ordinary flight. Only a grounded
// controller result can turn the dive into a damaging impact.
export class MeteorSlam {
  constructor() {
    this.target = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.phase = null;
    this.charge = 0;
    this.cooldown = 0;
    this.blocked = 0;
    this.remaining = 0;
    this.cameraWeight = 0;
    this.cameraPitch = 0;
  }

  get ready() {
    return !this.phase && this.charge >= METEOR.capacity && this.cooldown <= 0;
  }

  gain(amount) {
    if (!this.phase) this.charge = Math.min(METEOR.capacity, this.charge + amount);
  }

  start(player) {
    if (
      !this.ready || player.powers?.cast ||
      !player.armor ||
      player.hp <= 0 ||
      player.isDying ||
      player.guard.active ||
      player.aerialSlamActive ||
      player.dodgeTimer > 0 ||
      player.meleeTimer > 0 ||
      player.missileAnimTimer > 0 ||
      player.unibeamAnimTimer > 0
    )
      return false;
    if (player.physics && !player.physics.hasSlamClearance(8)) {
      this.blocked = 1;
      return false;
    }
    this.blocked = 0;
    this.phase = 'rise';
    this.remaining = METEOR.riseTime;
    this.charge = 0;
    player.jetFlight = true;
    player.grounded = false;
    player.boosting = false;
    player.takeoffPendingLift = false;
    player.jumpBufferTimer = player.coyoteTimer = player.takeoffAnimTimer = player.aimArmTimer = 0;
    player.velocity.set(0, 0, 0);
    player.vfx.spawnRing(player.currPhysicsPos, player.armor.colors.glow, 5, 0.32, null, true);
    return true;
  }

  lock(player, enemies) {
    const pos = player.currPhysicsPos;
    const fx = -Math.sin(player.yaw),
      fz = -Math.cos(player.yaw);
    // Aim down to land closer. Prefer a hostile near this bearing at the apex.
    const reach = THREE.MathUtils.clamp(METEOR.forwardDistance + player.pitch * 18, 0, METEOR.range);
    this.target.set(pos.x + fx * reach, pos.y, pos.z + fz * reach);
    let best = 0.9;
    for (const e of enemies) {
      const at = e.mesh.position;
      const dx = at.x - pos.x,
        dz = at.z - pos.z;
      const distance = Math.hypot(dx, dz);
      if (e.hp <= 0 || distance > METEOR.range || distance < 0.01 || reach < 3) continue;
      const score = (dx * fx + dz * fz) / distance - Math.abs(distance - reach) * 0.001;
      if (score > best) {
        best = score;
        this.target.set(at.x, pos.y, at.z);
      }
    }
    this.target.x = THREE.MathUtils.clamp(this.target.x, -260, 390);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -270, 270);
    if (player.physics) player.physics.projectSlamTarget(pos, this.target);
    else this.target.y = 0;
    const flat = Math.hypot(this.target.x - pos.x, this.target.z - pos.z);
    this.cameraPitch = -Math.atan2(pos.y - this.target.y, Math.max(flat, 1));
    this.phase = 'lock';
    this.remaining = METEOR.lockTime;
  }

  advance(dt) {
    this.blocked = Math.max(0, this.blocked - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    const locked = this.phase === 'lock' || this.phase === 'dive';
    this.cameraWeight = THREE.MathUtils.lerp(this.cameraWeight, locked ? 1 : 0, 1 - Math.exp(-9 * dt));
  }

  move(dt, player, enemies) {
    const pos = player.currPhysicsPos;
    this.remaining -= dt;
    if (this.phase === 'rise' && (this.remaining <= 0 || pos.y >= 259.99)) this.lock(player, enemies);
    if (this.phase === 'lock' && this.remaining <= 0) {
      this.phase = 'dive';
      this.remaining = METEOR.maxDiveTime;
    }
    const velocity = player.velocity;
    if (this.phase === 'rise') velocity.set(0, METEOR.riseSpeed, 0);
    else if (this.phase === 'lock') velocity.set(0, 0, 0);
    else if (this.remaining <= 0) {
      this.cancelDive(player);
    } else {
      velocity.subVectors(this.target, pos);
      velocity.y = Math.min(-1, velocity.y);
      velocity.clampLength(0, METEOR.diveSpeed * dt).divideScalar(dt);
    }
  }

  // A dive without solid contact can be retried without spending the charge.
  cancelDive(player) {
    this.phase = null;
    this.charge = METEOR.capacity;
    player.velocity.set(0, 0, 0);
  }

  impact(player) {
    this.phase = null;
    this.cooldown = METEOR.cooldown;
    player.jetFlight = false;
    player.velocity.set(0, 0, 0);
    player.cameraShake = Math.max(player.cameraShake, METEOR.shake);
    player.combatEvents.push({ type: 'meteor', origin: player.currPhysicsPos.clone() });
  }
}
