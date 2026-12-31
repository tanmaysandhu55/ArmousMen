// Frozen comparison model for the Step 2 review page only.
import * as T from 'three';
import { batch } from '../../src/arcCity/fleet.js';
const paint = (hex) => new T.Color(hex);
const coats = [0xcd553c, 0x366f8a, 0xaf8750, 0x3e415b, 0x537661, 0xe6cda9].map(paint);
const skin = [0xbc7954, 0xeab688, 0x754937].map(paint);
const navy = paint(0x192738);
export function previousWalker(scene, index = 0) {
  const solid = new T.MeshStandardMaterial({ roughness: 0.75 });
  const ball = batch(scene, new T.SphereGeometry(1, 8, 5), solid, 8);
  const limb = batch(scene, new T.CylinderGeometry(0.84, 1, 1, 6), solid, 8);
  const pose = new T.Object3D(), people = [{walk:1, wave:0}];
  function put(b, x, y, z, w, h, d, color, rot = 0, tilt = 0, roll = 0) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(tilt, rot, roll, 'YXZ');
    pose.updateMatrix();
    b.put(pose.matrix, color);
  }
  function update(t) {
    const p=people[0], {x,z,dir}=p, i=p.index??index;
    ball.mesh.count=limb.mesh.count=0;
    const y = (p.deck ?? 0.22) + 0.039 * p.walk * Math.abs(Math.sin(p.phase)),
      coat = coats[i % 6];
    put(limb, x, y + 1.128, z, 0.222, 0.616, 0.244, coat, 0, 0, -dir * (p.panic ? 0.25 : 0.05));
    put(ball, x + 0.057 * dir, y + 1.579, z, 0.145, 0.185, 0.142, skin[i % 3]);
    put(ball, x + 0.03 * dir, y + 1.676, z, 0.157, 0.112, 0.154, navy);
    for (const side of [-1, 1]) {
      const swing = side * p.walk * Math.sin(p.phase) * dir * (p.panic ? 0.82 : 0.41);
      const kneeX = x + Math.sin(swing) * 0.41,
        kneeY = y + 0.84 - Math.cos(swing) * 0.41;
      const bend =
        swing - dir * (0.13 + Math.max(0, side * Math.cos(p.phase)) * (p.panic ? 0.94 : 0.37));
      const foot = kneeX + Math.sin(bend) * 0.39;
      put(
        limb,
        (x + kneeX) / 2,
        (y + 0.84 + kneeY) / 2,
        z + side * 0.092,
        0.09,
        0.446,
        0.09,
        navy,
        0,
        0,
        swing,
      );
      put(
        limb,
        (foot + kneeX) / 2,
        kneeY - Math.cos(bend) * 0.193,
        z + side * 0.092,
        0.073,
        0.4,
        0.068,
        navy,
        0,
        0,
        bend,
      );
      put(
        ball,
        foot + dir * 0.043,
        kneeY - Math.cos(bend) * 0.389,
        z + side * 0.092,
        0.135,
        0.062,
        0.077,
        navy,
      );
      const wave = side === 1 ? p.wave : 0;
      const upper = -swing + dir * wave * 2.23;
      const elbow = x + 0.32 * Math.sin(upper),
        ey = y + 1.366 - 0.32 * Math.cos(upper),
        arm = upper + dir * (p.panic ? 1.08 : 0.27 + wave * (0.58 + 0.4 * Math.sin(t * 8)));
      put(
        limb,
        (x + elbow) / 2,
        (ey + y + 1.366) / 2,
        z + side * 0.222,
        0.077,
        0.35,
        0.078,
        coat,
        0,
        0,
        upper,
      );
      put(
        limb,
        elbow + 0.14 * Math.sin(arm),
        ey - 0.14 * Math.cos(arm),
        z + side * 0.222,
        0.064,
        0.291,
        0.064,
        skin[i % 3],
        0,
        0,
        arm,
      );
    }
    ball.finish();
    limb.finish();
  }
  return {people, update};
}
