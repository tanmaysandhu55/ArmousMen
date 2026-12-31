import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from 'three';
import { batch } from './fleet.js';
import { boatGeometry } from './boatModels.js';
import { river } from './water.js';

function circuit(cx, cz, straight, radius, speed, offset, vertical = false) {
  return { cx, cz, straight, radius, speed, offset, vertical, lap: 2 * (straight + Math.PI * radius) };
}

// Opposite pairs stay half a circuit apart even when the visible area changes.
const inner = circuit(0, 160, 334, 11, 4.8, 156);
const channel = circuit(0, 198, 320, 16, 8.4, 53);
const bay = circuit(321, 301, 105, 46, 6.4, 18, true);
export const boats = [
  { route: inner, kind: 'tug', stern: 5.5, phase: 0 },
  { route: inner, kind: 'cruiser', stern: 6.6, phase: 0.5 },
  { route: channel, kind: 'runabout', stern: 4.74, phase: 0 },
  { route: channel, kind: 'runabout', stern: 4.74, phase: 0.5 },
  { route: bay, kind: 'cruiser', stern: 6.6, phase: 0 },
  { route: bay, kind: 'tug', stern: 5.5, phase: 0.5 },
];

// The two straights join tangent semicircles at constant speed. Sampling
// earlier distances lets the foam stay on the route through the turns.
export function sampleBoat(boat, time, behind, out) {
  const { cx, cz, straight, radius, speed, offset, vertical, lap } = boat.route;
  const d = (((time * speed + offset + lap * boat.phase - behind) % lap) + lap) % lap;
  const side = d < lap * 0.5 ? 1 : -1;
  const run = d % (lap * 0.5);
  const angle = Math.max(0, run - straight) / radius;
  const x = side * (Math.min(run, straight) - straight * 0.5 + radius * Math.sin(angle));
  const z = -side * radius * Math.cos(angle);
  out.x = cx + (vertical ? -z : x);
  out.z = cz + (vertical ? x : z);
  out.heading = angle + (side < 0 ? Math.PI : 0) + (vertical ? Math.PI / 2 : 0);
  out.bank = T.MathUtils.smoothstep(Math.min(run - straight, lap * 0.5 - run), 0, 4);
  return out;
}

const steps = 16;
function createWake(scene) {
  const geo = new T.PlaneGeometry(1, 1, 1, 2).rotateX(-Math.PI / 2);
  // Fade along both long edges so neighbouring foam strips blend together.
  const color = [];
  for (const alpha of [0, 0.74, 0]) for (let x = 0; x < 2; x++) color.push(0.65, 0.93, 1, alpha);
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 4));
  const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const foam = batch(scene, geo, mat, boats.length * steps * 3);
  foam.mesh.name = 'Harbour foam';
  return foam;
}

// Port and starboard lamps share the existing unlit traffic-light batch.
const port = new T.Color(3, 0.022, 0.01),
  starboard = new T.Color(0.03, 2.4, 0.38);
const lightMounts = {
  cruiser: [0.68, 3.94, 0.96],
  tug: [2.02, 3.44, 1.18],
  runabout: [1.42, .943, 1.257],
};

function hullGeometry(model) {
  const parts = [];
  model.scene.updateMatrixWorld(true);
  model.scene.traverse(mesh => {
    if (mesh.isMesh) parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  });
  if (parts.length === 1) return parts[0];
  const merged = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return merged;
}

export function harbour(scene, camera, bulb, assets, quality = () => 'high') {
  const lamp = new T.Object3D();
  lamp.scale.setScalar(0.82);
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.14,
    side: T.DoubleSide,
  });
  const models = new Map();
  const pools = [];
  for (const { kind } of boats) {
    if (models.has(kind)) continue;
    const levels = [false, true].map((detail) => {
      const pool = batch(
        scene,
        detail && assets ? hullGeometry(assets[kind === 'runabout' ? 'launch' : kind])
          : boatGeometry(kind, detail),
        paint,
        boats.filter((b) => b.kind === kind).length,
      );
      pool.mesh.name = kind + (detail ? ' near' : ' far');
      pools.push(pool);
      return pool;
    });
    models.set(kind, levels);
  }
  const foam = createWake(scene);
  pools.push(foam);
  const pose = new T.Object3D(),
    position = {},
    trail = {};
  function leaveWake(boat, t) {
    const span = boat.route.speed * 2.3;
    const spacing = span / steps;
    for (let i = 0; i < steps; i++) {
      const f = (i + 0.5) / steps;
      sampleBoat(boat, t, boat.stern * 0.83 + span * f, trail);
      const spread = 1.08 + f * span * 0.19;
      const pulse = 0.84 + 0.16 * Math.sin(t * 5 - i * 1.6);
      for (let s = -1; s <= 1; s++) {
        const w = (s === 0 ? 2.4 : 1.34) * (1 - f) * pulse;
        pose.position.set(
          trail.x - s * spread * Math.sin(trail.heading),
          river.level + 0.034,
          trail.z + s * spread * Math.cos(trail.heading),
        );
        pose.rotation.set(0, -trail.heading + s * 0.19, 0);
        pose.scale.set(spacing * 1.18, 1, w);
        pose.updateMatrix();
        foam.put(pose.matrix);
      }
    }
  }
  const detailed = new Uint8Array(boats.length);
  return function update(time, visible) {
    const level = quality();
    const range = level === 'low' ? 60 : level === 'medium' ? 95 : 145;
    for (const pool of pools) pool.mesh.count = 0;
    for (let i = 0; i < boats.length; i++) {
      const boat = boats[i];
      const { x, z, heading, bank } = sampleBoat(boat, time, 0, position);
      if (!visible(x, river.level, z, 26)) continue;
      const d2 = (camera.position.x - x) ** 2 + (camera.position.z - z) ** 2 + (camera.position.y - river.level) ** 2;
      if (d2 > 480 ** 2) continue;
      const phase = time * 1.68 + i * 2.29;
      pose.position.set(x, river.level + 0.066 * Math.sin(phase), z);
      pose.rotation.set(
        0.032 * Math.sin(phase * 0.83) + bank * 0.066,
        -heading,
        0.016 * Math.cos(phase),
        'YXZ',
      );
      pose.scale.setScalar(1);
      pose.updateMatrix();
      detailed[i] = d2 < (range + detailed[i] * 8) ** 2 ? 1 : 0;
      models.get(boat.kind)[detailed[i]].put(pose.matrix);
      if (detailed[i]) {
        const mount = lightMounts[boat.kind];
        for (let s = -1; s <= 1; s += 2) {
          lamp.position.set(mount[0], mount[1], s * mount[2]).applyMatrix4(pose.matrix);
          lamp.updateMatrix();
          bulb.put(lamp.matrix, s < 0 ? port : starboard);
        }
      }
      if (d2 < 245 ** 2) leaveWake(boat, time);
    }
    for (const pool of pools) pool.finish();
  };
}
