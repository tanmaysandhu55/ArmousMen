import { AdditiveBlending, Color, DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import { CHIP, CombatBatch, FIRE, FLARE, PLUME, SMOKE, STREAK, WAVE } from './combatBatch.js';
import { FINISH } from './combatConfig.js';

const a = new Vector3(), b = new Vector3();
const heat = new Color(0xff7629), gold = new Color(0xffd589), ash = new Color(0x604448);

export function createPulse(s) {
  s.low = s.combat.vfx.effects.low;
  s.impact = new Vector3();
  s.tint = new Color(s.player.armor.colors.glow);
  s.trails = new CombatBatch(s.combat.group, s.low ? 48 : 112);
  const pulse = new Mesh(new RingGeometry(0.96, 1, s.low ? 24 : 64),
    new MeshBasicMaterial({ color: s.tint, transparent: true, blending: AdditiveBlending,
      side: DoubleSide, depthWrite: false, toneMapped: false }));
  pulse.visible = false;
  s.combat.group.add(pulse);
  return pulse;
}

// One instanced draw, driven by cinematic time. The gameplay particle pool
// stays frozen, including any missiles or smoke that were already on screen.
function jets(s, leg, t) {
  leg.bootFlame.getWorldPosition(a);
  leg.ankle.getWorldPosition(b);
  b.subVectors(a, b).normalize().multiplyScalar(s.boost * (0.94 + 0.08 * Math.sin(67 * t))).add(a);
  s.trails.add(PLUME, a, b, 0.115 + 0.042 * s.boost, s.tint, 0, t * 46);
  s.trails.add(STREAK, a, a, 0.23, s.tint, 0.46, 0);
}

function sparks(s, age, size, dive) {
  if (age < 0 || age >= 0.76) return;
  const n = s.low ? 18 : 46;
  for (let i = 0; i < n; i++) {
    const u = age / (0.38 + (i % 9) * 0.047);
    if (u >= 1) continue;
    const angle = 2.4 * i, speed = (1.52 + i % 7 * 0.51) * size;
    const r = speed * u * (1.64 - 0.64 * u);
    a.copy(s.impact).addScaledVector(s.right, Math.cos(angle) * r)
      .addScaledVector(s.forward, (dive ? Math.sin(angle) : Math.sin(i * 18) * 0.63) * r);
    a.y += r * (dive ? 0.48 * Math.abs(Math.cos(i * 9)) : Math.sin(angle)) - 2.8 * age * age;
    b.copy(a).lerp(s.impact, 0.18 * (1 - u));
    if (i % 5 === 0) s.trails.add(CHIP, a, a, 0.085 * size, heat, u, i);
    else s.trails.add(STREAK, a, b, 0.022 * size, i % 3 ? gold : s.tint, u, i);
  }
}

export function drawFinishEffects(s, t, hit, dive, kick, drive) {
  const { player, enemy, combat, contact, trails, charge } = s;
  const sound = combat.sound, p = player.parts;
  const jab = t - FINISH.jab;
  jets(s, p.legL, t);
  jets(s, p.legR, t);
  if (!s.launched) {
    s.launched = true;
    sound.playDodge?.();
  }
  if (!dive && jab >= 0 && !s.jabbed) {
    s.jabbed = true;
    s.impact.copy(contact);
    sound.playHit?.();
  }
  if (charge > 0.08 && !s.charging) {
    s.charging = true;
    sound.playOverloadCharge?.(Math.min(0.54, -hit));
  }
  if (hit >= 0 && !s.hit) {
    s.hit = true;
    s.impact.copy(contact);
    sound.playMelee(true);
    if (dive) sound.playExplosion(true);
    else sound.playOverloadRelease?.();
  }
  if (!dive && jab >= 0 && jab < 0.35) {
    trails.add(WAVE, s.impact, s.impact, 0.19 + jab * 3, s.tint, jab / 0.35, 0);
    sparks(s, jab * 2.2, 0.48, false);
  }
  if (drive > 0 && drive < 1) {
    // Glancing trails pass outside the silhouettes during the descent.
    for (let i = 0; i < (s.low ? 6 : 16); i++) {
      const phase = (drive * 3 + i * 0.618) % 1;
      a.copy(contact).addScaledVector(s.forward, (i % 2 ? -1 : 1) * (1.6 + i % 5 * 0.43))
        .addScaledVector(s.right, Math.sin(i * 7) * 1.4);
      a.y += phase * 7 - 3;
      b.copy(a);
      b.y += 0.41 + 1.3 * drive;
      trails.add(STREAK, a, b, 0.014, s.tint, 1 - 0.65 * Math.sin(phase * Math.PI), i);
    }
  }
  if (charge > 0.01) {
    p.armR.hand.getWorldPosition(s.hand);
    trails.add(STREAK, s.hand, s.hand, 0.12 + 0.31 * charge, s.tint, 0.24, t);
    trails.add(FLARE, s.hand, s.hand, charge * 0.94, s.tint, 0.39, t);
    for (let i = 0; i < (s.low ? 6 : 15); i++) {
      const u = (i * 0.618 + t * 2) % 1, angle = i * 2.4 + t * 3.6;
      const r = charge * (0.13 + 0.76 * (1 - u));
      a.copy(s.hand).addScaledVector(s.forward, r * Math.cos(angle)).addScaledVector(s.right, r * Math.sin(i));
      a.y += r * Math.sin(angle);
      b.copy(a).lerp(s.hand, 0.24);
      trails.add(STREAK, a, b, 0.018, s.tint, 1 - u, i);
    }
  }
  const hull = enemy.hullMat;
  hull.emissive.set(hit < 0 ? '#ff4321' : '#ffce82');
  hull.emissiveIntensity = hit < 0 ? 0.018 + (!dive && jab >= 0 ? 0.51 * Math.exp(-jab * 18) : 0) :
    0.016 + 1.87 * Math.exp(-hit * 19) + 0.13 * kick * Math.sin(hit * 49) ** 4;
  const wave = Math.sqrt(Math.min(1, Math.max(0, hit / 0.62)));
  s.burst.visible = s.pulse.visible = hit >= 0 && wave < 1;
  if (hit >= 0) {
    s.burst.position.copy(s.impact);
    s.burst.rotation.y = s.yaw + 0.74;
    s.burst.scale.setScalar(0.26 + 1.63 * wave);
    s.burst.material.opacity = (1 - wave) ** 2;
    s.pulse.position.copy(s.impact);
    s.pulse.rotation.set(dive ? -Math.PI / 2 : 0, dive ? 0 : s.yaw, 0);
    if (dive) s.pulse.position.y = enemy.mesh.position.y - enemy.cfg.radius + 0.09;
    s.pulse.scale.setScalar((dive ? 6.7 : 2.32) * wave + 0.12);
    s.pulse.material.opacity = 0.86 * (1 - wave);
    sparks(s, hit, 1, dive);
    if (hit < 0.31) {
      trails.add(FLARE, s.impact, s.impact, 2.66, gold, hit / 0.31, 0);
      trails.add(FIRE, s.impact, s.impact, 0.53 + wave, heat, hit / 0.31, hit);
    }
    for (let i = 0; i < (s.low ? 5 : 16); i++) {
      a.copy(dive ? s.pulse.position : contact);
      const r = dive ? wave * (2.4 + i % 4 * 0.68) : wave * 0.68;
      a.x += Math.sin(i * 2.4) * r;
      a.z += Math.cos(i * 2.4) * r;
      a.y += hit * (0.72 + i % 3 * 0.59);
      trails.add(SMOKE, a, a, (dive ? 1.14 : 0.54) * wave, ash, Math.min(1, hit + 0.11), i);
    }
  }
  trails.flush();
}
