import { MathUtils, Quaternion, Vector3 } from 'three';
import { equipKatana } from './suitPowers.js';
import { SEQUENCES, sequenceKey } from './assemblySequences.js';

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
  const grip = new Quaternion(), weaponSpace = new Quaternion(), direction = new Vector3();
  const bladeAxis = new Vector3(0, -1, 0);
  let applied = false;
  let key;

  function restore() {
    if (!applied) return;
    for (let i = 0; i < nodes.length; i++) nodes[i].quaternion.copy(rotations[i]);
    hip.position.copy(rest);
    if (key === 'Shogun') {
      right.katana.visible = false;
      right.katana.quaternion.copy(grip);
      right.katana.scale.setScalar(1);
    }
    applied = false;
  }

  function start() {
    restore();
    key = sequenceKey(player.armor);
    if (key === 'Shogun') {
      equipKatana(player);
      grip.copy(right.katana.quaternion);
    }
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
      case 'Shogun': { // Formal bow, then a diagonal draw and follow-through.
        const bow = pulse(t, 0.17, 0.39, 0.46, 0.62);
        const draw = pulse(t, 0.4, 0.59, 0.62, 0.74);
        const cut = pulse(t, 0.62, 0.74, 0.83, 0.99);
        brace(0.27 * rise, 0.15 * rise);
        spine.rotation.x += 0.51 * bow + 0.18 * strike;
        p.head.rotation.x += 0.34 * bow;
        spine.rotation.y += 0.62 * draw - 0.6 * cut;
        p.head.rotation.y -= 0.52 * draw - 0.42 * cut;
        arm(left, -0.35 * rise, 0.2 * cut, 0.93 * rise);
        arm(right, -0.78 * draw - 1.03 * cut, -0.87 * draw + 0.86 * cut, 0.84 * draw);
        const extension = pulse(t, 0.53, 0.62, 0.83, 0.94);
        right.katana.visible = extension > 0;
        right.katana.scale.set(0.82, 0.57 * extension, 0.82);
        // Aim through the arc in rig space instead of pointing down the camera.
        const sweep = ease(t, 0.61, 0.76);
        direction.set(-0.96 + 1.61 * sweep, -0.24 + 1.02 * sweep, 0.21 + 0.53 * Math.sin(Math.PI * sweep));
        direction.normalize().applyQuaternion(player.rig.getWorldQuaternion(weaponSpace));
        direction.applyQuaternion(right.hand.getWorldQuaternion(weaponSpace).invert());
        right.katana.quaternion.setFromUnitVectors(bladeAxis, direction);
        break;
      }
      case 'Oni': { // Raise both fists and hammer the deck.
        const lift = pulse(t, 0.22, 0.53, 0.59, 0.71);
        const slam = pulse(t, 0.58, 0.7, 0.76, 0.97);
        brace(0.87 * slam, 0.36 * rise);
        spine.rotation.x += 1.08 * slam - 0.23 * lift;
        p.head.rotation.x -= 0.69 * slam;
        arm(left, -2.5 * lift - 1.08 * slam, 0.52 * lift, 0.62 * lift);
        arm(right, -2.5 * lift - 1.08 * slam, 0.52 * lift, 0.62 * lift);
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
        const beat = Math.cos((t - 0.5) * Math.PI / 0.14) * rise;
        brace(0.29 * rise, 0.2 * rise);
        arm(left, -1.56 * rise + beat, 0.56 * rise, 0.52 * rise);
        arm(right, -1.56 * rise - beat, 0.56 * rise, 0.52 * rise);
        spine.rotation.y -= 0.39 * beat;
        p.head.rotation.y += 0.3 * beat;
        break;
      }
    }
  }

  return { start, restore, apply, get key() { return key; } };
}
