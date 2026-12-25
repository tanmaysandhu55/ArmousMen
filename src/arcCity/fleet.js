import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fleet } from './mobility.js';

// Collapse GLB material slots into vertex colours, retaining only articulated parts.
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
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
const darkLens = new T.Color(0.097, 0.106, 0.124),
  litLens = new T.Color(1, 1, 1);
const paint = new T.MeshStandardMaterial({ roughness: 0.39, metalness: 0.28, side: T.DoubleSide });
const body = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, side: T.DoubleSide });
const lamps = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
const brake = new T.MeshBasicMaterial({ side: T.DoubleSide });
const glass = new T.MeshStandardMaterial({
  transparent: true,
  opacity: 0.26,
  depthWrite: false,
  color: 0x65aabc,
});
const colors = [0x922539, 0xcfd9e2, 0x24586c, 0x303b5e, 0x60897d, 0xb14e29].map((c) => new T.Color(c));
const fixed = [null, 0xffac0b, null, null, 0x253553, null, 0xf0ede0].map((c) => c && new T.Color(c));
const hot = new T.Color(3, 0.035, 0.016),
  cool = new T.Color(0.46, 0.008, 0.014);
const pose = new T.Object3D(),
  local = new T.Object3D(),
  transform = new T.Matrix4();
function compile(scene, model, far, train, all) {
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
    const geo = o.geometry.clone();
    if (!wheel && !door) geo.applyMatrix4(o.matrixWorld);
    const p = geo.attributes.position,
      attr = new T.BufferAttribute(new Float32Array(3 * p.count), 3);
    for (let i = 0; i < p.count; i++)
      attr.setXYZ(i, o.material.color.r, o.material.color.g, o.material.color.b);
    geo.setAttribute('color', attr);
    if (far) {
      // Grid clustering keeps the sculpted silhouette and wheel arches at distance.
      const grid = train ? 0.16 : 0.095,
        indices = [];
      for (let i = 0; i < p.count; i++)
        p.setXYZ(i, ...[p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v / grid) * grid));
      const a = new T.Vector3(),
        b = new T.Vector3(),
        c = new T.Vector3();
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i);
        b.fromBufferAttribute(p, i + 1);
        c.fromBufferAttribute(p, i + 2);
        if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-9) indices.push(i, i + 1, i + 2);
      }
      geo.setIndex(indices);
    }
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(geo);
  });
  const parts = [];
  for (const [key, geos] of bins) {
    const geo = mergeGeometries(geos);
    const stream = batch(
      scene,
      geo,
      { paint, brake, glass, lamp: lamps }[key] || body,
      key === 'wheel' ? 104 : 32,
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
          local.rotation.set(0, w.turn ? car.steer : 0, car.spin, 'YXZ');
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
export async function loadFleet(scene, camera, models) {
  const loader = new GLTFLoader();
  const all = [],
    frustum = new T.Frustum(),
    sphere = new T.Sphere();
  const draws = await Promise.all(
    [...fleet, 'metro'].map(async (name, i) => {
      const model =
        models?.[i] ??
        (await loader.loadAsync(import.meta.env.BASE_URL + 'models/transit/' + name + '.glb')).scene;
      const pair = [false, true].map((far) => compile(scene, model, far, i === 7, all));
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
      for (const b of all) b.mesh.count = 0;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
    },
    add(c, index) {
      const train = c.kind === 7;
      pose.position.set(c.x, train ? 10.42 : 0.034, c.z);
      const distance = pose.position.distanceTo(camera.position);
      sphere.center.copy(pose.position);
      sphere.radius = train ? 8 : 6;
      if (distance > (train ? 395 : 265) || !frustum.intersectsSphere(sphere)) return;
      pose.rotation.set(0, -c.heading, 0);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      c.color = fixed[c.kind] || colors[index % colors.length];
      draws[c.kind][+(distance > (train ? 82 : 54))](pose.matrix, c);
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
