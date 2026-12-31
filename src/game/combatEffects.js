import { FlightFlow } from './flightFlow.js';
import * as T from 'three';
import { CombatBatch, STREAK, PLUME, SMOKE, FIRE, WAVE, CHIP, BOLT } from './combatBatch.js';

const capacity = 640;
const a = new T.Vector3(),
  b = new T.Vector3(),
  rim = new T.Vector3(),
  color = new T.Color();
const orange = 0xff601c,
  ember = 0xffc465,
  soot = 0x4e4860;
const goldenAngle = 2.399963;

export class CombatEffects {
  constructor(parent) {
    // Reserve extra space for live jets, projectiles, and orbital filaments.
    this.flow = new FlightFlow();
    this.batch = new CombatBatch(parent, capacity + 192);
    this.slots = Array.from({ length: capacity }, () => ({
      life: 0,
      duration: 0,
      from: new T.Vector3(),
      to: new T.Vector3(),
      velocity: new T.Vector3(),
      color: new T.Color(),
    }));
    this.limb = new T.Vector3();
    this.quality = 'high';
    this.clear();
  }
  get low() {
    return this.quality === 'low';
  }
  set low(value) {
    this.quality = value ? 'low' : 'high';
  }
  budget(count) {
    return Math.ceil(count * (this.low ? 0.5 : this.quality === 'medium' ? 0.75 : 1));
  }
  clear() {
    this.cursor = 0;
    this.clock = 0;
    this.mode = null;
    this.hold = 0;
    this.pending = 0;
    for (const s of this.slots) s.duration = 0;
    this.batch.count = 0;
    this.batch.flush();
  }
  emit(kind, from, tint, width, duration, to = from, growth = 0) {
    const s = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % capacity;
    s.kind = kind;
    s.from.copy(from);
    s.to.copy(to);
    s.color.set(tint);
    s.width = width;
    s.growth = growth;
    s.life = 0;
    s.duration = duration;
    s.seed = this.cursor * goldenAngle;
    s.velocity.set(0, 0, 0);
    s.gravity = 0;
    return s;
  }
  tick(dt) {
    this.clock += dt;
    for (const s of this.slots) {
      if (!s.duration) continue;
      s.life += dt;
      if (s.life >= s.duration) s.duration = 0;
    }
  }
  ignition(pos) {
    this.emit(SMOKE, pos, 0xccd6ed, 0.32, 0.24, pos, 0.48).velocity.y = 1.1;
    this.emit(FIRE, pos, orange, 0.38, 0.065);
  }
  // Sample the actual integrated path, including the final partial step.
  missile(p, hit) {
    const end = p.mesh.position,
      start = p.mesh.userData.trailStart;
    if (!start || (!hit && p.trailTimer > 0)) return;
    const radius = p.skyDome ? 0.34 : 0.23;
    const smoke = this.emit(SMOKE, start, 0xccd6ed, radius * 1.55, this.low ? 0.29 : 0.53, end, 1.2);
    smoke.velocity.set(Math.sin(p.life * 15) * 0.55, 1.7, Math.cos(p.life * 9) * 0.55);
    this.emit(STREAK, start, p.skyDome ? p.colorHex : ember, radius, 0.12, end);
    start.copy(end);
    p.trailTimer = Math.max(0, p.trailTimer + (this.low ? 0.047 : 0.024));
  }
  burst(pos, tint, count, speed, fragments = false) {
    for (let i = 0; i < this.budget(count); i++) {
      const angle = i * goldenAngle + this.clock;
      const y = (i * 0.618) % 1;
      const s = this.emit(
        fragments ? CHIP : STREAK,
        pos,
        i % 3 ? tint : ember,
        fragments ? 0.12 + y * 0.2 : 0.044 + y * 0.04,
        fragments ? 0.46 + 0.4 * y : 0.17 + 0.17 * y,
      );
      s.velocity
        .set(Math.sin(angle), y * 1.7 - 0.45, Math.cos(angle))
        .multiplyScalar(speed * (0.45 + y * 0.65));
      s.gravity = fragments ? 32 : 17;
      if (!fragments) s.to.addScaledVector(s.velocity, 0.035);
    }
  }
  missileImpact(pos, tint, scale) {
    this.emit(WAVE, pos, tint, 0.32, 0.38, pos, 8.5 * scale);
    for (let i = 0; i < this.budget(8); i++) {
      const angle = i * goldenAngle;
      const cloud = this.emit(SMOKE, pos, soot, 0.55, 0.87, pos, 1.9 * scale);
      cloud.velocity.set(Math.sin(angle) * 3, 2 + (i % 4), Math.cos(angle) * 3);
      const flame = this.emit(FIRE, pos, orange, 0.55 * scale, 0.31 + 0.043 * (i % 4), pos, 2.2 * scale);
      flame.velocity
        .set(Math.cos(angle) * 5, (i % 4) * 2 - 1, Math.sin(angle) * 5)
        .multiplyScalar(scale);
    }
    this.emit(FIRE, pos, orange, 1.6 * scale, 0.32, pos, 2.3 * scale);
    this.burst(pos, orange, 13, 12 * scale, true);
    this.burst(pos, ember, 16, 24 * scale);
  }
  landing(pos, scale) {
    const n = this.budget(32);
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2;
      const dust = this.emit(
        SMOKE,
        pos,
        i % 3 ? 0xb39e96 : 0x7a737c,
        0.29,
        0.52 + 0.05 * (i % 4),
        pos,
        1.1 * scale,
      );
      dust.velocity
        .set(Math.cos(angle), 0.08 + 0.03 * (i % 3), Math.sin(angle))
        .multiplyScalar((10 + (i % 3)) * scale);
      dust.gravity = 3;
    }
    this.burst(pos, ember, 14, 11 * scale, true);
  }
  melee(pos, tint) {
    this.pending = Math.max(this.pending, 0.05);
    this.emit(WAVE, pos, tint, 0.25, 0.18, pos, 2.8);
    this.burst(pos, tint, 18, 17);
  }
  // Hold the impact image, never physics, inputs or enemy timers.
  holdFrame(realDt) {
    if (this.pending) {
      this.hold = this.pending;
      this.pending = 0;
      return false;
    }
    this.hold = Math.max(0, this.hold - realDt);
    return this.hold > 1e-6;
  }
  engine(node, tint, size) {
    if (!node?.visible) return;
    node.getWorldPosition(a);
    node.localToWorld(b.set(0, -size * 0.82, 0));
    color.set(tint);
    const width = size * 0.23 * node.scale.x;
    this.batch.add(PLUME, a, b, width, color, 0, this.clock * 80);
    this.batch.add(STREAK, a, a, width * 1.55, color, 0.38, 0);
  }
  pilot(p) {
    const tint = p.vfxProfile?.ribbonColor || p.armor.colors.glow;
    this.engine(p.parts.legL.bootFlame, tint, 1.15);
    this.engine(p.parts.legR.bootFlame, tint, 1.15);
    this.engine(p.parts.armL.palmFlame, tint, 0.67);
    this.engine(p.parts.armR.palmFlame, tint, 0.67);
    if (p.grip?.target) {
      const bot = p.grip.target;
      const point = bot.mesh.position;
      p.parts.armR.palmGlow.getWorldPosition(a);
      color.set(p.armor.colors.glow);
      this.batch.add(STREAK, a, point, 0.085, color, 0.04, 0);
      this.batch.add(STREAK, a, a, 0.39, color, 0.08, 0);
      // Three filaments join the rotating field around the captured torso.
      const count = this.budget(24);
      const radius = bot.cfg.radius * (0.75 - 0.13 * p.grip.wind);
      for (let i = 0; i <= count; i++) {
        const phase = this.clock * 3 + i * 2 * Math.PI / count;
        b.set(Math.cos(phase), Math.sin(phase) * 0.41, Math.sin(phase) * 0.91)
          .multiplyScalar(radius).add(point);
        if (i > 0) this.batch.add(STREAK, rim, b, 0.047, color, 0.22, phase);
        if (i % (count / 3) === 0 && i < count) {
          this.batch.add(STREAK, a, b, 0.04, color, 0.35, phase);
          this.batch.add(STREAK, b, b, 0.16, color, 0.1, phase);
        }
        rim.copy(b);
      }
    }
    if (!p.meleeTimer || p.meleeMode === 'none' || p.isDying) {
      this.mode = null;
      return;
    }
    p.getMeleeLimbWorldPos(p.meleeMode, a);
    if (
      this.mode === p.meleeMode &&
      a.distanceToSquared(this.limb) > 0.0001 &&
      a.distanceToSquared(this.limb) < 16
    ) {
      this.emit(
        STREAK,
        this.limb,
        p.vfxProfile?.bladeColor || tint,
        p.meleeMode === 'kick' || p.meleeMode === 'cyclone' || p.meleeMode === 'axe' ? 0.22 : 0.145,
        0.112,
        a,
      );
    }
    this.mode = p.meleeMode;
    this.limb.copy(a);
  }
  orbit(s) {
    const center = s.root.position;
    const radius = 1.6 + Math.min(1, s.life / s.flightTime) * 2;
    for (let i = 0; i < this.budget(26); i++) {
      const angle = s.life * 6.5 + i * goldenAngle;
      const r = radius * (0.53 + 0.46 * ((i % 7) / 6));
      const y = Math.sin(angle) * r * 0.38;
      a.set(Math.sin(angle) * r, y, Math.cos(angle) * r).add(center);
      b.set(Math.sin(angle - 0.28) * r, y - 0.11, Math.cos(angle - 0.28) * r).add(center);
      this.batch.add(STREAK, a, b, 0.105, color.set(i % 3 ? s.accentColor : 0x6296ff), 0.25, 0);
    }
  }
  present(player, combat, vfx, dt) {
    if (player?.armor) {
      this.pilot(player);
      this.flow.draw(player, this);
    }
    else this.mode = null;
    for (const s of vfx.singularities) this.orbit(s);
    for (const e of combat.enemies) {
      if (e.hp <= 0) continue;
      if (e.thrown) {
        const pos = e.mesh.position;
        b.copy(pos).addScaledVector(e.vel, -0.06);
        this.batch.add(PLUME, pos, b, 0.65, color.set(e.thrown.color), 0.18, this.clock * 55);
      }
      if (e.brain?.state === 'dash') {
        // The rival's jet wake follows the locked dash, never the player's next position.
        for (const leg of e.rig.legs) {
          leg.jet.getWorldPosition(a);
          b.copy(a).addScaledVector(e.brain.direction, -4.5);
          this.batch.add(PLUME, a, b, 0.48, color.set(e.cfg.color), 0, this.clock * 72);
        }
      }
      if (e.hp > e.maxHp * 0.45) continue;
      e.smokeIn = (e.smokeIn || 0) - dt;
      if (e.smokeIn > 0) continue;
      e.smokeIn = this.low ? 0.22 : 0.105;
      a.copy(e.mesh.position);
      a.y += e.cfg.radius * 0.46;
      const puff = this.emit(SMOKE, a, 0x383345, 0.41, 0.96, a, 1.05);
      puff.velocity.copy(e.vel).multiplyScalar(0.13);
      puff.velocity.y += 3.2;
      this.emit(FIRE, a, orange, 0.36, 0.21);
    }
    for (const p of combat.playerProjectiles) {
      if (p.kind !== 'missile' || p.delay > 0) continue;
      const pos = p.mesh.position;
      b.copy(pos).addScaledVector(p.vel, -0.026);
      this.batch.add(PLUME, pos, b, 0.38, color.set(orange), 0, this.clock * 55);
    }
    for (const p of combat.enemyProjectiles) {
      const pos = p.mesh.position;
      b.copy(pos).addScaledVector(p.vel, -Math.min(p.life, 0.038));
      this.batch.add(BOLT, b, pos, 0.46, color.set(p.source?.cfg.color ?? 0xff4455), 0, this.clock * 56);
    }
    for (const s of this.slots) {
      if (!s.duration) continue;
      const t = s.life / s.duration;
      this.batch.add(s.kind, s.from, s.to, s.width, s.color, t, s.seed, s);
    }
    this.batch.flush();
  }
}
