import { Vector3 } from 'three';
import { GRAB } from './combatConfig.js';
import { hitTime } from './projectileCollision.js';
import { breakCombo } from './melee.js';

const offset = new Vector3(), origin = new Vector3(), direction = new Vector3();

function blocked(physics, from, to) {
  direction.subVectors(to, from);
  const distance = direction.length();
  return distance > 0.01 && physics?.palmSurface?.(from, direction.normalize(), distance);
}

function selectBot(p, enemies, camera) {
  origin.copy(p.currPhysicsPos);
  origin.y += 1.4;
  const aim = p.getAimDirection(camera);
  let best = null, score = -Infinity;
  for (const bot of enemies) {
    if (!bot.bot || bot.type === 'dreadnought' || bot.hp <= 0 || bot.grippedBy ||
        bot.thrown || bot.frozen || bot.roarTime) continue;
    const pos = bot.mesh.position;
    offset.subVectors(pos, origin);
    const distance = offset.length();
    if (distance > GRAB.range + bot.cfg.radius) continue;
    const alignment = offset.normalize().dot(aim);
    const linked = p.airCombo?.connected && p.airCombo.target === bot;
    if (!linked && alignment < 0.42) continue;
    const rank = alignment - 0.025 * distance + (linked ? 2 : 0);
    if (rank > score && !blocked(p.physics, origin, pos)) {
      best = bot;
      score = rank;
    }
  }
  return best;
}

// A single magnetic grip per pilot. The bot stays in the combat list so
// projectiles, health, defeat and scoring continue to use the normal paths.
export class EnemyGrip {
  constructor() {
    this.aim = new Vector3();
    this.socket = new Vector3();
    this.reset();
  }

  reset() {
    this.drop();
    this.cooldown = 0;
  }

  drop() {
    if (this.target) {
      this.target.grippedBy = null;
      this.target.vel.set(0, 0, 0);
      this.cooldown = GRAB.cooldown;
    }
    this.target = null;
    this.age = this.wind = 0;
    this.released = false;
  }

  start(p, combat, camera) {
    if (this.target || this.cooldown > 0 || p.hp <= 0 || p.isDying || !p.armor ||
        p.weaponWheelOpen || p.guard.active || p.dodgeTimer > 0 || p.meteor.phase ||
        p.aerialSlamActive || p.powers.cast || p.unibeamAnimTimer > 0 || p.missileAnimTimer > 0 ||
        combat.cinematics?.active || (p.meleeTimer > 0 && !p.airCombo?.connected)) return false;
    const bot = selectBot(p, combat.enemies, camera);
    if (!bot) return false;
    breakCombo(p);
    p.aimArmTimer = 0;
    p.meleeMode = 'none';
    p.meleeTimer = 0;
    this.target = bot;
    bot.grippedBy = this;
    bot.airMotion = null;
    bot.warningActive = bot.warnMesh.visible = false;
    bot.warningTimer = 0;
    bot.fireTimer = bot.cfg.fireInterval;
    bot.vel.set(0, 0, 0);
    p.vfx.spawnRing(bot.mesh.position, p.armor.colors.glow, bot.cfg.radius * 1.3, 0.2, camera.position);
    return true;
  }

  release(point) {
    if (!this.target || this.released) return;
    this.aim.copy(point);
    this.released = true;
  }

  tick(p, dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const bot = this.target;
    if (!bot) return;
    this.age += dt;
    if (bot.hp <= 0 || !bot.mesh.parent || bot.frozen || bot.roarTime || p.isDying ||
        p.guard.active || p.powers.cast || p.meteor.phase || p.weaponWheelOpen ||
        p.missileAnimTimer > 0 || p.unibeamAnimTimer > 0 || p.aimArmTimer > 0 ||
        (!this.released && this.age >= GRAB.maxHold)) {
      this.drop();
      return;
    }
    if (this.released && this.age >= GRAB.pullTime) this.wind = Math.min(1, this.wind + dt / GRAB.windTime);

    // Carry off the aiming line. Pull back before the shoulder drives forward.
    const pos = bot.mesh.position;
    const radius = bot.cfg.radius;
    const recoil = Math.sin(this.wind * Math.PI);
    const side = radius + 0.85 + recoil * 0.65;
    const reach = 2.65 - recoil + 1.1 * this.wind;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    this.socket.copy(p.currPhysicsPos);
    this.socket.x -= cos * side + sin * reach;
    this.socket.z += sin * side - cos * reach;
    this.socket.y += radius + 0.7 + recoil * 0.6 + Math.max(-0.5, Math.sin(p.pitch) * 2.1);
    origin.copy(p.currPhysicsPos);
    origin.y += 1.4;
    offset.subVectors(this.socket, pos);
    const distance = offset.length();
    if (distance > 0.001) {
      const step = Math.min(distance, distance * dt / Math.max(dt, GRAB.pullTime - this.age + dt), GRAB.pullSpeed * dt);
      offset.divideScalar(distance);
      const wall = p.physics?.botSweep?.(pos, radius, offset, step) ?? Infinity;
      pos.addScaledVector(offset, Math.max(0, Math.min(step, wall - 0.02)));
    }
    if (pos.distanceTo(origin) > GRAB.range + radius + 2 || blocked(p.physics, origin, pos) ||
        (this.age > GRAB.pullTime + 0.12 && pos.distanceTo(this.socket) > radius)) {
      this.drop();
      return;
    }
    if (this.wind < 1) return;
    const color = p.armor.colors.glow;
    direction.subVectors(this.aim, pos);
    if (direction.lengthSq() < 0.01) direction.set(-sin, 0, -cos);
    direction.normalize();
    this.drop();
    bot.thrown = { time: GRAB.flight, color };
    bot.vel.copy(direction).multiplyScalar(GRAB.speed);
    p.vfx.spawnRing(pos, color, radius * 1.6, 0.2, this.aim);
    p.sound.playMelee(true);
    p.triggerCameraShake(0.22, direction);
  }
}

// Sweep the whole segment before the death pass. Even at low frame rates
// only the first wall or enemy can receive an impact.
export function advanceThrow(combat, bot, dt) {
  const flight = bot.thrown;
  if (!flight || bot.hp <= 0 || dt <= 0) return;
  if (bot.frozen || bot.roarTime) {
    bot.thrown = null;
    return;
  }
  const pos = bot.mesh.position;
  const step = Math.min(dt, flight.time);
  const speed = bot.vel.length();
  direction.copy(bot.vel).normalize();
  const wall = combat.physics?.botSweep?.(pos, bot.cfg.radius, direction, speed * step) ?? Infinity;
  let first = speed > 0 ? wall / speed : Infinity;
  let target = null;
  for (const other of combat.enemies) {
    if (other === bot || other.hp <= 0) continue;
    const hit = hitTime(pos, bot.vel, step, other.mesh.position, bot.cfg.radius + other.cfg.radius);
    if (hit < first) {
      target = other;
      first = hit;
    }
  }
  pos.addScaledVector(bot.vel, Math.min(step, first));
  bot.mesh.rotateX(-dt * 9);
  flight.time -= step;
  if (first > step && flight.time > 1e-9) return;
  bot.thrown = null;
  bot.vel.set(0, 0, 0);
  if (first > step) return;
  const point = pos.clone().addScaledVector(direction, bot.cfg.radius);
  const impulse = direction.clone().multiplyScalar(GRAB.knock);
  if (target) combat.damageEnemy(target, GRAB.targetDamage, point, flight.color, impulse, true, 'punch');
  combat.damageEnemy(bot, GRAB.impactDamage, point, flight.color, impulse.negate(), true, 'punch');
  combat.vfx.effects?.melee?.(point, flight.color);
  combat.vfx.onStreetIncident?.(point, 1.4, false);
  combat.sound.playExplosion(false);
}
