import * as T from 'three';
import { batch } from './fleet.js';
import { signal } from './mobility.js';
import { NS_AVENUES, EW_STREETS, DOWNTOWN_BLOCKS } from './layout.js';
const paint = (hex) => new T.Color(hex);
const coats = [0xcd553c, 0x366f8a, 0xaf8750, 0x3e415b, 0x537661, 0xe6cda9].map(paint);
const skin = [0xbc7954, 0xeab688, 0x754937].map(paint);
const navy = paint(0x192738),
  ivory = paint(0xf8ede0),
  blue = paint(0x266478),
  wake = paint(0x90ced8);
const lights = [new T.Color(3, 0.03, 0.01), new T.Color(3, 1, 0.01), new T.Color(0.04, 2.4, 0.57)],
  off = paint(0x342e36);
export function streetLife(scene, camera) {
  const solid = new T.MeshStandardMaterial({ roughness: 0.75 });
  const ball = batch(scene, new T.SphereGeometry(1, 8, 5), solid, 850);
  const limb = batch(scene, new T.CylinderGeometry(0.84, 1, 1, 6), solid, 1600);
  const bulb = batch(scene, new T.SphereGeometry(0.143, 8, 5), new T.MeshBasicMaterial(), 450);
  const pose = new T.Object3D();
  const view = new T.Frustum(),
    matrix = new T.Matrix4(),
    bounds = new T.Sphere();
  function visible(x, y, z, r) {
    bounds.center.set(x, y, z);
    bounds.radius = r;
    return view.intersectsSphere(bounds);
  }
  function put(b, x, y, z, w, h, d, color, rot = 0, tilt = 0, roll = 0) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.set(tilt, rot, roll, 'YXZ');
    pose.updateMatrix();
    b.put(pose.matrix, color);
  }
  const people = DOWNTOWN_BLOCKS.flatMap((b, k) =>
    [0, 1, 2, 3].map((i) => ({
      x: b.minX + 3 + ((i * 0.279 + k * 0.317) % 1) * (b.maxX - b.minX - 6),
      z: i % 2 ? b.minZ - 1.51 : b.maxZ + 1.46,
      left: b.minX + 1,
      right: b.maxX - 1,
      dir: i < 2 ? 1 : -1,
      phase: k + i * 2,
      panic: 0,
    })),
  );
  // Keep the central launch pad and the shop counters clear.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const left = side < 0 ? -26 : 16;
      people.push({
        x: left + 1 + ((i * 3.7) % 9),
        z: [-11, -1, 2, 11, 18, 24][i % 6] + (i < 6 ? 0 : 0.87),
        left,
        right: left + 10,
        dir: i < 6 ? 1 : -1,
        deck: 0.35,
        phase: i * 0.73,
        panic: 0,
      });
    }
  }
  for (let i = 0; i < 24; i++) {
    people.push({
      x: -155 + i * 13,
      z: 136.94 + (i % 3) * 0.64,
      left: -170,
      right: 170,
      dir: i % 2 ? 1 : -1,
      deck: 0.22,
      phase: i * 0.41,
      panic: 0,
    });
  }
  for (const station of [-131, 131])
    for (let i = 0; i < 6; i++) {
      people.push({
        x: station - 21 + 7 * i,
        z: -65.1,
        left: station - 24,
        right: station + 24,
        dir: i % 2 ? 1 : -1,
        phase: i,
        panic: 0,
        deck: 11.45,
      });
    }
  function frighten(pos, r) {
    for (const p of people)
      if ((p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 + ((p.deck ?? 0.22) + 1 - pos.y) ** 2 < r * r) {
        p.dir = p.x < pos.x ? -1 : 1;
        p.panic = 3.5;
      }
  }
  function update(t, dt) {
    view.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const b of [ball, limb, bulb]) b.mesh.count = 0;
    for (const a of NS_AVENUES)
      for (const st of EW_STREETS) {
        if (
          !visible(a.x, 5, st.z, 18) ||
          (camera.position.x - a.x) ** 2 + (camera.position.z - st.z) ** 2 > 175 ** 2
        )
          continue;
        for (const s of [-1, 1])
          for (let i = 0; i < 3; i++) {
            const y = 5.55 - i * 0.359;
            put(
              bulb,
              a.x + 3.4 * s,
              y,
              st.z + s * (st.roadW / 2 + 0.78),
              1,
              1,
              1,
              signal(t, true) === i ? lights[i] : off,
            );
            put(
              bulb,
              a.x + 8.78 * s,
              y,
              st.z + 3.4 * s,
              1,
              1,
              1,
              signal(t, false) === i ? lights[i] : off,
            );
          }
      }
    for (const [i, p] of people.entries()) {
      p.panic = Math.max(0, p.panic - dt);
      const speed = p.panic ? 4.4 : 1.07 + (i % 4) * 0.13;
      p.x += p.dir * speed * dt;
      p.phase += speed * dt * (p.panic ? 2.95 : 4.75);
      if (p.x > p.right || p.x < p.left) {
        p.dir *= -1;
        p.x = T.MathUtils.clamp(p.x, p.left, p.right);
      }
      const { x, z, dir } = p;
      if (
        !visible(x, (p.deck ?? 0.22) + 1, z, 1.4) ||
        (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 + camera.position.y ** 2 > 123 ** 2
      )
        continue;
      const y = (p.deck ?? 0.22) + 0.039 * Math.abs(Math.sin(p.phase)),
        coat = coats[i % 6];
      put(limb, x, y + 1.128, z, 0.222, 0.616, 0.244, coat, 0, 0, -dir * (p.panic ? 0.25 : 0.05));
      put(ball, x + 0.057 * dir, y + 1.579, z, 0.145, 0.185, 0.142, skin[i % 3]);
      put(ball, x + 0.03 * dir, y + 1.676, z, 0.157, 0.112, 0.154, navy);
      for (const side of [-1, 1]) {
        const swing = side * Math.sin(p.phase) * dir * (p.panic ? 0.82 : 0.41);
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
        const elbow = x - 0.32 * Math.sin(swing),
          ey = y + 1.366 - 0.32 * Math.cos(swing),
          arm = -swing + dir * (p.panic ? 1.08 : 0.27);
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
          -swing,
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
    }
    // Harbour launches with cabin glass, roof, bow and spreading wake.
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? -1 : 1,
        x = s * (((t * (4.1 + i) + 96 * i) % 362) - 181),
        z = 149 + i * 11,
        y = 0.28 + 0.09 * Math.sin(t * 2 + i);
      if (!visible(x, y, z, 11)) continue;
      put(ball, x, y, z, 5.2, 0.91, 1.66, i % 2 ? ivory : navy);
      put(ball, x - 0.5 * s, y + 0.87, z, 3.13, 0.76, 1.25, ivory);
      put(ball, x - 0.47 * s, y + 1.27, z, 2.15, 0.73, 1.054, blue);
      put(ball, x - 0.7 * s, y + 1.88, z, 2.13, 0.105, 1.17, ivory);
      for (const side of [-1, 1])
        put(ball, x - 5 * s, 0.127, z + side * 1.9, 5, 0.048, 0.27, wake, side * s * 0.226);
    }
    for (let i = 0; i < 23; i++) {
      const a = t * 0.26 + i * 0.091,
        x = 41 * Math.cos(a) + i * 1.7 - 24,
        z = 154 + 27 * Math.sin(a) + (i % 5),
        y = 28 + (i % 6) + 2 * Math.sin(t + i);
      if (!visible(x, y, z, 1.5)) continue;
      put(ball, x, y, z, 0.162, 0.135, 0.437, navy, -a);
      for (const s of [-1, 1]) {
        const flap = 0.61 * Math.sin(t * 6 + i);
        put(
          ball,
          x + s * 0.52 * Math.cos(a),
          y + 0.51 * Math.sin(flap),
          z + s * 0.52 * Math.sin(a),
          0.623,
          0.047,
          0.173,
          navy,
          -a,
          0,
          s * flap,
        );
      }
    }
    for (let i = 0; i < 2; i++) {
      const x = ((t * 32 + i * 530) % 1100) - 550,
        y = 213 + 43 * i,
        z = 175 - i * 420;
      if (!visible(x, y, z, 17)) continue;
      put(ball, x, y, z, 13, 1.24, 1.32, ivory);
      put(ball, x - 1, y, z, 2, 0.32, 14, steelColor);
      put(ball, x - 10, y + 1.99, z, 1.85, 3.15, 0.38, blue, 0, 0, 0.38);
      put(ball, x - 10, y + 0.4, z, 1.47, 0.287, 4.44, ivory);
      if (t % 1 < 0.21) put(bulb, x, y, z + 13.7, 3, 3, 3, lights[0]);
    }
    for (const b of [ball, limb, bulb]) b.finish();
  }
  return { update, frighten, people };
}
const steelColor = paint(0x9faebf);
