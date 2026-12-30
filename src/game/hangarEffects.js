import { Color, MathUtils, Vector3 } from 'three';
import { STREAK, PLUME, FIRE, FLARE, WAVE, SMOKE } from './combatBatch.js';
import { SEQUENCES } from './assemblySequences.js';
import { pulse } from './hangarPose.js';

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const a = new Vector3(), b = new Vector3(), center = new Vector3(), tint = new Color();
const smoke = new Color('#322341');

// Write directly into the existing GPU batch. Hangar effects have no lifetime
// outside this frame and never enter the combat particle pool.
export function drawSuitUp(player, key, t) {
  const { rig, parts } = player;
  const fx = player.vfx.effects;
  const batch = fx.batch;
  rig.updateWorldMatrix(true, false);
  tint.set(player.armor.colors.glow).multiplyScalar(1.7);
  const matrix = rig.matrixWorld;
  const power = pulse(t, 0.35, 0.61, 0.8, 0.97);

  function segment(x, y, z, u, v, w, size, strength, kind = STREAK) {
    if (strength <= 0) return;
    a.set(x, y, z).applyMatrix4(matrix);
    b.set(u, v, w).applyMatrix4(matrix);
    batch.add(kind, a, b, size, tint, 1 - Math.min(1, strength), 36 * t);
  }

  function impact(hit, radius) {
    const age = (t - hit) / 0.16;
    if (age < 0 || age >= 1) return;
    const n = fx.budget(36);
    const r = radius * (1 - (1 - age) ** 3);
    for (let i = 0; i < n; i++) {
      const angle = tau * i / n, next = angle + tau / n;
      segment(r * cos(angle), 0.05, r * sin(angle), r * cos(next), 0.05, r * sin(next),
        0.046, 0.85 * (1 - age));
      if (i % 2 === 0) {
        const y = 1.8 * age * (1 - age) * (0.8 + 0.28 * cos(i * 31));
        segment(r * cos(angle), y, r * sin(angle), 0.92 * r * cos(angle), y * 0.8, 0.92 * r * sin(angle),
          0.018, 1 - age, PLUME);
      }
    }
  }

  const lock = SEQUENCES[key].lock;
  const flash = pulse(t, lock - 0.04, lock, lock + 0.008, lock + 0.095);
  if (flash) {
    parts.head.updateWorldMatrix(true, false);
    a.set(0, 0.03, 0.24).applyMatrix4(parts.head.matrixWorld);
    batch.add(FLARE, a, a, 0.81, tint, 1 - flash, 0);
  }

  switch (key) {
    case 'vanguard': {
      const n = fx.budget(32);
      const scan = pulse(t, 0.02, 0.14, 0.54, 0.72);
      for (let i = 0; i < n; i++) {
        const theta = t * 15 + i * tau / n, end = theta + tau / n;
        const y = 0.1 + t * 3.1;
        segment(0.8 * cos(theta), y, 0.8 * sin(theta), 0.8 * cos(end), y, 0.8 * sin(end),
          0.021, scan * (i % 4 ? 0.3 : 0.75));
      }
      parts.armR.hand.updateWorldMatrix(true, false);
      a.set(0, -0.16, 0).applyMatrix4(parts.armR.hand.matrixWorld);
      const aim = pulse(t, 0.61, 0.74, 0.79, 0.87);
      batch.add(WAVE, a, a, 0.26, tint, 1 - aim, 0);
      batch.add(FLARE, a, a, 0.77, tint, 1 - aim, 0);
      break;
    }
    case 'interceptor':
      for (const leg of [parts.legL, parts.legR]) {
        leg.foot.updateWorldMatrix(true, false);
        a.set(0, -0.04, 0).applyMatrix4(leg.foot.matrixWorld);
        b.copy(a);
        b.z -= 1.12 * power;
        b.y -= 0.33 * power;
        batch.add(PLUME, a, b, 0.126, tint, 1 - power, 27 * t);
      }
      for (let i = 0; i < fx.budget(18); i++) {
        const x = (i % 2 ? 1 : -1) * (0.54 + 0.28 * sin(5 * i));
        const y = (i * 0.39 + t * 8) % 2.15;
        segment(x, y, -0.22, x, y - 0.43, -1.15, 0.022, power * 0.67, PLUME);
      }
      break;
    case 'titan':
      impact(0.65, 1.12);
      impact(0.81, 0.87);
      break;
    case 'nighthawk':
      for (let i = 0; i < fx.budget(24); i++) {
        const theta = 13 * t + i * 2.4;
        a.set(0.75 * cos(theta), (i * 0.51 + t * 3.4) % 2.12, 0.48 * sin(theta)).applyMatrix4(matrix);
        batch.add(SMOKE, a, a, 0.29, smoke, 1 - power, theta);
        segment(0.75 * cos(theta), 1.18 + sin(i), 0.36 * sin(theta),
          0.75 * cos(theta - 0.68), 1.31 + sin(i), 0.36 * sin(theta - 0.68), 0.022, power * 0.52, PLUME);
      }
      break;
    case 'starburst': {
      const n = fx.budget(32);
      for (let i = 0; i < n; i++) {
        const angle = i * tau / n + t * 1.6;
        const r = (i % 2 ? 1.12 : 1.43) * power;
        segment(0, 1.6, -0.32, r * cos(angle), 1.6 + r * sin(angle), -0.45, 0.048, power * 0.69, PLUME);
      }
      parts.chest.updateWorldMatrix(true, false);
      a.set(0, 0.14, 0.27).applyMatrix4(parts.chest.matrixWorld);
      batch.add(FLARE, a, a, 1.4, tint, 1 - power, 0);
      break;
    }
    case 'sentinel': {
      parts.armL.hand.updateWorldMatrix(true, false);
      center.set(0, -0.24, 0).applyMatrix4(parts.armL.hand.matrixWorld);
      for (let i = 0; i < 6; i++) {
        const angle = i * PI / 3 + t * 0.7;
        for (let j = 0; j < (fx.low ? 1 : 2); j++) {
          const r = (0.43 - j * 0.09) * power;
          a.copy(center); b.copy(center);
          a.x += r * cos(angle); a.y += r * sin(angle);
          b.x += r * cos(angle + PI / 3); b.y += r * sin(angle + PI / 3);
          batch.add(STREAK, a, b, 0.024, tint, 1 - power * 0.74, 0);
        }
      }
      break;
    }
    case 'Shogun': {
      const cut = MathUtils.smoothstep(t, 0.61, 0.76);
      const fade = pulse(t, 0.61, 0.7, 0.75, 0.86);
      const n = fx.budget(26);
      for (let i = 0; i < n; i++) {
        const angle = -1.16 + 2.38 * cut * i / n, next = angle + 2.38 * cut / n;
        segment(1.36 * sin(angle), 1.34 + angle * 0.5, 1.25 * cos(angle),
          1.36 * sin(next), 1.34 + next * 0.5, 1.25 * cos(next),
          0.067 * sin(PI * (i + 0.5) / n), fade * (0.14 + 0.69 * i / n));
      }
      break;
    }
    case 'Oni':
      for (const arm of [parts.armL, parts.armR]) {
        arm.hand.updateWorldMatrix(true, false);
        a.set(0, -0.09, 0).applyMatrix4(arm.hand.matrixWorld);
        batch.add(FIRE, a, a, 0.28, tint, 1 - power, 25 * t);
      }
      impact(0.7, 1.43);
      break;
    case 'Tsuru': {
      const count = fx.budget(20);
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? -1 : 1, u = Math.floor(i / 2) * 2 / count;
        const x = side * (0.31 + power * (1.08 - 0.64 * u * u));
        const y = 1.54 - u * 1.54 + power * 0.92;
        segment(x, y, -0.3, x - (0.68 - u * 0.48) * side, y - 0.52 + 0.14 * u, -0.23, 0.065, power * 0.79, PLUME);
      }
      break;
    }
    case 'Raijin':
      parts.chest.updateWorldMatrix(true, false);
      for (let i = 0; i < 3; i++) {
        const beat = 0.5 + i * 0.14;
        const energy = pulse(t, beat - 0.05, beat, beat + 0.02, beat + 0.14);
        if (!energy) continue;
        const x = (i % 2 ? 1 : -1) * (0.49 - 0.11 * i);
        center.set(x, 0.43 + i * 0.18, -0.4).applyMatrix4(parts.chest.matrixWorld);
        batch.add(FLARE, center, center, 0.98, tint, 1 - energy, 0);
        a.copy(center);
        const n = fx.budget(12);
        for (let j = 1; j <= n; j++) {
          b.copy(center);
          b.x += 0.13 * sin(2.56 * j + Math.floor(t * 36)) + x * j / n;
          b.y += 1.15 * j / n;
          batch.add(STREAK, a, b, 0.036, tint, 1 - energy, 0);
          a.copy(b);
        }
      }
      break;
  }
  batch.flush();
}
