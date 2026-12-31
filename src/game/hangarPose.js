import { createWeaponShow, drumBeats } from './hangarWeapons.js';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { createDraw, placeFist, CUT_START, CUT_END } from './katanaDraw.js';
import { ONI_HIT, SEQUENCES, sequenceKey } from './assemblySequences.js';

const ease = MathUtils.smoothstep;
export function pulse(t, start, peak, hold, end) {
  return ease(t, start, peak) * (1 - ease(t, hold, end));
}

// Overlay a performance on the latest breathing pose. Restore the exact
// underlying pose before the animator runs again, even on a mid-move exit.
export function createHangarPose(player) {
  const p = player.parts;
  const hip = p.pelvisPivot, spine = p.spinePivot;
  const left = p.armL, right = p.armR;
  const nodes = [hip, spine, p.head, left.shoulder, right.shoulder, left.elbow, right.elbow,
    p.legL.leg, p.legR.leg, p.legL.knee, p.legR.knee, p.legL.ankle, p.legR.ankle];
  const rotations = nodes.map(() => new Quaternion());
  const rest = hip.position.clone();
  const fist = new Vector3();
  const show = createWeaponShow(player);
  let sword;
  let applied = false;
  let key;

  function restore() {
    if (!applied) return;
    for (let i = 0; i < nodes.length; i++) nodes[i].quaternion.copy(rotations[i]);
    hip.position.copy(rest);
    if (key === 'Shogun') sword.reset();
    player.weapons.hide();
    applied = false;
  }

  function start() {
    restore();
    show.reset();
    key = sequenceKey(player.armor);
    if (key === 'Shogun') sword ??= createDraw(player);
    player.startArmorAssembly(SEQUENCES[key].seconds);
  }

  function arm(limb, pitch, spread, curl) {
    limb.shoulder.rotation.x += pitch;
    limb.shoulder.rotation.z += (limb === left ? -1 : 1) * spread;
    limb.elbow.rotation.x -= curl;
  }

  // Solve each knee from the hip to a fixed ankle. Drive the action by moving
  // the pelvis over the lead boot, without dragging the trailing foot along.
  const down = new Vector3(0, -1, 0), offset = new Vector3(), center = new Vector3();
  const tilt = new Quaternion(), fold = new Quaternion(), pitch = new Vector3(1, 0, 0);
  const legs = [p.legL, p.legR];
  function plant(weight, width, stagger, height, shift, forward = 0) {
    hip.position.lerp(center.set(shift, height, forward), weight);
    hip.quaternion.slerp(tilt.identity(), weight);
    for (const limb of legs) {
      const side = limb === p.legL ? -1 : 1;
      const thigh = -limb.knee.position.y, shin = -limb.ankle.position.y;
      offset.set(side * width - shift, 0.066 - height - limb.leg.position.y, side * stagger - forward);
      const bend = Math.acos(MathUtils.clamp(
        (offset.lengthSq() - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1));
      const angle = -Math.atan2(shin * Math.sin(bend), thigh + shin * Math.cos(bend));
      tilt.setFromUnitVectors(down, offset.normalize());
      tilt.multiply(fold.setFromAxisAngle(pitch, angle));
      limb.leg.quaternion.slerp(tilt, weight);
      fold.setFromAxisAngle(pitch, bend);
      limb.knee.quaternion.slerp(fold, weight);
      limb.ankle.quaternion.slerp(tilt.multiply(fold).invert(), weight);
    }
  }

  function aim(limb, weight, x, y, z) {
    placeFist(player.rig, limb, fist.set(x, y, z), limb === left ? -1 : 1, weight);
  }

  function turn(yaw, lean, roll = 0) {
    spine.rotation.y += yaw;
    spine.rotation.x += lean;
    spine.rotation.z += roll;
    p.head.rotation.y -= yaw * 0.84;
    p.head.rotation.x -= lean * 0.72;
    p.head.rotation.z -= roll * 0.65;
  }

  function apply(t) {
    if (!key || t >= 1) return;
    applied = true;
    for (let i = 0; i < nodes.length; i++) rotations[i].copy(nodes[i].quaternion);
    rest.copy(hip.position);
    const ready = pulse(t, 0.13, 0.41, 0.84, 1);
    const strike = pulse(t, 0.55, 0.69, 0.8, 0.98);
    switch (key) {
      case 'vanguard': { // Chamber against the reactor, extend and absorb the pulse.
        const fire = pulse(t, 0.54, 0.68, 0.81, 0.96);
        const kick = pulse(t, 0.69, 0.73, 0.74, 0.81);
        plant(ready, 0.14, 0.19, 0.955 - 0.062 * fire, -0.04 + 0.11 * fire, 0.05 * fire);
        turn(0.31 * ready - 0.67 * fire, 0.15 * ready - 0.1 * kick);
        aim(right, ready, 0.12 + 0.59 * fire, 1.35 + 0.16 * fire + 0.04 * kick, 0.43 + 0.48 * fire - 0.12 * kick);
        aim(left, ready, -0.45 - 0.08 * fire, 1.03 - 0.14 * fire, 0.33 - 0.48 * fire);
        break;
      }
      case 'interceptor': { // Compress, launch, trail one boot behind the other.
        const load = pulse(t, 0.16, 0.44, 0.46, 0.63);
        const jet = pulse(t, 0.46, 0.66, 0.76, 0.99);
        plant(load, 0.09, -0.21, 0.81, -0.05, 0.04);
        hip.position.y += 0.29 * jet;
        hip.rotation.y -= 0.35 * jet;
        turn(-0.33 * load, 0.57 * load + 0.52 * jet, -0.12 * jet);
        arm(left, 0.54 * ready, 0.13 * ready, 0.32 * load);
        arm(right, -0.76 * load + 0.38 * jet, 0.16 * ready, 1.14 * load);
        p.legL.leg.rotation.x -= 0.74 * jet;
        p.legL.knee.rotation.x += 1.04 * jet;
        p.legR.leg.rotation.x += 0.27 * jet;
        p.legR.knee.rotation.x += 0.46 * jet;
        p.legR.ankle.rotation.x += 0.39 * jet;
        break;
      }
      case 'titan': { // Lock the gauntlets, then drive a single heavy drop.
        const drop = pulse(t, 0.54, 0.65, 0.68, 0.88);
        const lock = pulse(t, 0.3, 0.48, 0.53, 0.65);
        plant(ready, 0.26, -0.14, 0.92 - 0.18 * drop, 0.05 - 0.1 * drop);
        turn(-0.33 * ready + 0.55 * drop, 0.17 * ready + 0.29 * drop);
        aim(left, ready, -0.57 + 0.32 * lock, 0.94 + 0.52 * lock - 0.26 * drop, 0.32 + 0.15 * lock);
        aim(right, ready, 0.48 - 0.32 * lock, 1.15 + 0.09 * lock - 0.61 * drop, 0.43 + 0.14 * drop);
        break;
      }
      case 'nighthawk': { // Close the guard, slip sideways and cut low.
        const slip = pulse(t, 0.47, 0.64, 0.68, 0.91);
        plant(ready, 0.22, -0.21, 0.9 - 0.12 * slip, 0.09 - 0.24 * slip, 0.07 * slip);
        turn(-0.54 * ready + 1.04 * slip, 0.26 * ready + 0.18 * slip, 0.14 * slip);
        aim(left, ready, 0.02 - 0.81 * slip, 1.28 - 0.29 * slip, 0.48 + 0.13 * slip);
        aim(right, ready, 0.19 + 0.28 * slip, 1.43 - 0.56 * slip, 0.57 - 0.73 * slip);
        break;
      }
      case 'starburst': { // Hover with one knee raised, palms venting down.
        const lift = pulse(t, 0.25, 0.63, 0.74, 1);
        hip.position.y += 0.29 * lift;
        hip.rotation.y += 0.28 * lift;
        turn(-0.11 * lift, -0.11 * lift, 0.07 * lift);
        p.legR.leg.rotation.x -= 0.68 * lift;
        p.legR.knee.rotation.x += 0.9 * lift;
        p.legL.leg.rotation.x += 0.14 * lift;
        p.legL.ankle.rotation.x += 0.32 * lift;
        arm(left, -0.15 * lift, 0.26 * lift + 0.29 * strike, 0.16 * lift);
        arm(right, 0.28 * lift, 0.19 * lift + 0.23 * strike, 0.33 * lift);
        break;
      }
      case 'sentinel': { // Brace behind the projected shield.
        plant(ready, 0.17, -0.24, 0.935 - 0.094 * strike, 0.035 - 0.14 * strike, 0.065 * strike);
        turn(-0.22 * ready + 0.8 * strike, 0.18 * ready + 0.1 * strike);
        aim(left, ready, -0.06 - 0.35 * strike, 1.21 + 0.07 * strike, 0.47 + 0.51 * strike);
        aim(right, ready, 0.24 + 0.27 * strike, 1.34 - 0.39 * strike, 0.42 - 0.26 * strike);
        break;
      }
      case 'Shogun': {
        const bow = pulse(t, 0.12, 0.29, 0.32, 0.46);
        const stance = pulse(t, 0.24, 0.45, 0.91, 1);
        const draw = pulse(t, 0.44, CUT_START, 0.84, 0.975);
        const cut = pulse(t, CUT_START, CUT_END, 0.81, 0.89);
        plant(stance, 0.16, 0.18, 0.935 - 0.125 * cut, -0.08 + 0.21 * cut, 0.08 * cut);
        spine.rotation.x += 0.27 * bow + 0.21 * stance + 0.12 * cut;
        p.head.rotation.x += 0.19 * bow - 0.15 * stance;
        spine.rotation.y += -0.37 * stance + 0.51 * draw - 0.42 * cut;
        p.head.rotation.y -= spine.rotation.y * 0.79;
        spine.rotation.z -= 0.09 * cut;
        p.head.rotation.z += 0.06 * cut;
        sword.pose(t);
        break;
      }
      case 'Oni': {
        // Coil low, lead with the left fist, then accelerate both fists into
        // the deck. Keep them planted during the first part of the rebound.
        const coil = pulse(t, 0.11, 0.31, 0.34, 0.5);
        const stance = pulse(t, 0.13, 0.34, 0.88, 1);
        const lift = pulse(t, 0.32, 0.54, 0.596, ONI_HIT);
        const lag = pulse(t, 0.38, 0.58, 0.61, ONI_HIT);
        const slam = ease(t, 0.58, ONI_HIT) ** 2 * (1 - ease(t, 0.798, 0.964));
        const recoil = pulse(t, ONI_HIT, 0.728, 0.73, 0.79);
        const recover = pulse(t, 0.81, 0.905, 0.92, 1);
        plant(stance, 0.235, 0, 0.966 - 0.17 * coil - 0.413 * slam + 0.046 * recoil, 0);
        spine.rotation.x += 0.43 * coil + 1.39 * slam - 0.24 * lift - 0.055 * recover;
        spine.rotation.y += 0.29 * coil - 0.19 * lift;
        p.head.rotation.x += 0.16 * coil - 0.75 * slam - 0.12 * recover;
        arm(left, -0.48 * coil - 1.66 * lift - 1.22 * slam, 0.53 * lift + 0.28 * recover, coil + 0.53 * lift + 0.57 * recover);
        arm(right, -0.36 * coil - 1.92 * lag - 1.22 * slam, 0.48 * lag + 0.21 * recover, coil + 0.6 * lag + 0.57 * recover);
        const contact = pulse(t, 0.645, ONI_HIT, 0.8, 0.877);
        placeFist(player.rig, left, fist.set(-0.48, 0.102, 0.76), -1, contact);
        placeFist(player.rig, right, fist.set(0.48, 0.102, 0.76), 1, contact);
        break;
      }
      case 'Tsuru': { // Step into the first cut, reverse through the second.
        const first = pulse(t, 0.55, 0.66, 0.67, 0.77);
        const second = pulse(t, 0.67, 0.77, 0.79, 0.91);
        const stance = pulse(t, 0.13, 0.42, 0.89, 1);
        plant(stance, 0.19, 0.23, 0.92 - 0.09 * first - 0.06 * second,
          -0.04 + 0.15 * first - 0.05 * second, 0.07 * first);
        turn(0.23 * stance - 0.66 * first + 0.31 * second, 0.19 * stance + 0.11 * first, -0.08 * first);
        aim(left, stance, -0.35, 1.06, 0.4);
        aim(right, stance, 0.18, 1.32, 0.45);
        break;
      }
      case 'Raijin': { // Load one shoulder at a time, then ground the charge.
        const stance = pulse(t, 0.17, 0.43, 0.9, 1);
        const charge = pulse(t, drumBeats[0] - 0.09, drumBeats[0], 0.63, drumBeats[1]);
        const counter = pulse(t, 0.63, drumBeats[1], 0.76, drumBeats[2]);
        const ground = pulse(t, 0.78, drumBeats[2], 0.9, 1);
        plant(stance, 0.21, -0.16, 0.935 - 0.115 * ground, 0.075 * (counter - charge));
        turn(0.38 * charge - 0.43 * counter, 0.16 * stance + 0.21 * ground, 0.08 * (charge - counter));
        aim(left, stance, -0.4, 1.22, 0.42);
        aim(right, stance, 0.43, 1.06, 0.32);
        break;
      }
    }
    show.apply(key, t);
  }

  return { start, restore, apply, get key() { return key; } };
}
