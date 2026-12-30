import * as T from 'three';
import { powerKey, SUIT_POWERS } from './combatConfig.js';

// Build once per rig. The blade and tsuba follow the animated grip and suit palette.
export function equipKatana(p) {
  const arm = p.parts.armR;
  if (arm.katana) return;
  const sword = arm.katana = new T.Group();
  sword.visible = false;
  sword.position.y = -0.055;
  sword.rotation.set(-0.44, 0.65, 0.24);
  arm.hand.add(sword);
  function piece(geometry, material, y = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.y = y;
    sword.add(mesh);
    return mesh;
  }
  const { accent, secondary, glow } = p.materials;
  piece(new T.CylinderGeometry(0.022, 0.026, 0.36, 8), accent, 0.05);
  piece(new T.CylinderGeometry(0.034, 0.034, 0.032, 8), secondary, 0.22);
  piece(new T.CylinderGeometry(0.11, 0.105, 0.025, 12), secondary, -0.13).scale.z = 0.66;
  function forge(profile, depth, material) {
    const g = new T.ExtrudeGeometry(profile, { depth, bevelEnabled: false, curveSegments: 10 });
    piece(g.translate(0, 0, -depth / 2), material);
  }
  const spine = new T.Shape();
  spine.moveTo(-0.032, -0.14);
  spine.quadraticCurveTo(-0.04, -1.12, 0.15, -1.67);
  spine.quadraticCurveTo(0.02, -1.12, 0.02, -0.14);
  forge(spine, 0.026, secondary);
  const edge = new T.Shape();
  edge.moveTo(0.02, -0.14);
  edge.quadraticCurveTo(0.02, -1.12, 0.15, -1.67);
  edge.lineTo(0.16, -1.52);
  edge.quadraticCurveTo(0.044, -1.04, 0.043, -0.14);
  forge(edge, 0.016, glow);
}

// Timers advance with the fixed simulation, never in wall-clock callbacks.
export class SuitPowers {
  constructor() {
    this.cooldowns = new Map();
    this.cast = null;
    this.cloak = 0;
  }

  reveal(player) {
    if (!this.cloak) return;
    this.cloak = 0;
    player.rig.visible = true;
    player.vfx.spawnInkSmoke(player.position, 5, 0.65, null, '#673c96');
  }

  cancel(player) {
    this.reveal(player);
    if (player.parts.armR.katana) player.parts.armR.katana.visible = false;
    this.cast = null;
  }

  start(p) {
    const key = powerKey(p.armor);
    if (key === 'vanguard') return p.triggerOverload();
    if (!key || this.cast || this.cooldowns.has(key) || p.unibeamAnimTimer > 0 ||
        p.isDying || p.hp <= 0 || p.respawnAnimTimer > 0 || p.guard.active || p.weaponWheelOpen ||
        p.meteor.phase || p.aerialSlamActive || p.dodgeTimer > 0 || p.meleeTimer > 0 || p.missileAnimTimer > 0 ||
        (key === 'titan' && !p.grounded)) return false;
    if (key === 'Shogun') equipKatana(p);
    const cfg = SUIT_POWERS[key];
    const direction = new T.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    this.cast = { key, cfg, direction, age: 0, beat: 0, start: null, dashStep: 0 };
    this.cooldowns.set(key, cfg.cooldown);
    p.facingYaw = p.yaw;
    p.sound.playSuitPower(cfg, true);
    p.vfx.spawnChargeSwirl(p.getMuzzleWorldPos(true), p.armor.colors.glow, 10);
    return true;
  }

  tick(p, dt) {
    for (const [key, remaining] of this.cooldowns) {
      if (remaining <= dt + 1e-9) this.cooldowns.delete(key);
      else this.cooldowns.set(key, remaining - dt);
    }
    if (this.cloak > 0) {
      if (this.cloak <= dt + 1e-9) this.reveal(p);
      else this.cloak -= dt;
    }
    const c = this.cast;
    if (!c) return;
    const { cfg } = c;
    const previous = c.age;
    c.age += dt;
    if (c.key === 'titan' && !p.grounded && !c.beat) {
      this.cooldowns.delete(c.key);
      this.cast = null;
      return;
    }
    if (cfg.dash) {
      const duration = t => T.MathUtils.clamp(t - cfg.charge, 0, cfg.dash);
      c.dashStep = duration(c.age) - duration(previous);
      if (c.dashStep > 0 && !c.start) c.start = p.currPhysicsPos.clone();
    }
    const final = cfg.charge + (cfg.dash || 0) + ((cfg.beats || 1) - 1) * (cfg.interval || 0);
    if (c.age >= final + 0.24) this.cast = null;
  }

  // Override displacement, never position. The usual capsule sweep handles
  // traffic, walls and landings and supplies the true end of the slash.
  move(desired) {
    const c = this.cast;
    if (!c?.dashStep) return;
    desired.x = c.direction.x * c.cfg.speed * c.dashStep;
    desired.z = c.direction.z * c.cfg.speed * c.dashStep;
  }

  afterPose(p) {
    const c = this.cast;
    if (!c || p.isDying) return;
    const { key, cfg, direction } = c;
    const color = p.armor.colors.glow;
    if (c.dashStep > 0) p.vfx.spawnSpeedStreak(p.getMuzzleWorldPos(true), direction, color, 1);
    const delay = cfg.charge + (key === 'Shogun' ? cfg.dash : 0);
    if (c.beat >= (cfg.beats || 1) || c.age + 1e-9 < delay + c.beat * (cfg.interval || 0)) return;
    if (key === 'titan' && !p.grounded) {
      this.cooldowns.delete(key);
      this.cast = null;
      return;
    }
    const origin = p.currPhysicsPos.clone();
    origin.y += key === 'titan' ? 0.12 : 1.4;
    const start = c.start?.clone() ?? origin.clone();
    if (c.start) start.y += 1.4;
    p.sound.playSuitPower(cfg, false, c.beat);
    if (key === 'nighthawk') {
      this.cloak = cfg.duration;
      p.rig.visible = false;
      p.vfx.spawnInkSmoke(origin, 14, 1.2, null, '#63369a');
    } else {
      p.triggerCameraShake(key === 'titan' ? 0.85 : key === 'Oni' ? 0.55 : 0.22, direction);
    }
    p.combatEvents.push({ type: 'suitPower', key, origin, start, direction, color, beat: c.beat++ });
  }
}
