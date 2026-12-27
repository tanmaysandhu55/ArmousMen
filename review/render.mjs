import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as T from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
const W = 2400,
  H = 1120;
function png(data, width = W / 2, height = H / 2) {
  const u = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const chunk = (k, b) => {
    const c = Buffer.concat([Buffer.from(k), b]);
    return Buffer.concat([u(b.length), c, u(crc32(c))]);
  };
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u(width), u(height), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const V = (...a) => new T.Vector3(...a);
const sheet = process.argv.includes('--fleet');
const list = sheet ? ['taxi', 'police', 'suv', 'ambulance', 'bus', 'truck'] : ['sedan', 'metro'];
const stride = 1200 * 3 + 1;
const grid = Buffer.alloc(stride * 1080);
for (const file of list) {
  const car = file !== 'metro',
    buf = readFileSync('public/models/transit/' + file + '.glb');
  const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    '',
  );
  const mixer = new T.AnimationMixer(scene);
  if (animations[0]?.tracks.length !== 6) throw Error('Missing animation tracks');
  mixer.clipAction(animations[0]).play();
  mixer.setTime(car ? 0.5 : 1.5);
  if (car) {
    if (
      Math.abs(scene.getObjectByName('WheelFR').quaternion.z) < 0.7 ||
      Math.abs(scene.getObjectByName('SteerR').quaternion.y) < 0.1
    )
      throw Error('Steering');
  } else {
    let open = 0;
    scene.traverse((o) => {
      if (o.userData.platform === 1 && o.position.z > 1.68) open++;
    });
    if (open !== 6) throw Error('Doors');
  }
  mixer.setTime(0);
  scene.updateMatrixWorld();
  const forward = V(car ? 0.711 : 0.582, car ? 0.355 : 0.303, 1).normalize(),
    right = V(0, 1, 0).cross(forward).normalize(),
    up = forward.clone().cross(right);
  const scale =
    { ambulance: 214, bus: 191, truck: 208, suv: 360, taxi: 377, police: 377 }[file] ??
    (car ? 429 : 183);
  const cy =
    { ambulance: 1.37, bus: 1.65, truck: 1.6, suv: 0.92, taxi: 0.84, police: 0.84 }[file] ??
    (car ? 0.714 : 1.78);
  const project = (p) => [
    W / 2 + scale * right.dot(p),
    H / 2 - scale * (up.dot(p) - cy),
    p.dot(forward),
  ];
  const pixels = new Float32Array(W * H * 3),
    zbuf = new Float32Array(W * H).fill(-Infinity);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = (x - W / 2) / scale,
        b = (H / 2 - y) / scale + cy;
      const xx = a * right.x - (b * forward.x) / (forward.y * up.y),
        zz = a * right.z - (b * forward.z) / (forward.y * up.y);
      const dx = Math.max(
          0,
          Math.abs(xx) - ({ ambulance: 2.95, bus: 4.36, truck: 2.95 }[file] ?? (car ? 1.89 : 5.17)),
        ),
        dz = Math.max(0, Math.abs(zz) - (car ? 0.63 : 1.11));
      const shadow = 0.66 * Math.exp(-(dx * dx + dz * dz) / (car ? 0.14 : 0.44));
      const f = (1 - shadow) * (0.94 - 0.13 * (x / W) + (0.1 * y) / H);
      const i = (x + y * W) * 3;
      pixels[i] = (168 + (48 * y) / H) * f;
      pixels[i + 1] = (164 + (27 * y) / H) * f;
      pixels[i + 2] = (191 + (3 * y) / H) * f;
    }
  let tris = 0,
    calls = 0;
  scene.traverse((m) => {
    if (!m.isMesh) return;
    calls++;
    const g = m.geometry,
      pos = g.attributes.position,
      col = m.material.color
        .clone()
        .convertLinearToSRGB()
        .toArray()
        .map((c) => c * 255);
    for (let i = 0; i < pos.count; i += 3) {
      tris++;
      const vs = [0, 1, 2].map((k) =>
        V()
          .fromBufferAttribute(pos, i + k)
          .applyMatrix4(m.matrixWorld),
      );
      const n = vs[1].clone().sub(vs[0]).cross(vs[2].clone().sub(vs[0])).normalize();
      if (n.dot(forward) < 0) n.negate();
      const [[x, y, z], [bx, by, bz], [cx, cy, cz]] = vs.map(project);
      const det = (bx - x) * (cy - y) - (by - y) * (cx - x);
      if (Math.abs(det) < 0.001) continue;
      const lit =
        m.material.name.startsWith('Finish_L') ||
        m.material.name === 'Headlights' ||
        m.material.name === 'BrakeLamps';
      const glass = m.material.name === 'TintedGlass',
        trans = m.material.name === 'Finish_65aabc';
      const light = Math.max(0, n.dot(V(0.52, 0.8, -0.28)));
      const spec = Math.pow(Math.max(0, n.dot(V(0.58, 0.55, 0.6).normalize())), 14);
      const rgb = col.map((c, k) =>
        lit
          ? c * 1.08
          : c * (0.71 + light * [0.65, 0.5, 0.39][k] + n.y * 0.13) + [9, 10, 18][k] + spec * 39,
      );
      for (
        let py = Math.max(0, Math.floor(Math.min(y, by, cy)));
        py <= Math.min(H - 1, Math.ceil(Math.max(y, by, cy)));
        py++
      )
        for (
          let px = Math.max(0, Math.floor(Math.min(x, bx, cx)));
          px <= Math.min(W - 1, Math.ceil(Math.max(x, bx, cx)));
          px++
        ) {
          const u = ((px - x) * (cy - y) - (py - y) * (cx - x)) / det,
            v = ((py - y) * (bx - x) - (px - x) * (by - y)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const d = z + u * (bz - z) + v * (cz - z),
            p = py * W + px;
          if (d < zbuf[p]) continue;
          zbuf[p] = d;
          for (let k = 0; k < 3; k++) {
            const val = rgb[k] + (glass ? Math.max(0, 1 - (py / H) * 1.28) * 60 : 0);
            pixels[3 * p + k] = trans ? 0.26 * val + 0.74 * pixels[3 * p + k] : val;
          }
        }
    }
  });
  const data = Buffer.alloc((((W / 2) * 3 + 1) * H) / 2);
  let j = 0;
  for (let y = 0; y < H; y += 2) {
    j++;
    for (let x = 0; x < W; x += 2)
      for (let k = 0; k < 3; k++) {
        const i = (y * W + x) * 3 + k;
        data[j++] = Math.min(
          255,
          (pixels[i] + pixels[i + 3] + pixels[i + W * 3] + pixels[i + W * 3 + 3]) / 4,
        );
      }
  }
  if (sheet) {
    const n = list.indexOf(file);
    for (let y = 0; y < 360; y++)
      for (let x = 0; x < 600; x++)
        for (let c = 0; c < 3; c++) {
          const j = 1 + Math.floor(y * 1.55) * stride + x * 6 + c;
          grid[1 + (Math.floor(n / 2) * 360 + y) * stride + (n % 2) * 1800 + x * 3 + c] =
            (data[j] + data[j + 3]) / 2;
        }
  } else writeFileSync('review/' + file + '.png', png(data));
  console.log(file, tris, calls, buf.length);
}

if (sheet) writeFileSync('review/fleet.png', png(grid, 1200, 1080));
