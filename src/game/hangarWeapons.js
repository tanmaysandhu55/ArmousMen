import { MathUtils, Vector3 } from 'three';
import { CUT_START, CUT_END } from './katanaDraw.js';
import { STREAK, FLARE } from './combatBatch.js';

const ease = MathUtils.smoothstep;
export const drumBeats = [0.60, 0.73, 0.86];
const cues = {
  Shogun: [(CUT_START + CUT_END) / 2, 0.965],
  Oni: [0.434],
  Tsuru: [0.625, 0.727, 0.83],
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
    const start = club ? 0.22 : key === 'Tsuru' ? 0.54 : 0.50;
    const end = club ? 0.64 : 0.982;
    if (t <= start || t >= end) return;
    const weight = ease(t, start, start + 0.063) * (1 - ease(t, end - 0.073, end));
    const scale = ease(t, start, start + 0.088) * (1 - ease(t, end - 0.068, end));
    const { group, tip } = weapons.show(player, key);
    for (let i = 0; i < group.children.length; i++) {
      const side = i ? -1 : 1;
      if (club) {
        // Sweep across the chest and carry the momentum up into the double slam.
        const sweep = ease(t, beats[0] - 0.078, beats[0] + 0.078);
        const lift = ease(t, 0.46, 0.594);
        grip.set(0.11 + 0.27 * (2 * sweep - 1), 1.29 + 0.23 * sweep + 0.42 * lift, 0.54 - 0.23 * lift);
        axis.set(-0.78 + 1.82 * sweep - 0.52 * lift, -0.09 + 0.38 * sweep + lift,
          0.16 + 0.73 * Math.sin(Math.PI * sweep)).normalize();
      } else if (key === 'Tsuru') {
        // Open from crossed wrists one blade at a time, then fold both into guard.
        const open = ease(t, beats[i] - 0.052, beats[i] + 0.052);
        const fold = ease(t, beats[2] - 0.04, beats[2] + 0.062);
        const span = open * (1 - fold);
        grip.set(side * (0.09 + 0.59 * span), 1.43 + side * (0.11 - 0.21 * span),
          0.52 - 0.26 * span + side * 0.09);
        axis.set(side * (-0.76 + 1.59 * span), 0.89 - 0.61 * span,
          0.23 + 0.85 * Math.sin(Math.PI * span));
      } else {
        // Left, right, then both. Bounce back between each drum strike.
        const beat = beats[1 - i];
        const hit = ease(t, beat - 0.06, beat) - ease(t, beat, beat + 0.081)
          + ease(t, beats[2] - 0.055, beats[2]) - ease(t, beats[2], beats[2] + 0.08);
        grip.set(side * (0.48 - 0.18 * hit), 1.68 - 0.29 * hit, 0.27 + 0.31 * hit);
        axis.set(side * (0.39 - 0.56 * hit), 1 - 1.43 * hit, 0.15 + 0.81 * hit);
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
  if (key !== 'Raijin') return;
  // Bridge the two conductors with a short, stepped arc.
  const [right, left] = weapons.tips;
  const count = vfx.effects.budget(12);
  a.copy(right);
  for (let i = 1; i <= count; i++) {
    b.lerpVectors(right, left, i / count);
    if (i !== count) b.y += 0.079 * Math.sin(8 * i + Math.floor(t * 47));
    batch.add(STREAK, a, b, 0.021, tint, 1 - 0.82 * group.children[0].scale.x, 0);
    a.copy(b);
  }
}
