import { createWeaponShow, drumBeats } from './hangarWeapons.js';
import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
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

  // Compensate for the shortened leg while the knees flex.
  function brace(bend, width) {
    hip.position.y -= 0.94 * (1 - Math.cos(bend) * Math.cos(width));
    for (const limb of [p.legL, p.legR]) {
      limb.leg.rotation.x -= bend;
      limb.leg.rotation.z += limb === p.legL ? -width : width;
      limb.knee.rotation.x += 2 * bend;
      limb.ankle.rotation.x -= bend;
    }
  }

  // Keep the boots at a fixed lateral distance as the knees compress.
  // Rotate the whole folded leg outward, then level the ankle on the deck.
  const plant = new Quaternion(), angles = new Euler(0, 0, 0, 'ZXY');
  function plantOni(bend, weight) {
    const pitch = -Math.atan2(0.46 * Math.sin(2 * bend), 0.48 + 0.46 * Math.cos(2 * bend));
    const reach = 0.48 * Math.cos(pitch) + 0.46 * Math.cos(pitch + 2 * bend);
    const spread = Math.asin(0.235 / reach);
    hip.position.y += weight * (0.086 + reach * Math.cos(spread) - hip.position.y);
    hip.quaternion.slerp(plant.identity(), weight);
    for (const limb of [p.legL, p.legR]) {
      const tilt = limb === p.legL ? -spread : spread;
      limb.leg.quaternion.slerp(plant.setFromEuler(angles.set(pitch, 0, tilt, 'ZXY')), weight);
      limb.knee.rotation.x += weight * (2 * bend - limb.knee.rotation.x);
      limb.ankle.quaternion.slerp(plant.setFromEuler(angles.set(pitch + 2 * bend, 0, tilt, 'ZXY')).invert(), weight);
    }
  }

  function apply(t) {
    if (!key || t >= 1) return;
    applied = true;
    for (let i = 0; i < nodes.length; i++) rotations[i].copy(nodes[i].quaternion);
    rest.copy(hip.position);
    const rise = pulse(t, 0.18, 0.54, 0.78, 1);
    const strike = pulse(t, 0.57, 0.72, 0.8, 1);
    switch (key) {
      case 'vanguard': { // Fist to reactor, then present the right palm.
        const salute = pulse(t, 0.22, 0.48, 0.58, 0.73);
        arm(right, -0.45 * salute - 1.54 * strike, -0.94 * salute, 1.68 * salute);
        arm(left, 0.34 * rise, 0.28 * rise, 0.55 * rise);
        spine.rotation.y += 0.43 * strike;
        p.head.rotation.y -= 0.42 * strike;
        brace(0.14 * rise, 0.11 * rise);
        break;
      }
      case 'interceptor': { // Sprinter's launch, followed by a short hover.
        const load = pulse(t, 0.23, 0.43, 0.48, 0.65);
        brace(0.67 * load, 0.08 * rise);
        hip.position.y += 0.34 * strike;
        hip.rotation.y -= 0.55 * rise;
        spine.rotation.x += 0.85 * load + 0.35 * strike;
        p.head.rotation.x -= 0.64 * load + 0.26 * strike;
        arm(left, 0.83 * rise, 0.23 * rise, 0.42 * load);
        arm(right, -1.19 * load + 0.92 * strike, 0.16 * rise, 1.1 * load);
        p.legR.knee.rotation.x += 0.92 * strike;
        break;
      }
      case 'titan': { // Lock the shoulders, then absorb the double piston drop.
        const drop = pulse(t, 0.57, 0.65, 0.67, 0.84) + 0.48 * pulse(t, 0.75, 0.81, 0.82, 0.96);
        brace(0.28 * rise + 0.49 * drop, 0.29 * rise);
        spine.rotation.x += 0.46 * drop;
        p.head.rotation.x -= 0.28 * drop;
        arm(left, -0.42 * rise, 0.65 * rise - 0.37 * drop, 0.71 * (rise - drop));
        arm(right, -0.42 * rise, 0.65 * rise - 0.37 * drop, 0.71 * (rise - drop));
        break;
      }
      case 'nighthawk': { // Crossed guard opens out of a half turn.
        const guard = pulse(t, 0.2, 0.46, 0.59, 0.74);
        hip.rotation.y -= 1.36 * guard;
        spine.rotation.y += 0.76 * guard + 0.62 * strike;
        p.head.rotation.y += 0.42 * guard - 0.54 * strike;
        arm(left, -0.86 * guard - 1.08 * strike, -0.86 * guard + 0.7 * strike, 1.62 * guard);
        arm(right, -0.52 * guard + 0.48 * strike, -1.03 * guard + 0.62 * strike, 1.53 * guard);
        brace(0.4 * rise, 0.18 * rise);
        break;
      }
      case 'starburst':
        hip.position.y += 0.28 * rise;
        spine.rotation.x -= 0.15 * rise;
        p.head.rotation.x += 0.06 * strike;
        arm(left, -0.31 * rise, 1.25 * rise + 0.72 * strike, 0.3 * rise);
        arm(right, -0.31 * rise, 1.25 * rise + 0.72 * strike, 0.3 * rise);
        break;
      case 'sentinel':
        brace(0.41 * rise, 0.23 * rise);
        spine.rotation.y -= 0.54 * rise;
        p.head.rotation.y += 0.5 * rise;
        arm(left, -1.23 * rise - 0.23 * strike, -0.33 * rise, 1.07 * (rise - strike));
        arm(right, -0.28 * rise, 0.13 * rise, 1.47 * rise);
        break;
      case 'Shogun': {
        const bow = pulse(t, 0.12, 0.29, 0.32, 0.46);
        const stance = pulse(t, 0.29, 0.46, 0.965, 1);
        const draw = pulse(t, 0.44, CUT_START, 0.84, 0.975);
        const cut = pulse(t, CUT_START, CUT_END, 0.81, 0.89);
        brace(0.4 * stance, 0.19 * stance);
        spine.rotation.x += 0.47 * bow + 0.33 * stance + 0.06 * cut;
        p.head.rotation.x += 0.24 * bow - 0.2 * stance;
        spine.rotation.y += -0.37 * stance + 0.43 * draw - 0.12 * cut;
        p.head.rotation.y -= spine.rotation.y * 0.79;
        p.head.rotation.z -= 0.12 * cut;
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
        const roar = pulse(t, 0.81, 0.907, 0.924, 1);
        plantOni(0.16 + 0.42 * coil + 0.82 * slam - 0.052 * recoil, stance);
        spine.rotation.x += 0.43 * coil + 1.39 * slam - 0.24 * lift - 0.19 * roar;
        spine.rotation.y += 0.29 * coil - 0.19 * lift;
        p.head.rotation.x += 0.16 * coil - 0.75 * slam - 0.21 * roar;
        arm(left, -0.48 * coil - 2.51 * lift - 1.22 * slam, 0.53 * lift + 0.93 * roar, coil + 0.53 * lift + 0.71 * roar);
        arm(right, -0.36 * coil - 2.56 * lag - 1.22 * slam, 0.48 * lag + 0.88 * roar, coil + 0.6 * lag + 0.71 * roar);
        const contact = pulse(t, 0.645, ONI_HIT, 0.8, 0.877);
        placeFist(player.rig, left, fist.set(-0.48, 0.102, 0.76), -1, contact);
        placeFist(player.rig, right, fist.set(0.48, 0.102, 0.76), 1, contact);
        break;
      }
      case 'Tsuru': { // Weight over one foot, wings unfurl in sequence.
        const fan = pulse(t, 0.32, 0.68, 0.78, 0.99);
        hip.position.x += 0.18 * fan;
        hip.rotation.y -= 0.56 * fan;
        spine.rotation.y += 0.34 * fan;
        spine.rotation.z -= 0.17 * fan;
        p.legL.leg.rotation.x -= 1.25 * fan;
        p.legL.knee.rotation.x += 2.01 * fan;
        p.legL.ankle.rotation.x += 0.38 * fan;
        arm(left, -0.31 * fan, 1.82 * fan, 0.4 * fan);
        arm(right, -0.6 * rise, 1.03 * rise, 0.21 * rise);
        break;
      }
      case 'Raijin': {
        const beat = Math.cos((t - drumBeats[0]) * Math.PI / (drumBeats[1] - drumBeats[0])) * rise;
        brace(0.29 * rise, 0.2 * rise);
        arm(left, -1.56 * rise + beat, 0.56 * rise, 0.52 * rise);
        arm(right, -1.56 * rise - beat, 0.56 * rise, 0.52 * rise);
        spine.rotation.y -= 0.39 * beat;
        p.head.rotation.y += 0.3 * beat;
        break;
      }
    }
    show.apply(key, t);
  }

  return { start, restore, apply, get key() { return key; } };
}
