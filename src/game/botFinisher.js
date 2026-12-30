import { MathUtils, Vector3 } from 'three';
import { FINISH } from './combatConfig.js';
import { drawFinishEffects } from './finishEffects.js';

const { smoothstep } = MathUtils;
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

// A different movement path for each attack. The rig travels around its hips.
// Only lock the last few frames of a strike to the actual knuckles.
function breaker(s, t, hit, kick, out) {
  const rig = s.player.rig, p = s.player.parts;
  const rush = smoothstep(t, 0, FINISH.jab);
  const jab = smoothstep(t, FINISH.jab - 0.17, FINISH.jab) - smoothstep(t, FINISH.jab + 0.04, 0.82);
  const wind = smoothstep(t, FINISH.jab + 0.06, FINISH.punchHit - 0.17);
  const fire = smoothstep(hit, -0.16, 0);
  const pull = smoothstep(hit, 0.19, 0.52);
  const cross = fire - pull;
  const load = wind - fire;
  const twist = 0.52 * jab + 0.85 * load - 0.64 * cross;
  const stride = 1 - rush + fire - kick;
  rig.rotation.set(0.32 * stride - 0.27 * load + 0.19 * cross - 0.25 * out,
    s.yaw + Math.PI, 0.19 * load - 0.18 * cross, 'YXZ');
  p.pelvisPivot.rotation.set(0, 0.29 * twist, -0.12 * load);
  p.spinePivot.rotation.set(0.11 + 0.23 * load, 0.71 * twist, -0.14 * jab + 0.19 * cross);
  p.head.rotation.set(-0.22 - 0.27 * stride + 0.3 * out, -0.74 * twist, 0.1 * load);
  p.armL.shoulder.rotation.set(-0.32 - 1.52 * jab - 0.63 * load + 1.12 * cross, 0, -0.59 + 0.8 * jab - 0.45 * out);
  p.armL.elbow.rotation.x = -1.25 + 1.13 * jab + 0.62 * cross + 0.74 * out;
  p.armR.shoulder.rotation.set(0.19 + 0.81 * load - 1.87 * cross - 0.52 * pull, 0, 0.54 + 0.61 * load - 0.59 * cross);
  p.armR.elbow.rotation.x = -1.18 - 0.71 * load + 1.06 * cross - 0.86 * pull + out;
  p.legL.leg.rotation.set(-0.44 - 0.73 * load - 0.59 * cross + 0.53 * stride, 0, -0.22);
  p.legL.knee.rotation.x = 0.8 + 0.84 * load + 0.48 * cross;
  p.legR.leg.rotation.set(0.54 - 1.32 * jab - 0.46 * load - 1.24 * out, 0, 0.21);
  p.legR.knee.rotation.x = 0.34 + 0.89 * jab + 0.88 * out;

  const gap = 0.99 + 3.8 * (1 - rush) + 0.92 * load + 2.1 * out;
  rig.position.copy(s.contact).addScaledVector(s.forward, gap)
    .addScaledVector(s.right, 0.86 * (1 - rush) - 0.41 * load + 0.54 * out);
  rig.position.y += -0.68 - 0.46 * (1 - rush) + 0.36 * load + 0.36 * out;
  centerHips(s);
  anchor(s, p.armL.hand, smoothstep(jab, 0.52, 1));
  anchor(s, p.armR.hand, smoothstep(cross, 0.42, 1));
  s.boost = 0.19 + 0.84 * (1 - rush) + 0.9 * stride + 0.44 * Math.sin(out * Math.PI);
  s.charge = load;
}

function hammer(s, t, hit, kick, out, drive) {
  const rig = s.player.rig, p = s.player.parts;
  const vault = smoothstep(t, 0, 0.83);
  const roll = smoothstep(t, 0.09, 0.97);
  const tuck = Math.sin(roll * Math.PI);
  const dive = smoothstep(t, 0.82, FINISH.drive);
  const reach = smoothstep(t, 1, FINISH.drive) - smoothstep(hit, 0.17, 0.53);
  const pitch = 0.31 - 0.46 * tuck + 1.69 * dive - 2.2 * out;
  rig.rotation.set(pitch, s.yaw + Math.PI, 2 * Math.PI * roll + 0.24 * out - 0.26 * Math.sin(Math.PI * drive), 'YXZ');
  p.pelvisPivot.rotation.set(-0.22 * tuck, -0.18 * reach, 0.06 * reach);
  p.spinePivot.rotation.set(0.18 + 0.47 * tuck - 0.21 * reach, 0.61 * vault - 0.97 * reach, 0);
  p.head.rotation.set(-0.39 + 0.48 * tuck - 0.21 * reach, -0.34 * (vault - reach), 0);
  p.armR.shoulder.rotation.set(0.44 + 0.71 * vault - 2.36 * reach - 1.24 * out, 0, 0.81 - 0.94 * reach);
  p.armR.elbow.rotation.x = -1.54 + 1.44 * reach + 1.03 * out;
  p.armL.shoulder.rotation.set(0.36 - 1.55 * tuck + 0.5 * reach, 0, -1.21 + 0.97 * reach + 0.73 * tuck);
  p.armL.elbow.rotation.x = -0.53 - 0.87 * tuck;
  p.legL.leg.rotation.set(-0.74 - 0.73 * tuck + 0.14 * reach - 0.42 * out, 0, -0.22);
  p.legR.leg.rotation.set(0.23 - 1.3 * tuck - 0.29 * reach - 0.11 * out, 0, 0.14);
  p.legL.knee.rotation.x = 1.38 + 0.49 * tuck - 0.41 * reach;
  p.legR.knee.rotation.x = 0.57 + 1.23 * tuck + 0.31 * kick;

  rig.position.copy(s.contact).addScaledVector(s.forward, 3.3 - 1.87 * vault - 1.04 * dive + 2.2 * out)
    .addScaledVector(s.right, 1.46 * Math.sin(vault * Math.PI) + 0.89 * out);
  rig.position.y += -0.78 + 4.37 * vault - 2.21 * dive + 0.46 * Math.sin(Math.PI * out) - 1.14 * out;
  centerHips(s);
  anchor(s, p.armR.hand, smoothstep(reach, 0.49, 1));
  s.boost = 0.32 + 1.3 * (1 - vault) + 1.5 * (dive - kick) + 0.74 * Math.sin(out * Math.PI);
  s.charge = vault - dive;
}

// Rotate around the pelvis rather than swinging the feet around the origin.
function centerHips(s) {
  const hero = s.player.rig;
  delta.copy(s.player.parts.pelvisPivot.position).multiply(hero.scale).applyQuaternion(hero.quaternion);
  hero.parent.worldToLocal(hero.position).sub(delta);
}

function anchor(s, joint, weight) {
  if (weight <= 0) return;
  joint.localToWorld(s.hand.set(0, -0.055, 0));
  s.player.rig.position.addScaledVector(delta.subVectors(s.contact, s.hand), weight);
}

function react(s, t, dive, kick, out, drive) {
  const { enemy, center, contact } = s;
  const b = enemy.bot.parts;
  const jab = dive ? 0 : smoothstep(t, FINISH.jab, FINISH.jab + 0.11) - smoothstep(t, 0.59, 1.2);
  const up = dive ? smoothstep(t, 0.38, FINISH.drive + 0.19) : 0;
  const whip = Math.sin(kick * Math.PI);
  const limp = smoothstep(out, 0.24, 1);
  enemy.mesh.position.copy(center);
  enemy.mesh.position.y += s.drop * drive;
  // Settle the back plating near the surface without moving the collider.
  b.body.position.y = -0.96 * drive ** 4;
  b.body.rotation.set(-0.29 * jab - 1.17 * up - (dive ? 0.3 : 0.78) * kick - 0.13 * whip + 0.14 * limp,
    -0.46 * jab + 0.31 * kick, 0.24 * jab - 0.23 * kick);
  b.head.rotation.set(-0.41 * jab - 0.27 * up - 0.56 * whip + 0.76 * limp, -0.54 * jab + 0.25 * kick, 0.24 * limp);
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1;
    const flinch = jab * (i ? 1 : 0.21) + kick;
    b['shoulder' + i].rotation.set(-0.54 + flinch + 0.44 * up, 0, side * (0.41 + 0.72 * flinch + 1.37 * up - 0.58 * limp));
    b['elbow' + i].rotation.x = -1.09 + 0.83 * flinch - 0.42 * limp;
    b['hip' + i].rotation.set(-0.21 - side * 0.46 * jab - 0.58 * kick + side * 0.3 * up, 0, side * (0.11 + 0.28 * kick));
    b['knee' + i].rotation.x = 0.46 + 0.52 * kick + side * 0.22 * up;
    b['wing' + i].rotation.set(0.4 * kick, 0, side * (0.26 * jab + 0.54 * kick));
  }
  b.body.localToWorld(contact.set(0, 0.39, 0.694));
}

function frameCamera(s, t, dive, hit, kick, out, drive) {
  // Track the two subjects rather than the rapidly moving fist.
  const rise = dive ? smoothstep(t, 0, 0.85) - smoothstep(t, 0.85, FINISH.drive) : 0;
  const wind = smoothstep(t, 0, dive ? FINISH.drive : FINISH.punchHit);
  const push = smoothstep(hit, -0.42, 0) - kick;
  const orbit = dive ? 0.18 + 0.28 * rise - 0.23 * drive : 0.67 - 0.56 * wind + 0.53 * out;
  const size = Math.max(1, s.enemy.bot.group.scale.x * 0.79);
  const distance = (5.7 + 2.24 * (1 - wind) - 0.65 * push + 2.69 * out + 0.69 * rise) *
    size * Math.max(1, 1 / s.camera.aspect);
  s.focus.copy(s.enemy.mesh.position).addScaledVector(s.forward, 1.19 + 1.24 * (1 - wind) + 0.72 * out);
  s.focus.y += dive ? 0.53 + 1.89 * rise + 1.05 * wind - 0.38 * drive - 0.97 * drive ** 4 : 0.15 + 0.27 * wind - 0.42 * out;
  s.eye.copy(s.focus).addScaledVector(s.right, Math.cos(orbit) * distance)
    .addScaledVector(s.forward, Math.sin(orbit) * distance);
  s.eye.y += dive ? 0.21 - 0.56 * rise + 2.0 * wind - 0.54 * drive : 0.88 - 1.37 * wind + 1.06 * out;
  if (hit > 0) {
    const jolt = Math.exp(-hit * 10);
    s.eye.y += Math.sin(hit * 78) * jolt * 0.29;
    s.eye.addScaledVector(s.right, Math.sin(hit * 57) * jolt * 0.37);
  }
  s.camera.fov = 44 - 5 * push + 7 * kick + 5 * rise;
}

export function botFrame(s, t) {
  const dive = s.kind === 'skyHammer';
  const hit = t - (dive ? FINISH.diveHit : FINISH.punchHit);
  // Accelerate into the floor. Hold the contact pose for 80ms before recoil.
  const travel = MathUtils.clamp((t - FINISH.drive) / (FINISH.diveHit - FINISH.drive), 0, 1);
  const drive = dive ? travel * travel : 0;
  const kick = smoothstep(hit, 0.08, 0.32);
  const out = smoothstep(hit, 0.16, 0.84);
  react(s, t, dive, kick, out, drive);
  if (dive) hammer(s, t, hit, kick, out, drive);
  else breaker(s, t, hit, kick, out);
  frameCamera(s, t, dive, hit, kick, out, drive);
  drawFinishEffects(s, t, hit, dive, kick, drive);
}
