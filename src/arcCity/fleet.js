import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distantFinish, distantGeometry } from './distantFleet.js';
import { coach, fleet } from './mobility.js';

function uploadInstances(attribute, count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}
export function batch(scene, geometry, material, capacity) {
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.userData.dynamic = true;
  mesh.frustumCulled = false; // individual vehicles are culled before submission
  mesh.count = 0;
  scene.add(mesh);
  return {
    mesh,
    put(matrix, color) {
      const slot = mesh.count++;
      mesh.setMatrixAt(slot, matrix);
      if (color) mesh.setColorAt(slot, color);
    },
    finish() {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) return;
      uploadInstances(mesh.instanceMatrix, mesh.count);
      if (mesh.instanceColor) uploadInstances(mesh.instanceColor, mesh.count);
    },
  };
}
const darkLens = new T.Color(0.097, 0.106, 0.124),
  litLens = new T.Color(1, 1, 1);
const paint = new T.MeshStandardMaterial({ roughness: 0.28, metalness: 0.45, side: T.DoubleSide });
const body = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, side: T.DoubleSide });
const windows = new T.MeshStandardMaterial({
  vertexColors: true, roughness: .16, metalness: .4, side: T.DoubleSide,
});
const alloy = new T.MeshStandardMaterial({
  vertexColors: true, roughness: .27, metalness: .72, side: T.DoubleSide,
});
const lamps = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
const brake = new T.MeshBasicMaterial({ side: T.DoubleSide });
const glass = new T.MeshStandardMaterial({
  transparent: true,
  opacity: 0.26,
  depthWrite: false,
  color: 0x65aabc,
});
const colors = [0x922539, 0xcfd9e2, 0x24586c, 0x303b5e, 0x60897d, 0xb14e29, 0x394967, 0x232630, 0x968665].map((c) => new T.Color(c));
const fixed = [null, 0xffac0b, null, null, 0x253553, null, 0xf0ede0].map((c) => c && new T.Color(c));
const hot = new T.Color(3, 0.035, 0.016),
  cool = new T.Color(0.46, 0.008, 0.014);
const pose = new T.Object3D(),
  local = new T.Object3D(),
  transform = new T.Matrix4();
// Collapse GLB material slots into vertex colours, retaining only articulated parts.
function compile(scene, model, all) {
  const bins = new Map(),
    wheels = [],
    doors = [];
  model.updateMatrixWorld();
  model.traverse((o) => {
    if (o.name.startsWith('Wheel'))
      wheels.push({
        position: o.getWorldPosition(new T.Vector3()),
        scale: o.getWorldScale(new T.Vector3()),
        turn: o.name.startsWith('WheelF'),
      });
    if (o.userData.platform) doors.push(o);
    if (!o.isMesh) return;
    const wheel = o.parent.name.startsWith('Wheel'),
      door = o.parent.userData.platform;
    if (wheel && o.parent.name !== 'WheelFR') return;
    if (door && o.parent !== doors.find((d) => d.userData.platform === door)) return;
    const name = o.material.name;
    let key = wheel
      ? 'wheel'
      : door
        ? 'door' + door
        : name === 'BodyPaint'
          ? 'paint'
          : name === 'BrakeLamps'
            ? 'brake'
            : o.material.transparent
              ? 'glass'
              : o.material.emissive.getHex()
                ? 'lamp'
                : 'body';
    if (key === 'body' && name === 'TintedGlass') key = 'windows';
    if (key === 'body' && ['Alloy', 'Finish_aabacc', 'Finish_e1e6e2'].includes(name)) key = 'alloy';
    const geo = o.geometry.clone();
    if (!wheel && !door) geo.applyMatrix4(o.matrixWorld);
    // Some models paint individual vertices, others use one colour per material.
    const colors = geo.attributes.color;
    const attr = new T.BufferAttribute(new Float32Array(3 * geo.attributes.position.count), 3);
    const rgb = new T.Color();
    for (let i = 0; i < attr.count; i++) {
      rgb.copy(o.material.color);
      if (colors) rgb.setRGB(rgb.r * colors.getX(i), rgb.g * colors.getY(i), rgb.b * colors.getZ(i));
      attr.setXYZ(i, rgb.r, rgb.g, rgb.b);
    }
    geo.setAttribute('color', attr);
    geo.deleteAttribute('uv');
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(geo);
  });
  const parts = [];
  for (const [key, geos] of bins) {
    const geo = mergeGeometries(geos);
    const stream = batch(
      scene,
      geo,
      { paint, brake, glass, windows, alloy, lamp: lamps }[key] || body,
      key === 'wheel' ? 4 * 32 : 32,
    );
    all.push(stream);
    parts.push({ key, stream, panels: doors.filter((o) => 'door' + o.userData.platform === key) });
  }
  return (matrix, car) => {
    for (const { key, stream, panels } of parts) {
      if (key === 'lamp' || (key === 'brake' && car.parked)) {
        stream.put(matrix, car.parked ? darkLens : litLens);
        continue;
      }
      if (key === 'wheel') {
        for (const w of wheels) {
          local.position.copy(w.position);
          local.scale.copy(w.scale);
          // The detailed rim is authored on the right wheel's outward face.
          // Rotate the left copy, compensating spin in its reversed local axis.
          const left = w.position.z < 0;
          local.rotation.set(0, (left ? Math.PI : 0) + (w.turn ? car.steer : 0),
            left ? -car.spin : car.spin, 'YXZ');
          local.updateMatrix();
          stream.put(transform.multiplyMatrices(matrix, local.matrix));
        }
      } else if (panels.length) {
        for (const d of panels) {
          const open = d.userData.platform === 1 ? car.door : 0;
          local.position.copy(d.position);
          local.position.x += d.userData.slide * open;
          local.position.z += Math.min(1, open * 6) * 0.092;
          local.scale.setScalar(1);
          local.rotation.set(0, 0, 0);
          local.updateMatrix();
          stream.put(transform.multiplyMatrices(matrix, local.matrix));
        }
      } else
        stream.put(
          matrix,
          key === 'paint' ? car.color : key === 'brake' ? (car.braking ? hot : cool) : null,
        );
    }
  };
}
function distantBatch(scene, name, all) {
  const geometry = distantGeometry(name);
  const state = new T.InstancedBufferAttribute(new Uint8Array(32), 1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('signalState', state);
  const stream = batch(scene, geometry, distantFinish, state.count);
  stream.mesh.name = 'Distant ' + name;
  all.push(stream);
  return (matrix, car) => {
    const slot = stream.mesh.count;
    const signal = car.parked ? 0 : car.braking ? 2 : 1;
    if (state.getX(slot) !== signal) {
      state.setX(slot, signal);
      state.needsUpdate = true;
    }
    stream.put(matrix, car.color);
  };
}

export function vehiclePath(name) {
  return (name === 'suv' ? 'samples/estate' : 'transit/' + name) + '.glb';
}

export async function loadFleet(scene, camera, models, quality = () => 'high') {
  let detail = 1;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const distant = new WeakSet();
  const all = [],
    frustum = new T.Frustum(),
    sphere = new T.Sphere();
  const draws = await Promise.all(
    [...fleet, 'metro'].map(async (name, i) => {
      const model =
        models?.[i] ??
        (await loader.loadAsync(import.meta.env.BASE_URL + 'models/' + vehiclePath(name))).scene;
      const pair = [compile(scene, model, all), distantBatch(scene, name, all)];
      model.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      return pair;
    }),
  );
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++)
    pixels[i * 4 + 3] = Math.round(
      155 * Math.max(0, 1 - (((i % 64) - 32) / 32) ** 4 - ((Math.floor(i / 64) - 32) / 32) ** 4) ** 2,
    );
  const tex = new T.DataTexture(pixels, 64, 64);
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  const shadows = batch(
    scene,
    new T.PlaneGeometry().rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    180, // Up to 154 moving vehicles and 20 parked at maximum density.
  );
  all.push(shadows);
  return {
    begin() {
      const level = quality();
      detail = level === 'low' ? .52 : level === 'medium' ? .76 : 1;
      for (const b of all) b.mesh.count = 0;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
    },
    add(c, index) {
      const train = c.kind === coach.kind;
      pose.position.set(c.x, train ? (c.railHeight ?? coach.railHeight) : 0.034, c.z);
      const distance = pose.position.distanceTo(camera.position);
      sphere.center.copy(pose.position);
      sphere.radius = train ? 8 : 6;
      if (!frustum.intersectsSphere(sphere)) return;
      const limit = train ? 395 : 265;
      if (distance > limit + (c.inRange ? 18 : 0)) {
        c.inRange = false;
        return;
      }
      c.inRange = true;
      pose.rotation.set(0, -c.heading, 0);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      c.color = fixed[c.kind] || colors[index % colors.length];
      const wasFar = distant.has(c);
      const far = distance > (train ? 92 : 62) * detail - (wasFar ? 8 : 0);
      if (far !== wasFar) {
        if (far) distant.add(c);
        else distant.delete(c);
      }
      draws[c.kind][+far](pose.matrix, c);
      if (!train) {
        pose.scale.set(c.size * 1.34, 1, c.size > 6 ? 3.65 : 2.95);
        pose.updateMatrix();
        shadows.put(pose.matrix);
      }
    },
    end() {
      for (const b of all) b.finish();
    },
  };
}
