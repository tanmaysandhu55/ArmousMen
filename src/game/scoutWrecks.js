import * as T from 'three';
import { joints } from './botModel.js';
import { createScorch } from './palmLaser.js';
import { FIRE, SMOKE, STREAK } from './combatBatch.js';

// Half extents and local center offset from each rigid panel's pivot.
// The reduced version keeps elbows, knees and fins attached to their parents.
const pieces = [
  ['body', 0.64, 0.69, 0.46, 0, 0.15, 0],
  ['head', 0.42, 0.38, 0.37, 0, 0.39, 0.06],
  ...[-1, 1].flatMap((s, i) => [
    ['shoulder' + i, 0.26, 0.41, 0.3, s * 0.1, -0.2, 0],
    ['hip' + i, 0.21, 0.31, 0.22, s * 0.03, -0.3, 0],
  ]),
  ...[-1, 1].flatMap((s, i) => [
    ['elbow' + i, 0.21, 0.435, 0.24, s * 0.01, -0.42, 0],
    ['knee' + i, 0.21, 0.398, 0.28, s * 0.02, -0.38, 0.05],
    ['wing' + i, 0.164, 0.58, 0.12, s * 0.245, 0.4, -0.16],
  ]),
];
const forward = new T.Vector3(0, 0, 1);
const a = new T.Vector3(),
  b = new T.Vector3(),
  delta = new T.Vector3();
const white = 0xfff6e6,
  orange = 0xff641c;
const STAGGER = 0.4,
  BURN = 5,
  FADE = 0.65;

function slot(bank, cfg, parent) {
  const bot = bank.create('scout', cfg),
    root = new T.Group();
  root.add(bot.group);
  parent.add(root);
  for (const mesh of [bot.armor, bot.lights]) {
    // Fragments can leave the original bounding sphere.
    mesh.frustumCulled = false;
    mesh.material.transparent = true;
  }
  const mark = createScorch(parent);
  mark.scale.setScalar(6.5);
  const parts = pieces.map(([name, x, y, z, dx, dy, dz]) => ({
    joint: bot.parts[name],
    half: [x, y, z],
    offset: new T.Vector3(dx, dy, dz).multiplyScalar(bot.group.scale.x),
    velocity: new T.Vector3(),
    spin: new T.Vector3(),
    rotation: new T.Quaternion(),
    body: null,
  }));
  return {
    bot,
    root,
    mark,
    parts,
    normal: new T.Vector3(),
    impact: new T.Vector3(),
    dir: new T.Vector3(),
    velocity: new T.Vector3(),
    face: new T.Quaternion(),
    active: false,
  };
}
function retire(w) {
  w.active = w.root.visible = w.mark.visible = false;
  for (const p of w.parts) p.body?.setEnabled(false);
}

function copyPose(w, e) {
  const bot = w.bot;
  w.root.position.copy(e.mesh.position);
  w.root.quaternion.copy(e.mesh.quaternion);
  w.face.copy(e.mesh.quaternion);
  // Reconnect previously severed bones and restore the exact last pose.
  for (const [name, parent] of joints) {
    const joint = bot.parts[name],
      src = e.bot.parts[name];
    const mount = parent ? bot.parts[parent] : bot.group;
    if (joint.parent !== mount) mount.add(joint);
    joint.position.copy(src.position);
    joint.quaternion.copy(src.quaternion);
    joint.scale.copy(src.scale);
  }
  bot.armor.material.opacity = bot.lights.material.opacity = 1;
  bot.armor.material.emissive.setScalar(1);
  bot.armor.material.emissiveIntensity = 8;
  bot.lights.material.color.setScalar(3);
}

export class ScoutWrecks {
  constructor(combat) {
    this.combat = combat;
    this.fx = combat.vfx.effects;
    this.group = new T.Group();
    this.group.name = 'Scout wrecks';
    combat.scene.add(this.group);
    this.pool = [];
  }

  start(e, camera) {
    const fx = this.fx;
    const reduced = fx.low || camera.position.distanceToSquared(e.mesh.position) > 80 ** 2;
    const cap = fx.low ? 2 : 4;
    let w = this.pool.find((item) => !item.active);
    if (!w && this.pool.length < cap) {
      w = slot(this.combat.bots, e.cfg, this.group);
      this.pool.push(w);
    }
    if (!w) w = this.pool[this.pool.length - 1];
    retire(w);
    // Newest first, so switching to Low can shed older wrecks immediately.
    this.pool.splice(this.pool.indexOf(w), 1);
    this.pool.unshift(w);
    w.root.visible = w.active = true;
    w.age = 0;
    w.smoke = 0;
    w.fresh = true;
    w.broken = false;
    w.count = reduced ? 6 : 12;
    const geometry = reduced ? w.bot.models.far : w.bot.models.close;
    w.bot.armor.geometry = geometry.armor;
    w.bot.lights.geometry = geometry.lights;
    copyPose(w, e);
    const hit = e.finalHit;
    w.attack = hit?.attack ?? 'blast';
    w.dir.copy(hit?.impulse ?? e.vel);
    if (w.dir.lengthSq() < 0.001) w.dir.set(0, 0, -1);
    w.dir.normalize();
    w.velocity
      .copy(e.vel)
      .multiplyScalar(0.19)
      .addScaledVector(w.dir, w.attack === 'punch' ? 36 : 5);
    fx.pending = Math.max(0.06, fx.pending);
    fx.burst(hit?.point ?? e.mesh.position, white, 22, 19);
    this.combat.sound.playScout?.('failure', w.attack);
  }

  fall(w, dt, player, camera) {
    const { root, bot, age } = w;
    const u = Math.min(1, age / STAGGER);
    const flicker = 0.5 + 0.5 * Math.sin(age * 89 + Math.sin(age * 39) * 3);
    bot.armor.material.emissiveIntensity = age < 0.065 ? 7 : 0.02;
    bot.lights.material.color.setScalar(0.04 + flicker ** 3 * 3.3);
    bot.parts.head.rotation.x = u * 0.83;
    bot.parts.shoulder0.rotation.z = -0.4 - u * 0.8;
    bot.parts.shoulder1.rotation.z = 0.4 + Math.sin(20 * age) * 0.5;
    if (w.smoke <= 0) {
      const puff = this.fx.emit(SMOKE, root.position, 0x413847, 0.56, 1, root.position, 1.23);
      puff.velocity.y = 2.5;
      this.fx.emit(FIRE, root.position, orange, 0.56, 0.19);
      if (w.attack === 'laser' && age < STAGGER) {
        a.set(-0.76, 0.48, 0.48).applyQuaternion(root.quaternion).add(root.position);
        b.set(0.76, -0.15, 0.48).applyQuaternion(root.quaternion).add(root.position);
        this.fx.emit(STREAK, a, orange, 0.1, 0.145, b);
      }
      w.smoke = this.fx.low ? 0.09 : 0.045;
    }
    if (age <= STAGGER) {
      root.quaternion.copy(w.face);
      root.rotateZ(-0.43 * u + 0.17 * Math.sin(u * 11));
      root.rotateX(0.49 * u);
      return;
    }
    const t = age - STAGGER,
      step = Math.min(t, dt);
    root.rotation.x += step * 0.57;
    root.rotation.z += step * 6;
    const spin = w.attack === 'punch' ? 1.2 : 8;
    w.velocity.y = Math.max(-84, w.velocity.y - 67 * step);
    delta.copy(w.velocity);
    delta.x += spin * Math.cos(t * 5);
    delta.z += spin * Math.sin(t * 5);
    delta.multiplyScalar(step);
    const hit = this.combat.physics?.sweepWreck?.(root.position, delta);
    if (hit) {
      root.position.addScaledVector(delta, hit.time_of_impact);
      w.normal.copy(hit.normal1).normalize();
      if (!w.normal.lengthSq()) w.normal.copy(delta).normalize().negate();
    } else {
      root.position.add(delta);
      if (root.position.y > 0.95 && age < 10) return;
      if (age >= 10) {
        retire(w);
        return;
      }
      root.position.y = 0.95;
      w.normal.set(0, 1, 0);
    }
    this.breakApart(w, player, camera);
  }

  breakApart(w, player, camera) {
    const { root, bot, normal, dir } = w;
    const physics = this.combat.physics;
    w.broken = true;
    w.age = w.smoke = 0;
    w.impact.copy(root.position);
    w.mark.visible = !physics?.waterAreas?.some(
      (area) =>
        Math.abs(root.position.x - area.x) <= area.w / 2 &&
        Math.abs(root.position.z - area.z) <= area.d / 2 &&
        root.position.y <= area.y + area.h / 2 + 1.05,
    );
    w.mark.position.copy(root.position).addScaledVector(normal, -0.92);
    w.mark.quaternion.setFromUnitVectors(forward, normal);
    w.mark.material.uniforms.age.value = 0;
    const missile = w.attack === 'missile';
    this.fx.missileImpact(w.impact, orange, missile ? 1.64 : 1.12);
    this.combat.vfx.onStreetIncident?.(w.impact, 1.15, true);
    this.combat.sound.playScout?.('impact', w.attack);
    const strength = Math.max(0, 1 - camera.position.distanceTo(w.impact) / 85);
    if (strength) player.triggerCameraShake?.(strength * (missile ? 0.64 : 0.43), normal);
    bot.armor.material.emissive.set(orange);
    bot.lights.material.color.setScalar(0.15);
    // Keep the two skinned draws. Only separate bone transforms, never clone geometry.
    root.updateMatrixWorld(true);
    for (let i = 0; i < w.count; i++) {
      const p = w.parts[i];
      p.joint.getWorldPosition(p.velocity);
      p.joint.getWorldQuaternion(p.rotation);
    }
    for (let i = 0; i < w.count; i++) {
      const p = w.parts[i];
      root.add(p.joint);
      p.joint.quaternion.copy(p.rotation);
      p.joint.position.copy(p.velocity);
      p.joint.scale.setScalar(bot.group.scale.x);
    }
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    for (let i = 0; i < w.count; i++) {
      const p = w.parts[i],
        joint = p.joint;
      const center = a.copy(p.offset).applyQuaternion(joint.quaternion).add(joint.position);
      // Start on the open side of the contact plane, even after a wall strike.
      const depth = b.subVectors(center, w.mark.position).dot(normal);
      center.addScaledVector(normal, Math.max(0, Math.max(...p.half) - depth));
      const spread = missile ? 14 : w.attack === 'laser' ? 4 : 7;
      p.velocity
        .subVectors(center, w.impact)
        .normalize()
        .multiplyScalar(spread)
        .addScaledVector(dir, w.attack === 'punch' ? 13 : 5);
      p.velocity.y += 4;
      p.velocity.addScaledVector(normal, Math.max(0, 3 + (i % 4) - p.velocity.dot(normal)));
      p.spin.set(Math.sin(i + 2), 0.3 * Math.cos(i), Math.cos(i + 1)).multiplyScalar(6 + spread * 0.53);
      if (physics?.createScrapBody) {
        p.body ??= physics.createScrapBody(...p.half);
        p.body.setEnabled(true);
        p.body.setTranslation(center, true);
        p.body.setRotation(joint.quaternion, true);
        p.body.setLinvel(p.velocity, true);
        p.body.setAngvel(p.spin, true);
      }
    }
  }

  debris(w, dt) {
    const { bot, age } = w;
    if (age >= BURN + FADE) {
      retire(w);
      return;
    }
    const opacity = 1 - T.MathUtils.smoothstep(age, BURN, BURN + FADE);
    bot.armor.material.opacity = bot.lights.material.opacity = opacity;
    bot.armor.material.emissiveIntensity = 0.36 * Math.exp(-age * 2);
    w.mark.material.uniforms.age.value = (2 * age) / (BURN + FADE);
    for (let i = 0; i < w.count; i++) {
      const { joint, body, offset, velocity, spin } = w.parts[i];
      if (body) {
        joint.quaternion.copy(body.rotation());
        joint.position.copy(body.translation()).sub(a.copy(offset).applyQuaternion(joint.quaternion));
      } else {
        velocity.y -= 26 * dt;
        joint.position.addScaledVector(velocity, dt);
        if (joint.position.y < 0.32) {
          joint.position.y = 0.32;
          velocity.y = Math.abs(velocity.y) * 0.4;
          spin.multiplyScalar(0.8);
        }
        joint.rotateX(spin.x * dt);
        joint.rotateZ(spin.z * dt);
      }
      if (w.smoke > 0 || age >= BURN) continue;
      if (w.attack === 'laser' && age < 1.1) {
        a.set(-0.21, 0, 0.19).applyQuaternion(joint.quaternion).add(joint.position);
        b.set(0.21, 0, 0.19).applyQuaternion(joint.quaternion).add(joint.position);
        this.fx.emit(STREAK, a, orange, 0.088, 0.115, b);
      }
      if (i < (this.fx.low ? 1 : 3)) {
        const pos = a.copy(offset).applyQuaternion(joint.quaternion).add(joint.position);
        // Let flames rise from the exposed upper surface.
        pos.y += i === 0 ? 0.61 : 0.34;
        const puff = this.fx.emit(SMOKE, pos, 0x383444, 0.41, 1.1, pos, 1.08);
        puff.velocity.set(0.72, 2.45, 0.18);
        if (age < 4.5) {
          const heat = 1 - T.MathUtils.smoothstep(age, 2.7, 4.5);
          const flame = this.fx.emit(FIRE, pos, orange, (i ? 0.37 : 0.59) * heat, 0.25);
          flame.velocity.set(Math.sin(age * 33) * 0.46, 1.75, 0.14);
        }
      }
    }
    if (w.smoke <= 0) w.smoke = this.fx.low ? 0.105 : 0.077;
  }

  update(dt, player, camera) {
    const light = this.combat.palmLaser.impact;
    let budget = this.fx?.low ? 12 : 48;
    for (const w of this.pool) {
      if (!w.active) continue;
      if (w.count > budget) {
        retire(w);
        continue;
      }
      budget -= w.count;
      if (!w.fresh) {
        w.age += dt;
        w.smoke -= dt;
        if (w.broken) this.debris(w, dt);
        else this.fall(w, dt, player, camera);
      }
      w.fresh = false;
      const power = w.broken
        ? 130 * Math.max(0, 1 - w.age / 0.225) ** 2
        : 24 * Math.max(0, 1 - w.age / 0.09);
      if (power > light.intensity) {
        light.intensity = power;
        light.color.set(w.broken ? orange : white);
        light.position.copy(w.broken ? w.impact : w.root.position);
      }
    }
  }

  clear() {
    for (const w of this.pool) {
      retire(w);
      for (const p of w.parts) if (p.body) this.combat.physics.world.removeRigidBody(p.body);
      w.bot.armor.material.dispose();
      w.bot.lights.material.dispose();
      w.bot.skeleton.dispose();
      w.mark.material.dispose();
    }
    this.group.clear();
    this.pool.length = 0;
  }
}
