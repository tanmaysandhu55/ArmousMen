import { MathUtils } from 'three';
import { powerKey } from './combatConfig.js';

export const ONI_HIT = 0.695;

// A stage starts at the indicated fraction of the sequence. The visor
// always follows the helmet, even when the rest of the suit arrives top-down.
export const SEQUENCES = {
  //                                    boots  legs   torso  arms  gloves  helm
  vanguard:   { seconds: 2.20, stages: [0.00, 0.08, 0.14, 0.26, 0.34, 0.39], lock: 0.68 },
  interceptor: { seconds: 1.85, stages: [0.00, 0.06, 0.24, 0.14, 0.20, 0.31], lock: 0.59 },
  titan:      { seconds: 2.45, stages: [0.00, 0.12, 0.21, 0.32, 0.37, 0.29], lock: 0.62 },
  nighthawk:  { seconds: 2.12, stages: [0.34, 0.25, 0.18, 0.10, 0.04, 0.02], lock: 0.46 },
  starburst:  { seconds: 2.36, stages: [0.29, 0.19, 0.08, 0.14, 0.25, 0.33], lock: 0.64 },
  sentinel:   { seconds: 2.25, stages: [0.06, 0.14, 0.22, 0.03, 0.00, 0.35], lock: 0.63 },
  Shogun:     { seconds: 3.18, stages: [0.00, 0.065, 0.12, 0.16, 0.135, 0.21], lock: 0.475 },
  Oni:        { seconds: 2.85, stages: [0.21, 0.18, 0.13, 0.07, 0.01, 0.29], lock: 0.55 },
  Tsuru:      { seconds: 2.52, stages: [0.00, 0.08, 0.15, 0.25, 0.32, 0.22], lock: 0.54 },
  Raijin:     { seconds: 2.58, stages: [0.17, 0.11, 0.09, 0.03, 0.22, 0.26], lock: 0.55 },
};

export function sequenceKey(armor) {
  return powerKey(armor) ?? 'vanguard';
}

const groups = {
  ankle: 0, foot: 0, thigh: 1, knee: 1, hip: 1, pelvis: 1,
  spine: 2, chest: 2, flap: 2, nozzle: 2, shoulder: 3, pod: 3, lid: 3,
  elbow: 4, hand: 4, helmet: 5,
};

export function cuePlate(track, key) {
  const { stages, lock } = SEQUENCES[key];
  const { part, side, trim } = track;
  const group = groups[part];
  const delay = key === 'Raijin' ? 0.085 : key === 'sentinel' ? 0.065 : 0.023;
  const stagger = side > 0 ? delay : 0;
  track.duration = key === 'titan' || key === 'Oni' ? 0.165 : 0.225;
  track.start = group === undefined ? lock - track.duration
    : stages[group] + stagger + (trim ? 0.02 : 0);
}

// Keep each path in joint space. Lateral curves and lift are zero at both
// endpoints so coupled parts such as the visor and eyes dock together.
export function movePlate(t, key, progress) {
  const u = MathUtils.clamp((progress - t.start) / t.duration, 0, 1);
  const snap = key === 'titan' || key === 'Oni' ? 0.065 : 0.022;
  const distance = 1 - MathUtils.smoothstep(u, 0, 0.85)
    - snap * Math.sin(Math.PI * MathUtils.smoothstep(u, 0.85, 1));
  const pos = t.node.position.copy(t.rest).addScaledVector(t.offset, distance);
  if (u === 0 || u === 1) return;
  const arch = Math.sin(Math.PI * u), side = t.part === 'eye' ? 0 : t.side;
  const high = t.part === 'helmet' || t.part === 'visor' || t.part === 'eye';
  switch (key) {
    case 'vanguard': // double helix
      pos.x += 0.18 * side * Math.sin(2 * Math.PI * u);
      pos.z += 0.16 * arch;
      break;
    case 'interceptor': pos.z -= 0.64 * arch; pos.y += 0.14 * arch; break;
    case 'titan': pos.y += (high ? 0.08 : 0.42) * arch; break;
    case 'nighthawk': pos.x -= 0.34 * arch; pos.z -= 0.15 * arch; break;
    case 'starburst': pos.y += 0.18 * arch; pos.x += side * 0.23 * arch; break;
    case 'sentinel': pos.z += 0.27 * arch; break;
    case 'Shogun': pos.x += 0.28 * arch; pos.y += 0.09 * arch; break;
    case 'Oni': pos.x += side * 0.21 * arch; pos.y += (high ? 0.06 : 0.28) * arch; break;
    case 'Tsuru': pos.y += 0.22 * arch; pos.z += 0.25 * Math.sin(2 * Math.PI * u); break;
    case 'Raijin': pos.x += 0.12 * Math.sin(4 * Math.PI * u) * arch; break;
  }
}
