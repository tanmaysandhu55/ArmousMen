import { MathUtils, Vector3 } from 'three';
import { createDraw, placeFist } from './katanaDraw.js';
import { powerKey, SWORD } from './combatConfig.js';
import { PETAL, STREAK } from './combatBatch.js';

const stances = Object.keys(SWORD);
const cuts = new Set(['jab', 'cross', 'heavy', 'spin', 'rising', 'twin']);
const { smoothstep } = MathUtils;
const mouth = new Vector3(), axis = new Vector3(), grip = new Vector3(), blade = new Vector3();
const previous = new Vector3(), tip = new Vector3();

export class ShogunBlade {
  constructor() {
    this.active = false;
    this.stance = stances[0];
    this.cut = null;
    this.lastTip = new Vector3();
    this.tracing = false;
  }

  reset(p) {
    this.close();
    this.active = powerKey(p.armor) === 'Shogun';
    this.stance = stances[0];
    this.model?.reset();
    this.tracing = false;
  }

  cycle(p) {
    if (!this.active || p.isDying || p.powers.cast || p.meleeTimer || p.guard.active || p.grip.target) return;
    this.stance = stances[(stances.indexOf(this.stance) + 1) % stances.length];
    return this.stance;
  }

  start(mode) {
    this.close();
    if (this.active && cuts.has(mode)) {
      this.cut = { stance: this.stance, mode, delayed: !!SWORD[this.stance].delayed, sheathed: false };
    }
  }

  close() {
    if (this.cut) this.cut.sheathed = true;
    this.cut = null;
  }

  pose(p) {
    if (!this.active) return;
    if (p.isDying || p.armorAssemblyTimer > 0) {
      this.close();
      this.model?.reset();
      return;
    }
    const model = this.model ??= createDraw(p);
    const { armL, armR, pelvisPivot } = p.parts;
    const power = p.powers.cast?.key === 'Shogun' ? p.powers.cast : null;
    const guarding = p.guard.active || (p.guard.flash > 0 && !p.meleeTimer && !power && !p.grip.target);
    if (this.cut && (!p.meleeTimer || p.meleeMode !== this.cut.mode)) this.close();
    const cut = this.cut;
    // Follow the belt through sprint, bank and roll. All pose targets are in rig space.
    mouth.set(-0.31, 0.12, 0.18).applyQuaternion(pelvisPivot.quaternion).add(pelvisPivot.position);
    axis.set(-0.31, -0.33, -0.89).normalize().applyQuaternion(pelvisPivot.quaternion);
    if (cuts.has(p.meleeMode)) armR.blade.visible = armL.blade.visible = false;
    if (!cut && !power && !guarding) {
      model.field(mouth, axis, null);
      this.tracing = false;
      return;
    }

    const time = power ? power.age : p.meleeDuration - p.meleeTimer;
    const hit = power ? power.cfg.charge + power.cfg.dash : p.meleeHitAt;
    const end = power ? hit + 0.24 : p.meleeDuration;
    const stance = power ? 'Wind' : this.stance;
    const reverse = cut?.mode === 'cross' || cut?.mode === 'twin';
    const sign = reverse ? -1 : 1;
    const span = SWORD[stance].angle;
    const swing = sign * (smoothstep(time - hit, -0.076, 0.076) - 0.5) * 2.62;
    const draw = guarding ? 1 : smoothstep(time, power ? 0.13 : 0, hit * 0.78) *
      (1 - smoothstep(time, hit + (end - hit) * 0.36, end * 0.84));
    if (cut && time >= end * 0.84) {
      if (SWORD[cut.stance].delayed) p.sound.playSword?.(true);
      this.close();
    }
    if (!draw) {
      model.field(mouth, axis, null);
      this.tracing = false;
      return;
    }
    armR.blade.visible = armL.blade.visible = false;
    const side = Math.sin(swing), across = Math.cos(span), height = Math.sin(span);
    if (guarding) {
      const flick = p.guard.flash > 0 ? Math.sin(p.guard.flash * 12) : 0;
      grip.set(0.32, 1.39 + flick * 0.18, 0.44);
      blade.set(-0.91, 0.42, 0.42 + flick * 0.53).normalize();
    } else {
      // Blade sweeps through local +Z on the same fixed step as the hit.
      grip.set(0.24 + 0.36 * across * side, 1.51 + 0.38 * height * side, 0.55 + 0.09 * Math.cos(swing));
      blade.set(across * side, height * side, Math.cos(swing));
      previous.copy(mouth).addScaledVector(axis, -0.135);
      grip.lerp(previous, 1 - draw);
      blade.lerp(axis, 1 - draw).normalize();
    }
    placeFist(p.rig, armR, grip, 1, 1);
    if (!guarding) placeFist(p.rig, armL, previous.copy(mouth).addScaledVector(axis, 0.06), -1, 0.91);
    model.field(mouth, axis, blade);
    model.tip(tip);
    const trace = !guarding && Math.abs(time - hit) < 0.095;
    if (trace && this.tracing && tip.distanceToSquared(this.lastTip) < 9) {
      p.vfx.effects.emit(STREAK, this.lastTip, p.armor.colors.glow, 0.067, 0.115, tip);
    }
    this.tracing = trace;
    this.lastTip.copy(tip);
  }
}

// A single petal burst per perfect parry or lethal sword contact, from the
// existing bounded GPU pool. No timers or scene objects survive the burst.
export function blossoms(fx, origin) {
  const count = fx.budget(18);
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4, speed = 1.7 + (i % 5) * 0.65;
    const s = fx.emit(PETAL, origin, i % 3 ? 0xffbb36 : 0xffec98, 0.085 + 0.013 * (i % 4), 0.87 + (i % 4) * 0.11);
    s.velocity.set(Math.cos(angle) * speed, 1.3 + (i % 7) * 0.6, Math.sin(angle) * speed);
    s.gravity = 7;
  }
}

export function returnBladeBolt(combat, shot) {
  const from = shot.mesh.position, target = shot.source;
  if (!target || target.hp <= 0) return;
  const dir = new Vector3().subVectors(target.mesh.position, from);
  const distance = dir.length();
  if (distance < 0.001) return;
  dir.normalize();
  if (combat.physics?.palmSurface?.(from, dir, distance)) return;
  combat.fireRepulsor(from, dir, '#ffcf57', shot.damage);
}

export function resolveBladeCut(combat, mark) {
  const { enemy, color, impulse, damage, point } = mark;
  if (enemy.hp <= 0) return;
  point.add(enemy.mesh.position);
  combat.damageEnemy(enemy, damage, point, color, impulse, true, 'laser');
  combat.vfx.effects.melee(point, color);
  combat.vfx.onStreetIncident?.(point, 1.15, false);
  if (enemy.hp <= 0) blossoms(combat.vfx.effects, point);
}
