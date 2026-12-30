import { drawWeapons, drumBeats } from './hangarWeapons.js';
import { Color, MathUtils, Vector3 } from 'three';
import { STREAK, PLUME, FIRE, FLARE, WAVE, SMOKE } from './combatBatch.js';
import { bladePoint, CUT_START, CUT_END } from './katanaDraw.js';
import { ONI_HIT, SEQUENCES } from './assemblySequences.js';
import { pulse } from './hangarPose.js';

const { sin, cos, PI } = Math;
const tau = 2 * PI;
const drums = [[0.493, 0.431], [0.412, 0.646], [0.23, 0.784]];
const a = new Vector3(), b = new Vector3(), center = new Vector3(), tint = new Color();
const amber = new Color('#ffb345').multiplyScalar(1.8), soot = new Color('#604535');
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

  function impact(hit, radius, z = 0, sparks = true) {
    const age = (t - hit) / 0.16;
    if (age < 0 || age >= 1) return;
    const n = fx.budget(sparks ? 36 : 24);
    const r = radius * (1 - (1 - age) ** 3);
    for (let i = 0; i < n; i++) {
      const angle = tau * i / n, next = angle + tau / n;
      segment(r * cos(angle), 0.05, z + r * sin(angle), r * cos(next), 0.05, z + r * sin(next),
        0.046, 0.85 * (1 - age));
      if (sparks && i % 2 === 0) {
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
      // The ribbon follows earlier positions of the actual cutting edge.
      const n = fx.budget(24);
      const slash = pulse(t, CUT_START, 0.68, CUT_END, 0.842);
      const turn = Math.min(CUT_END, t);
      const tail = Math.max(CUT_START, t - 0.112);
      if (slash > 0) {
        for (let i = 0; i < n; i++) {
          const u = i / n;
          bladePoint(tail + (turn - tail) * u, 1, a).applyMatrix4(matrix);
          bladePoint(tail + (turn - tail) * (u + 1 / n), 1, b).applyMatrix4(matrix);
          batch.add(STREAK, a, b, 0.016 + 0.036 * u, tint, 1 - slash * u * 0.78, 0);
          if (!fx.low) {
            bladePoint(tail + (turn - tail) * u, 0.62, b).applyMatrix4(matrix);
            batch.add(PLUME, a, b, 0.085, amber, 1 - slash * u * 0.16, i);
          }
        }
      }
      const glint = pulse(t, 0.50, 0.58, 0.735, 0.82);
      if (glint > 0) {
        bladePoint(t, 0.07 + 0.93 * MathUtils.smoothstep(t, 0.50, 0.605), a).applyMatrix4(matrix);
        batch.add(FLARE, a, a, 0.42, amber, 1 - glint, 0);
      }
      break;
    }
    case 'Oni': {
      const age = (t - ONI_HIT) / 0.23;
      const heat = pulse(t, 0.28, 0.535, 0.63, 0.815);
      const n = fx.budget(6);
      for (const arm of [parts.armL, parts.armR]) {
        const side = arm === parts.armL ? -1 : 1;
        arm.hand.updateWorldMatrix(true, false);
        center.set(0, -0.055, 0).applyMatrix4(arm.hand.matrixWorld);
        if (heat > 0) {
          batch.add(FIRE, center, center, 0.14 + 0.05 * heat, tint, 1 - heat * 0.84, 22 * t);
          for (let i = 0; i < n; i++) {
            const phase = (i / n + 7 * t) % 1;
            const theta = 2.4 * i + 12 * t * side;
            a.copy(center);
            a.x += 0.114 * cos(theta);
            a.z += 0.114 * sin(theta);
            a.y += 0.27 * phase;
            b.copy(a);
            b.y += 0.069 + 0.11 * phase;
            b.x += 0.045 * sin(theta + phase);
            batch.add(PLUME, a, b, 0.049, i % 2 ? amber : tint, 1 - heat * (1 - phase), theta);
          }
        }
        if (age < 0 || age >= 1) continue;
        const x = side * 0.48;
        a.set(x, 0.093, 0.76).applyMatrix4(matrix);
        batch.add(FLARE, a, a, 1.02, amber, Math.min(1, age * 4), 0);
        for (let i = 0; i < n; i++) {
          const theta = i * 2.4, dx = cos(theta), dz = sin(theta);
          const r = (0.48 + 0.31 * cos(3 * i)) * Math.min(1, age * 5);
          const y = 0.047;
          const mx = x + r * (0.47 * dx - 0.15 * dz);
          const mz = 0.76 + r * (0.47 * dz + 0.15 * dx);
          segment(x, y, 0.76, mx, y, mz, 0.018, 0.7 * (1 - age));
          segment(mx, y, mz, x + r * dx, y, 0.76 + r * dz, 0.012, 0.55 * (1 - age));
          const d = age * (0.78 + 0.49 * sin(i * 7));
          const h = (1.43 + 1.1 * sin(i * 9)) * age * (1 - age);
          segment(x + d * dx, y + h, 0.76 + d * dz, x + d * dx * 0.91,
            y + h * 0.94, 0.76 + d * dz * 0.91, 0.024, 1 - age, PLUME);
          if (i % 2 === 0) {
            a.set(x + dx * age * 0.73, 0.14 + 0.23 * age, 0.76 + dz * age * 0.73).applyMatrix4(matrix);
            batch.add(SMOKE, a, a, 0.17 + 0.32 * age, soot, 0.27 + 0.73 * age, theta);
          }
        }
      }
      impact(ONI_HIT, 1.48, 0.76, false);
      break;
    }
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
    case 'Raijin': {
      // Strike the lower and middle drums in turn, then light the top pair.
      parts.chest.updateWorldMatrix(true, false);
      for (let i = 0; i < 3; i++) {
        const beat = drumBeats[i];
        const energy = pulse(t, beat - 0.05, beat, beat + 0.02, beat + 0.14);
        if (!energy) continue;
        const [x, y] = drums[i];
        for (let hand = 0; hand < 2; hand++) {
          if (i !== 2 && hand !== 1 - i) continue;
          const side = hand ? -1 : 1;
          center.set(side * x, y, -0.4).applyMatrix4(parts.chest.matrixWorld);
          batch.add(FLARE, center, center, 0.84, tint, 1 - energy, 0);
          a.copy(center);
          const n = fx.budget(10);
          for (let j = 1; j <= n; j++) {
            b.copy(center);
            b.x += 0.105 * sin(2.56 * j + Math.floor(t * 36)) + side * 0.41 * j / n;
            b.y += 0.94 * j / n;
            batch.add(STREAK, a, b, 0.032, tint, 1 - energy, 0);
            a.copy(b);
          }
        }
      }
      break;
    }
  }
  drawWeapons(player, key, t, tint);
  batch.flush();
}
