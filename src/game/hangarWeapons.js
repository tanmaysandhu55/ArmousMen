import { MathUtils, Vector3 } from 'three';
import { CUT_START, CUT_END } from './katanaDraw.js';
import { STREAK, FLARE } from './combatBatch.js';

const ease = MathUtils.smoothstep;
export const drumBeats = [0.60, 0.73, 0.86];
export const craneCuts = [0.625, 0.727, 0.83];
const cues = {
  Shogun: [(CUT_START + CUT_END) / 2, 0.965],
  Oni: [0.434],
  Tsuru: craneCuts,
  Raijin: drumBeats,
};
const grip = new Vector3(), axis = new Vector3();
const a = new Vector3(), b = new Vector3();

// Keep the hangar clock independent of game time, melee state and cooldowns.
export function createWeaponShow(player) {
  const { weapons } = player;
  let previous = 0;
  function reset() {
    weapons.hide();
    previous = 0;
  }

  function apply(key, t) {
    const beats = cues[key];
    if (!beats) return;
    for (let i = 0; i < beats.length; i++) {
      if (previous < beats[i] && t >= beats[i]) {
        if (key === 'Shogun') player.sound.playSword?.(i === 1);
        else player.sound.playWeapon?.(key);
      }
    }
    previous = t;
    if (key === 'Shogun') return;

    const club = key === 'Oni';
    const start = club ? 0.22 : key === 'Tsuru' ? 0.448 : 0.435;
    const end = club ? 0.64 : 0.953;
    if (t <= start || t >= end) return;
    const weight = ease(t, start, start + 0.063) * (1 - ease(t, end - 0.073, end));
    const scale = ease(t, start, start + 0.054) * (1 - ease(t, end - 0.047, end));
    const { group, tip } = weapons.show(player, key);
    for (let i = 0; i < group.children.length; i++) {
      const side = i ? -1 : 1;
      if (club) {
        // Wind up beside the shoulder, sweep horizontally and carry the club
        // upright. The off hand stays on the near side of the grip.
        const sweep = ease(t, beats[0] - 0.088, beats[0] + 0.061);
        const lift = ease(t, 0.48, 0.605);
        grip.set(-0.13 + 0.48 * sweep - 0.19 * lift, 1.35 - 0.19 * sweep + 0.69 * lift,
          0.49 + 0.19 * Math.sin(Math.PI * sweep) - 0.09 * lift);
        axis.set(-0.56 + 1.53 * sweep - 0.65 * lift, 0.81 - 0.77 * sweep + lift,
          0.25 + 0.91 * Math.sin(Math.PI * sweep)).normalize();
      } else if (key === 'Tsuru') {
        // Stagger a descending cut and a rising cut, then settle in low guard.
        const cut = ease(t, beats[i] - 0.055, beats[i] + 0.047);
        const guard = ease(t, beats[2] - 0.042, beats[2] + 0.055);
        const reach = Math.sin(Math.PI * cut);
        grip.set(side * (0.15 + 0.53 * cut - 0.31 * guard),
          1.28 + side * (0.18 - 0.37 * cut + 0.14 * guard) - 0.19 * guard,
          0.52 - 0.24 * cut + 0.16 * reach + 0.12 * guard + side * 0.07);
        axis.set(side * (-0.55 + 1.39 * cut - 0.27 * guard),
          side * (0.8 - 1.15 * cut + 0.35 * guard) - 0.66 * guard,
          0.32 + 0.71 * reach + 0.15 * guard);
      } else {
        // Charge the two conductors in succession. Hold the first in place
        // while the second catches up, then drive both down and out.
        const charge = ease(t, beats[1 - i] - 0.095, beats[1 - i]);
        const release = ease(t, beats[2] - 0.086, beats[2]);
        grip.set(side * (0.58 - 0.31 * charge + 0.38 * release),
          1.04 + 0.27 * charge - 0.39 * release, 0.22 + 0.39 * charge - 0.23 * release);
        axis.set(side * (0.77 - 0.72 * charge + 0.77 * release),
          0.68 - 0.71 * charge - 0.61 * release, 0.16 + 0.87 * charge - 0.78 * release);
      }
      weapons.bind(player, i, grip, axis, weight, scale, tip);
    }
  }

  return { apply, reset };
}

// Add glints at the actual endpoints. These are written to the menu batch
// only, so interruption cannot leave a projectile or trail in the city.
export function drawWeapons(player, key, t, tint) {
  const { weapons, vfx } = player;
  if (!weapons.group?.visible) return;
  const { batch, low } = vfx.effects;
  const group = weapons.group;
  for (let i = 0; i < group.children.length; i++) {
    const piece = group.children[i];
    const end = weapons.tips[i];
    const glow = piece.scale.x;
    piece.getWorldPosition(a);
    a.lerp(end, key === 'Oni' ? 0.44 : 0.23);
    batch.add(STREAK, a, end, key === 'Oni' ? 0.082 : 0.035, tint, 1 - 0.6 * glow, 0);
    if (!low) batch.add(FLARE, end, end, 0.31, tint, 1 - 0.74 * glow, 0);
  }
  if (key !== 'Raijin' || t < drumBeats[0] || t > 0.91) return;
  // Bridge the two conductors with a short, stepped arc.
  const [right, left] = weapons.tips;
  const count = vfx.effects.budget(12);
  a.copy(right);
  for (let i = 1; i <= count; i++) {
    b.lerpVectors(right, left, i / count);
    if (i !== count) b.y += 0.05 * Math.sin(4.5 * i + Math.floor(t * 47));
    batch.add(STREAK, a, b, 0.019, tint, 1 - 0.85 * (1 - ease(t, 0.855, 0.91)), 0);
    a.copy(b);
  }
}
