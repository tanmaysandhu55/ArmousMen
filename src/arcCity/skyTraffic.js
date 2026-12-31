import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { batch } from './fleet.js';

// Downtown air shuttles keep to the two wide avenues and the open channel.
// Climb and turn over the water or above the roofline, clear of the viaduct.
const lanes = [
  { x: -110, speed: 17, phase: 0.13 },
  { x: 110, speed: 19, phase: 0.73 },
  { x: 0, speed: 23, phase: 0.37, harbour: true },
];
export function shuttlePose(i, t, out) {
  const lane = lanes[i];
  const half = lane.harbour ? 330 : 174;
  const u = (t * lane.speed / (4 * half) + lane.phase) % 1;
  const a = Math.PI * 2 * u;
  const run = Math.asin(0.985 * Math.sin(a)) * half / Math.asin(0.985);
  const turn = Math.cos(a);
  const rise = T.MathUtils.smoothstep(Math.abs(run), 94, 149);
  out.position.set(lane.harbour ? run : lane.x + 2.6 * turn,
    (lane.harbour ? 31 : 64 + 17 * i + 117 * rise) + 2.5 * Math.sin(3 * a),
    lane.harbour ? 188 + 18 * turn : run - 12);
  const yaw = Math.atan2(turn, -(lane.harbour ? 0.23 : 0.13) * Math.sin(a));
  out.rotation.set(-0.078 * Math.abs(turn), lane.harbour ? yaw : Math.PI / 2 - yaw,
    (lane.harbour ? -1 : 1) * 0.23 * Math.sin(a) ** 7, 'YXZ');
  out.updateMatrix();
  return out;
}

// One welded colour mesh per shuttle, shared across routes.
function fuselage() {
  const parts = [];
  const pearl = 0xe2e8df, ink = 0x192f48, trim = 0xf88739, glass = 0x30759c;
  function part(g, color, x, y, z, w, h, d, tilt = 0) {
    const mesh = g.index ? g.toNonIndexed() : g;
    mesh.scale(w, h, d).rotateX(tilt).translate(x, y, z);
    const c = new T.Color(color);
    const rgb = new Float32Array(mesh.attributes.position.count * 3);
    for (let j = 0; j < rgb.length; j += 3) c.toArray(rgb, j);
    mesh.setAttribute('color', new T.BufferAttribute(rgb, 3));
    parts.push(mesh);
  }
  const shell = new T.SphereGeometry(1, 12, 8);
  const box = new T.BoxGeometry();
  const pod = new T.CylinderGeometry(0.77, 1, 1, 12);
  part(shell, pearl, 0, 0, 0, 1.13, 1.02, 3.9);
  part(shell, glass, 0, 0.19, 1.68, 1.02, 0.79, 2.22);
  part(shell, ink, 0, -0.28, 0, 1.1, 0.81, 3.67);
  part(box, ink, 0, 0.5, -0.43, 5.3, 0.19, 0.89);
  part(box, trim, 0, 0.55, -3.22, 0.14, 1.48, 0.92, -0.46);
  part(box, pearl, 0, 0.58, -3.38, 2.6, 0.1, 0.63);
  for (const s of [-1, 1]) {
    part(pod, trim, s * 2.46, 0.48, -0.43, 0.6, 0.74, 0.6);
    part(pod, ink, s * 2.46, 0.69, -0.43, 0.49, 0.51, 0.49);
    part(box, ink, s * 0.72, -0.85, 0, 0.14, 0.26, 3.41);
    for (let j = 0; j < 4; j++) {
      part(box, glass, s * (1.06 - j * j * 0.018), 0.25, -j * 0.62, 0.12, 0.42, 0.46);
    }
  }
  const merged = mergeGeometries(parts);
  merged.computeBoundingSphere();
  return merged;
}

export function skyTraffic(scene, camera, bulbs) {
  const hulls = batch(scene, fuselage(), new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.32, metalness: 0.45,
  }), lanes.length);
  const blades = batch(scene, new T.BoxGeometry(2.84, 0.04, 0.12),
    new T.MeshStandardMaterial({color: 0x233344}), lanes.length * 4);
  const pose = new T.Object3D(), local = new T.Matrix4(), world = new T.Matrix4();
  const red = new T.Color(4, 0.04, 0.01), green = new T.Color(0.03, 3, 0.67);
  const white = new T.Color(3, 3.6, 4);
  return (t, visible) => {
    hulls.mesh.count = blades.mesh.count = 0;
    for (let i = 0; i < lanes.length; i++) {
      shuttlePose(i, t, pose);
      const {x, y, z} = pose.position;
      if (!visible(x, y, z, 5) || camera.position.distanceToSquared(pose.position) > 480 ** 2) continue;
      hulls.put(pose.matrix);
      const near = camera.position.distanceToSquared(pose.position) < 155 ** 2;
      for (const s of [-1, 1]) {
        if (near) for (let j = 0; j < 2; j++) {
          local.makeRotationY(s * t * 26 + j * Math.PI / 2).setPosition(s * 2.46, 1, -0.43);
          blades.put(world.multiplyMatrices(pose.matrix, local));
        }
        local.makeTranslation(s * 2.46, 0.08, -0.43);
        bulbs.put(world.multiplyMatrices(pose.matrix, local), s < 0 ? red : green);
      }
      if ((t + i * 0.31) % 1.2 < 0.13) {
        local.makeTranslation(0, 1.29, -3.57);
        bulbs.put(world.multiplyMatrices(pose.matrix, local), white);
      }
    }
    hulls.finish();
    blades.finish();
  };
}
