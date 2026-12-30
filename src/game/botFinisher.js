import { AdditiveBlending, DoubleSide, MathUtils, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import { FINISH, SCENES } from './combatConfig.js';

const { smoothstep, lerp } = MathUtils;
const origin = new Vector3(), aim = new Vector3(), delta = new Vector3();

// Both the reticle prompt and the key press use the same eligibility check.
// A live grip or juggle is already a lock, even above the camera's aim line.
export function finisherTarget(combat, player, camera) {
  if (combat.cinematics?.active || !player.armor || player.isDying || player.hp <= 0 || player.weaponWheelOpen ||
      player.guard.active || player.dodgeTimer > 0 || player.powers.cast || player.meteor.phase ||
      player.aerialSlamActive || player.unibeamAnimTimer > 0 || player.missileAnimTimer > 0 ||
      player.grip.released || (player.meleeTimer > 0 && !player.meleeHitTriggered)) return null;
  const locked = player.grip.target || player.airCombo?.target;
  origin.copy(player.currPhysicsPos);
  origin.y += 1.35;
  camera.getWorldDirection(aim);
  let best = null, score = -Infinity;
  for (const e of combat.enemies) {
    if (!e.bot || e.type === 'dreadnought' || e.thrown || e.hp <= 0 ||
        e.hp > e.maxHp * FINISH.health || (locked && locked !== e)) continue;
    delta.subVectors(e.mesh.position, origin);
    const d = delta.length();
    if (d > FINISH.range + e.cfg.radius) continue;
    const dot = delta.normalize().dot(aim);
    if (!locked && dot < 0.45 && d > e.cfg.radius + 1) continue;
    const rank = 12 * dot - d;
    if (rank <= score || combat.physics?.palmSurface?.(origin, delta, d)) continue;
    best = e;
    score = rank;
  }
  return best;
}

// Sweep the actual bot down to the first roof or street. Low ceilings and
// low-altitude encounters use the short-range punch instead.
export function finishDrop(combat, player, enemy) {
  if (player.grounded && !enemy.airMotion) return 0;
  const travel = combat.physics?.verticalBotTravel?.(enemy.mesh.position, enemy.cfg.radius, -260) ?? 0;
  return travel <= -FINISH.minDrop ? travel : 0;
}

export function createPulse(shot) {
  const pulse = new Mesh(new RingGeometry(0.91, 1, shot.combat.vfx.effects.low ? 24 : 48),
    new MeshBasicMaterial({ color: shot.player.armor.colors.glow, transparent: true,
      blending: AdditiveBlending, side: DoubleSide, depthWrite: false, toneMapped: false }));
  pulse.visible = false;
  shot.combat.group.add(pulse);
  return pulse;
}

// The pilot's visual rig moves in the paused shot, never the Rapier capsule.
// Anchor the animated hand to the bot's chest for every armour scale.
export function botFrame(s, t) {
  const { enemy, player, center, forward, right, contact, hand } = s;
  const { mesh, hullMat, bot } = enemy;
  const p = player.parts, hero = player.rig;
  const dive = s.kind === 'skyHammer';
  const hitAt = dive ? FINISH.diveHit : FINISH.punchHit;
  const approach = smoothstep(t, 0.02, 0.64);
  const coil = smoothstep(t, 0.46, 1.04);
  const punch = smoothstep(t, 1.04, FINISH.punchHit);
  const drive = dive ? smoothstep(t, 0.88, hitAt) ** 1.65 : 0;
  const impact = t - hitAt;
  const recoil = smoothstep(impact, 0, 0.19);
  const release = smoothstep(impact, 0.34, SCENES[s.kind] - hitAt);
  const scale = bot.group.scale.x;
  mesh.position.copy(center);
  mesh.position.y += s.drop * drive;
  const b = bot.parts;
  b.body.rotation.set(-0.15 * approach - 0.39 * recoil - (dive ? 0.56 * coil : 0), 0, -0.14 * recoil);
  b.head.rotation.x = -0.55 * recoil + 0.19 * coil;
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1;
    b['shoulder' + i].rotation.set(-0.35 + recoil, 0, side * (0.46 + 0.66 * recoil));
    b['elbow' + i].rotation.x = -0.86 + 0.69 * recoil;
    b['hip' + i].rotation.x = -0.28 + 0.63 * drive - 0.44 * recoil;
    b['knee' + i].rotation.x = 0.64 + 0.48 * recoil;
  }
  b.body.localToWorld(contact.set(0, 0.39, 0.694));
  const reach = dive ? approach : punch;
  hero.rotation.set(dive ? 0.37 + 0.71 * coil - 0.65 * release : 0.04, s.yaw + Math.PI, 0, 'YXZ');
  p.spinePivot.rotation.set(0.28 * reach - 0.14 * coil, 0.61 * coil - 0.93 * reach, 0);
  p.head.rotation.x = -0.22 * reach;
  p.armR.shoulder.rotation.set(0.68 * coil * (1 - reach) - 1.7 * reach, 0, 0.46 - 0.68 * reach);
  p.armR.elbow.rotation.x = -1.46 + 1.34 * reach;
  p.armL.shoulder.rotation.set(-1.64 * approach + (dive ? 0.14 : 1.95) * punch, 0, -0.4 + 0.54 * approach);
  p.armL.elbow.rotation.x = -0.13 - 0.68 * (1 - approach);
  p.legL.leg.rotation.x = -0.85 + 0.48 * drive;
  p.legR.leg.rotation.x = 0.42 + 0.45 * drive;
  p.legL.knee.rotation.x = 1.48 - drive;
  hero.position.set(0, 0, 0);
  // Start on the left-hand catch, then transfer the anchor to the punching fist.
  p.armR.hand.localToWorld(hand.set(0, -0.055, 0));
  if (!dive) {
    p.armL.hand.localToWorld(delta.set(0, -0.055, 0));
    hand.lerp(delta, 1 - punch);
  }
  hero.position.subVectors(contact, hand)
    .addScaledVector(forward, (1 - approach) * 3.2 + release * 2.5);
  hero.position.y += (1 - approach) * 1.36 + (dive ? release * 1.5 : 0);
  hullMat.emissive.set(impact < 0 ? '#ff4321' : '#ffdfab');
  hullMat.emissiveIntensity = impact < 0 ? 0.04 + 0.05 * coil : 0.015 + 2.1 * Math.exp(-impact * 16);
  if (impact >= 0 && !s.hit) {
    s.hit = true;
    s.combat.sound.playMelee(true);
    if (dive) s.combat.sound.playExplosion(true);
  }
  const wave = smoothstep(impact, 0, 0.64);
  s.burst.visible = s.pulse.visible = impact >= 0 && wave < 1;
  s.burst.position.copy(contact);
  s.burst.rotation.z = t * 0.9;
  s.burst.scale.setScalar(0.42 + 2.7 * Math.sqrt(wave));
  s.burst.material.opacity = 1 - wave;
  s.pulse.position.copy(contact);
  s.pulse.rotation.set(dive ? -Math.PI / 2 : 0, dive ? 0 : s.yaw, 0);
  if (dive) s.pulse.position.y = mesh.position.y - enemy.cfg.radius + 0.09;
  s.pulse.scale.setScalar((dive ? 7 : 3.1) * Math.sqrt(wave) + 0.19);
  s.pulse.material.opacity = 0.86 * (1 - wave);

  // Sweep through a three-quarter view and linger on contact before pulling back.
  const orbit = lerp(0.14, 0.98, smoothstep(t, 0, SCENES[s.kind]));
  const distance = (8.8 - 2.45 * approach + 0.85 * drive + 3.2 * release) *
    Math.max(1, scale * 0.75) * Math.max(1, 1 / s.camera.aspect);
  s.focus.copy(contact).addScaledVector(forward, 0.54 + (1 - approach) * 1.45);
  s.focus.y += dive ? 0.1 - 1.18 * drive : -0.24;
  s.eye.copy(s.focus).addScaledVector(right, Math.cos(orbit) * distance)
    .addScaledVector(forward, Math.sin(orbit) * distance);
  s.eye.y += dive ? 2.6 - 1.25 * drive : 0.74 - 1.1 * approach;
  if (impact > 0) s.eye.y += Math.sin(impact * 83) * Math.exp(-impact * 10) * 0.24;
  s.camera.fov = 46 - 6 * approach + 8 * recoil;
}
