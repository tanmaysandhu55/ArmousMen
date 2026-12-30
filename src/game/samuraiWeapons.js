import { Group, MathUtils, Vector3 } from 'three';
import { STREAK } from './combatBatch.js';
import { placeFist } from './katanaDraw.js';
import { forgeWeapon } from './samuraiArsenal.js';

const designs = new Set(['Oni', 'Tsuru', 'Raijin']);
const swings = new Set(['jab', 'cross', 'heavy', 'spin', 'rising', 'twin']);
const up = new Vector3(0, 1, 0), grip = new Vector3(), axis = new Vector3();
const offHand = new Vector3(), arc = new Vector3();
const { smoothstep } = MathUtils;

function mount(rig, design) {
  const { body, tip } = forgeWeapon(design);
  const group = new Group();
  group.name = design + ' weapons';
  group.add(body);
  if (design !== 'Oni') group.add(body.clone());
  rig.add(group);
  return { group, tip };
}

function palm(p, arm, out) {
  arm.hand.localToWorld(out.set(0, -0.055, 0));
  return p.rig.worldToLocal(out);
}

// One cached set per design. Guard, regular strikes and Z beats all use the
// same rigid grips. Only the existing combat events deal damage.
export class SamuraiWeapons {
  constructor() {
    this.cache = new Map();
    this.tips = [new Vector3(), new Vector3()];
    this.last = [new Vector3(), new Vector3()];
    this.hide();
  }

  hide() {
    if (this.group) this.group.visible = false;
    this.tracing = false;
    this.strike = null;
  }

  style(p) {
    const design = p.armor?.frame?.design;
    return p.meleeTimer > 0 && swings.has(p.meleeMode) &&
      designs.has(design) ? design : null;
  }

  show(p, design) {
    if (!this.cache.has(design)) this.cache.set(design, mount(p.rig, design));
    const set = this.cache.get(design);
    const { group } = set;
    if (this.group !== group) this.hide();
    this.group = group;
    group.visible = true;
    return set;
  }

  // Shared palm anchors for the combat rig and the turntable performance.
  bind(p, i, target, direction, weight, scale, tip) {
    const weapon = this.group.children[i];
    const arm = i ? p.parts.armL : p.parts.armR;
    const twoHanded = this.group.children.length === 1;
    if (twoHanded) {
      offHand.copy(target).addScaledVector(direction, -0.30);
      placeFist(p.rig, p.parts.armL, offHand, -1, weight);
    }
    placeFist(p.rig, arm, target, i ? -1 : 1, weight);
    palm(p, arm, weapon.position);
    if (twoHanded && weight > 0.99) direction.subVectors(weapon.position, palm(p, p.parts.armL, offHand));
    weapon.quaternion.setFromUnitVectors(up, direction.normalize());
    weapon.scale.setScalar(scale);
    return weapon.localToWorld(this.tips[i].copy(tip));
  }

  pose(p) {
    const design = p.armor?.frame?.design;
    const oni = design === 'Oni', crane = design === 'Tsuru';
    const power = p.powers.cast;
    const mode = p.meleeMode;
    const attack = this.style(p);
    const guard = p.guard.active || (p.guard.flash > 0 && !p.meleeTimer && !power && !p.grip.target);
    if (!designs.has(design) || p.isDying || p.armorAssemblyTimer > 0 ||
        (power && (oni || power.key !== design)) || (!guard && !attack && !power)) {
      this.hide();
      return;
    }
    const { group, tip } = this.show(p, design);
    this.strike = attack;
    const { armL, armR } = p.parts;
    armL.blade.visible = armR.blade.visible = false;

    // Measure from the nearest scheduled contact. The final beat uses both hands.
    const time = power ? power.age : p.meleeDuration - p.meleeTimer;
    const finalBeat = power ? power.cfg.beats - 1 : 0;
    const beat = power ? MathUtils.clamp(Math.round((time - power.cfg.charge) / power.cfg.interval), 0, finalBeat) : 0;
    const delta = time - (power ? power.cfg.charge + beat * power.cfg.interval : p.meleeHitAt);
    const duration = power ? power.cfg.charge + finalBeat * power.cfg.interval + 0.24 : p.meleeDuration;
    const weight = guard ? 1 : smoothstep(time, 0, 0.079) * (1 - smoothstep(time, duration - 0.1, duration));
    const both = power ? beat === finalBeat : mode !== 'jab' && mode !== 'cross' && mode !== 'rising';
    this.lead = power ? beat % 2 : mode === 'jab' ? 1 : 0;
    const sweep = mode === 'spin' || mode === 'twin';
    const spin = mode === 'spin' ? smoothstep(time / duration, 0.04, 0.92) * 2 * Math.PI : 0;
    const stroke = smoothstep(delta, -0.092, 0.092) * 2 - 1;
    const turn = mode === 'cross' ? -1 : 1;
    const parry = guard ? Math.sin(p.guard.flash * 9) * 0.2 : 0;
    const trace = !guard && Math.abs(delta) < (p.vfx.effects.low ? 0.055 : 0.094);
    const color = p.armor.colors.glow;

    for (let i = 0; i < group.children.length; i++) {
      const side = i ? -1 : 1;
      const active = both || i === this.lead;
      if (oni) {
        // The right hand leads. Aim the haft through the solved support hand.
        this.lead = 0;
        const x = (sweep ? 1.3 : mode === 'heavy' ? 0.18 : 0.85) * stroke * turn;
        const y = (sweep ? 0.11 : mode === 'rising' || mode === 'heavy' ? 1.48 : -0.91) * stroke;
        grip.set(0.14 + 0.29 * x, 1.39 + 0.27 * y, 0.58 - 0.15 * stroke ** 2);
        axis.set(0.22 + x, 0.13 + y, 1 - 0.86 * stroke ** 2);
        if (guard) {
          grip.set(0.18, 1.47, 0.52 + parry);
          axis.set(1, 0.54, parry);
        }
        axis.normalize();
      } else if (guard) {
        grip.set(side * 0.26, 1.26, 0.54 + side * 0.075 + parry);
        axis.set(-side * (crane ? 0.77 : 0.46), 0.91, 0.17 + parry);
      } else if (crane) {
        // Alternate diagonal cuts, then fan both blades out from crossed wrists.
        // The first two beats open one wing each, the third folds both in.
        const s = power ? (beat === finalBeat ? -stroke : active ? stroke : i ? -1 : 1)
          : active ? stroke : 0.88;
        const rise = mode === 'rising' || mode === 'heavy' || (power && i === 1);
        const angle = rise ? 0.9 : -0.9;
        const fold = power ? smoothstep(time, duration - 0.39, duration - 0.31) : Number(sweep || both);
        const lift = s * MathUtils.lerp(angle, 0.18, fold);
        grip.set(side * (0.29 + s * 0.39), 1.44 + lift * 0.3, 0.62 - 0.22 * s * s + 0.063 * side);
        axis.set(side * s, lift + 0.11 * side, 1 - 0.92 * s * s);
      } else {
        // A raised beater snaps down at the beat, then springs back.
        const s = active ? stroke : -1;
        const lift = active ? -s + 2 * smoothstep(delta, 0.066, 0.166) : 1;
        grip.set(side * (0.36 + 0.15 * s * s), 1.49 + 0.34 * lift, 0.64 - 0.38 * s * s);
        axis.set(side * 0.23, lift * 1.4, 1 - 0.84 * s * s);
      }
      if (spin) {
        grip.applyAxisAngle(up, spin);
        axis.applyAxisAngle(up, spin);
      }
      const end = this.bind(p, i, grip, axis, weight, weight, tip);
      // Trails follow simulation positions even between two rendered frames.
      end.sub(p.position).add(p.currPhysicsPos);
      if (trace && this.tracing && (oni || active) && end.distanceToSquared(this.last[i]) < 9) {
        p.vfx.effects.emit(STREAK, this.last[i], color, oni ? 0.16 : 0.075, 0.11, end);
      }
      this.last[i].copy(end);
    }
    this.tracing = trace;
    if (design === 'Raijin' && (trace || parry > 0)) {
      arc.lerpVectors(this.tips[0], this.tips[1], 0.5);
      arc.y += 0.14 * Math.sin(time * 116);
      if (p.vfx.effects.low) p.vfx.effects.emit(STREAK, this.tips[0], color, 0.036, 0.045, this.tips[1]);
      else for (const end of this.tips) p.vfx.effects.emit(STREAK, end, color, 0.036, 0.045, arc);
    }
  }
}
