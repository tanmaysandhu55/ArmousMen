import { appearance, makeCrowd } from './crowd.js';
import { skyTraffic } from './skyTraffic.js';
import * as T from 'three';
import { harbour } from './boats.js';
import { batch } from './fleet.js';
import { signal } from './mobility.js';
import { SIGNAL_AVENUES, SIGNAL_STREETS, DOWNTOWN_BLOCKS } from './layout.js';
const paint = (hex) => new T.Color(hex);
const navy = paint(0x192738),
  ivory = paint(0xf8ede0),
  blue = paint(0x266478);
const lights = [new T.Color(3, 0.03, 0.01), new T.Color(3, 1, 0.01), new T.Color(0.04, 2.4, 0.57)],
  off = paint(0x342e36);
export function streetLife(scene, camera, assets, quality = () => 'high') {
  const solid = new T.MeshStandardMaterial({ roughness: 0.75 });
  const ball = batch(scene, new T.SphereGeometry(1, 8, 5), solid, 85);
  const bulb = batch(scene, new T.SphereGeometry(0.143, 8, 5), new T.MeshBasicMaterial(), 450);
  const fly = skyTraffic(scene, camera, bulb);
  const flocks = new Float32Array(3);
  const updateBoats = harbour(scene, camera, bulb, assets, quality);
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
      // Leave space for pilasters, mullions and a walking arm swing.
      z: i % 2 ? b.minZ - 2.14 : b.maxZ + 2.14,
      left: b.minX + 1,
      right: b.maxX - 1,
      dir: i < 2 ? 1 : -1,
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
      panic: 0,
    });
  }
  for (const station of [-131, 131])
    for (let i = 0; i < 6; i++) {
      people.push({
        station,
        x: station - 21 + 7 * i,
        z: -65.1,
        left: station - 24,
        right: station + 24,
        dir: i % 2 ? 1 : -1,
        panic: 0,
        deck: 11.45,
      });
    }
  people.forEach((p, id) => {
    p.look = appearance(id);
    p.idle = (id * .731) % 1;
    p.stride = (id * .417) % 1;
  });
  const crowd = assets && makeCrowd(scene, people, assets);
  function frighten(pos, r) {
    for (const p of people)
      if ((p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 + ((p.deck ?? 0.22) + 1 - pos.y) ** 2 < r * r) {
        p.dir = p.x < pos.x ? -1 : 1;
        p.panic = 3.5;
      }
  }
  function update(t, dt, pilot, metro, speed = 0, platform) {
    view.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const b of [ball, bulb]) b.mesh.count = 0;
    for (const x of SIGNAL_AVENUES)
      for (const st of SIGNAL_STREETS) {
        if (
          !visible(x, 5, st.z, 18) ||
          (camera.position.x - x) ** 2 + (camera.position.z - st.z) ** 2 > 175 ** 2
        )
          continue;
        for (const s of [-1, 1])
          for (let i = 0; i < 3; i++) {
            const y = 5.55 - i * 0.359;
            put(
              bulb,
              x + 3.4 * s,
              y,
              st.z + s * (st.roadW / 2 + 0.78),
              1,
              1,
              1,
              signal(t, true) === i ? lights[i] : off,
            );
            put(
              bulb,
              x + 8.78 * s,
              y,
              st.z + 3.4 * s,
              1,
              1,
              1,
              signal(t, false) === i ? lights[i] : off,
            );
          }
      }
    crowd?.begin();
    const level = quality();
    const range = level === 'low' ? 12 : level === 'medium' ? 18 : 26;
    for (const [i, p] of people.entries()) {
      if(platform!==undefined && !p.station) continue;
      p.panic = Math.max(0, p.panic - dt);
      const nearby = pilot && Math.abs(pilot.y - (p.deck ?? 0.22) - 2) < 9 &&
        (p.x - pilot.x) ** 2 + (p.z - pilot.z) ** 2 < 11 ** 2;
      if (nearby && speed > 34 && !p.panic) {
        p.panic = 1.4;
        p.dir = p.x < pilot.x ? -1 : 1;
      }
      // Platform crowds wait by the train. A close hover draws attention,
      // while a blast or fast pass always takes priority over watching.
      const watching = !p.panic && nearby && speed < 12 && i % 3 !== 0;
      const waiting = !p.panic && p.station && metro && Math.abs(metro.x - p.station) < 4;
      if (watching) p.dir = pilot.x < p.x ? -1 : 1;
      const pace = p.panic ? 4.4 : watching || waiting ? 0 : 1.07 + (i % 4) * 0.13;
      const previousX = p.x;
      p.x += p.dir * pace * dt;
      p.walking = pace > 0;
      p.idle = (p.idle + dt / 3) % 1;
      p.wave = T.MathUtils.damp(p.wave ?? 0, watching ? 1 : 0, 7, dt);
      if (p.x > p.right || p.x < p.left) {
        p.dir *= -1;
        p.x = T.MathUtils.clamp(p.x, p.left, p.right);
      }
      // Match the stance distance of the Walk and Run clips, even at lane ends.
      const cycle = p.look.height * (p.panic ? 4.4 * .64 : 1.32);
      p.stride = (p.stride + Math.abs(p.x - previousX) / cycle) % 1;
      const { x, z } = p;
      const height = (platform ?? p.deck ?? 0.22) + 1;
      const d2 = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 +
        (height - camera.position.y) ** 2;
      p.inRange = d2 < (p.inRange ? 158 : 145) ** 2;
      if (!p.inRange || !visible(x, height, z, 1.4)) continue;
      crowd?.draw(platform===undefined?p:{...p,deck:platform}, d2, range);
    }
    crowd?.finish();
    updateBoats(t, visible);
    fly(t, visible);
    for (let j = 0; j < flocks.length; j++) {
      const a = t * 0.26 + j * 2.09;
      const near = pilot && (pilot.x - 41 * Math.cos(a) - j * 18 + 24) ** 2 +
        (pilot.z - 163 - 20 * Math.sin(a)) ** 2 + (pilot.y - 22) ** 2 < 29 ** 2;
      flocks[j] = T.MathUtils.damp(flocks[j], near ? 1 : 0, near ? 4 : 0.56, dt);
    }
    for (let i = 0; i < 23; i++) {
      const j = i % 3, scatter = flocks[j];
      const a = t * 0.26 + j * 2.09 + (i % 7) * 0.037 + scatter * Math.sin(i) * 0.53,
        x = 41 * Math.cos(a) + j * 18 + (i % 5) - 24,
        z = 163 + 20 * Math.sin(a) + (i % 5),
        y = 22 + scatter * (9 + i % 6) + (i % 6) + 2 * Math.sin(t + i);
      if (!visible(x, y, z, 1.5)) continue;
      put(ball, x, y, z, 0.162, 0.135, 0.437, navy, -a);
      for (const s of [-1, 1]) {
        const flap = (0.51 + scatter * 0.34) * Math.sin(t * 6 + i);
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
    for (const b of [ball, bulb]) b.finish();
  }
  return { update, frighten, people };
}
const steelColor = paint(0x9faebf);
