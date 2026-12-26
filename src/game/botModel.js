// SPDX-License-Identifier: CC0-1.0
// Original mechanical character meshes. +Z is the firing direction.
// All positions below are in the same bind space. Each rigid panel belongs
// entirely to one bone so the plates never stretch when a joint bends.
import * as T from 'three';

export const joints = [
  ['body', null, 0, 0, 0],
  ['head', 'body', 0, 0.85, 0],
  ...[-1, 1].flatMap((s, i) => [
    ['shoulder' + i, 'body', s * 0.83, 0.61, 0],
    ['elbow' + i, 'shoulder' + i, s * 0.97, 0.01, 0],
    ['hip' + i, 'body', s * 0.32, -0.41, 0],
    ['knee' + i, 'hip' + i, s * 0.375, -1.01, 0.04],
    ['wing' + i, 'body', s * 0.48, 0.48, -0.35],
  ]),
];

function surface() {
  const positions = [],
    colors = [],
    bones = [],
    weights = [],
    indices = [];
  return {
    vertex(v, bone, tint) {
      positions.push(v.x, v.y, v.z);
      colors.push(tint.r, tint.g, tint.b);
      bones.push(bone, 0, 0, 0);
      weights.push(1, 0, 0, 0);
      return positions.length / 3 - 1;
    },
    triangle(a, b, c) {
      indices.push(a, b, c);
    },
    finish() {
      const g = new T.BufferGeometry();
      g.setIndex(indices);
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(bones, 4));
      g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
      g.computeVertexNormals();
      return g;
    },
  };
}

const black = 0x141a26,
  seam = 0x30374a,
  steel = 0x79889e,
  silver = 0xc5d0dc;
const palettes = {
  scout: [0x535f75, 0xa7b3c6, 0xca3044, 0xff2533],
  interceptor: [0x343d74, 0x8290c5, 0xeb6330, 0xff6517],
  gunship: [0x56594f, 0x969984, 0xe6a024, 0xffb820],
  dreadnought: [0x3a344b, 0x786880, 0xab274d, 0xff1446],
};

export function buildBotGeometry(type, detail) {
  const [base, plate, paint, light] = palettes[type];
  const armor = surface(),
    lights = surface();
  const lit = new T.Color(light).multiplyScalar(4.5);
  const hot = new T.Color(2.8, 1.9, 1.45);
  const winged = type === 'interceptor',
    heavy = type === 'gunship' || type === 'dreadnought';
  const carrier = type === 'dreadnought';
  const sides = detail ? 12 : 6;
  let bone = 0;
  const attach = (name) => {
    bone = joints.findIndex((j) => j[0] === name);
  };
  // Loft flat-cut outlines, with a separate front chamfer for specular edges.
  function loft(c, x, y, z, d, outline, rotation, bevel = 0) {
    const mesh = c.isColor ? lights : armor;
    const tint = c.isColor ? c : new T.Color(c);
    const point = (u, v, w) =>
      mesh.vertex(new T.Vector3(u, v, w).applyEuler(rotation).add(offset), bone, tint);
    const offset = new T.Vector3(x, y, z);
    const ring = (scale, depth) => outline.map(([u, v]) => point(u * scale, v * scale, depth));
    const back = ring(1, -d * 0.5);
    const face = ring(bevel ? 0.84 : 1, d * 0.5);
    const rim = bevel ? ring(1, d * 0.5 - bevel) : face;
    function join(a, b) {
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length;
        mesh.triangle(a[i], a[j], b[i]);
        mesh.triangle(b[i], a[j], b[j]);
      }
    }
    join(back, rim);
    if (bevel) join(rim, face);
    for (let i = 2; i < face.length; i++) {
      mesh.triangle(face[0], face[i - 1], face[i]);
      mesh.triangle(back[0], back[i], back[i - 1]);
    }
  }
  function shell(c, x, y, z, w, h, d, roll = 0, taper = 0.8, pitch = 0) {
    const a = w * 0.5,
      b = h * 0.5,
      t = a * taper;
    const outline = detail
      ? [
          [-t * 0.65, -b],
          [t * 0.65, -b],
          [t, -b * 0.62],
          [a, b * 0.6],
          [a * 0.62, b],
          [-a * 0.62, b],
          [-a, b * 0.6],
          [-t, -b * 0.62],
        ]
      : [
          [-t, -b],
          [t, -b],
          [a, b],
          [-a, b],
        ];
    loft(
      c,
      x,
      y,
      z,
      d,
      outline,
      new T.Euler(pitch, 0, roll),
      detail && !c.isColor ? Math.min(d * 0.28, w * 0.12, h * 0.12) : 0,
    );
  }
  function disk(c, x, y, z, r, d, axis = 'z', n = sides) {
    const outline = Array.from({ length: n }, (_, i) => {
      const a = ((i + 0.5) * Math.PI * 2) / n;
      return [r * Math.cos(a), r * Math.sin(a)];
    });
    loft(
      c,
      x,
      y,
      z,
      d,
      outline,
      new T.Euler(axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0),
    );
  }

  // Reinforced waist, stacked abdominal armor and inset concentric turbine.
  shell(black, 0, 0.06, 0, 0.94, 1.12, 0.65);
  shell(base, 0, 0.47, 0, 1.46, 0.82, 0.82, 0, 0.65);
  shell(steel, 0, -0.39, 0, 0.94, 0.33, 0.63);
  shell(black, 0, -0.39, 0.34, 0.38, 0.24, 0.12);
  if (detail) {
    for (let i = 0; i < 3; i++)
      shell(i ? seam : steel, 0, -0.04 - i * 0.13, 0.36, 0.64 - i * 0.06, 0.105, 0.15);
    disk(black, 0, 0.39, 0.44, 0.355, 0.22);
    disk(silver, 0, 0.39, 0.535, 0.285, 0.09);
    disk(black, 0, 0.39, 0.577, 0.232, 0.065);
  }
  disk(lit, 0, 0.39, 0.614, 0.19, 0.06);
  if (detail) disk(seam, 0, 0.39, 0.65, 0.136, 0.026);
  disk(hot, 0, 0.39, 0.674, 0.09, 0.04);
  for (const s of [-1, 1]) {
    shell(plate, s * 0.425, 0.59, 0.395, 0.55, 0.36, 0.24, s * 0.32, 0.7);
    shell(paint, s * 0.5, 0.34, 0.41, 0.28, 0.115, 0.15, s * 0.51);
    shell(seam, s * 0.37, 0.4, -0.48, 0.38, 0.93, 0.48);
    disk(lit, s * 0.37, 0.42, -0.733, 0.125, 0.04);
    if (detail) {
      for (let i = 0; i < 3; i++) shell(black, s * 0.43, 0.48 + i * 0.085, -0.747, 0.22, 0.046, 0.035);
      shell(silver, s * 0.49, 0.66, 0.523, 0.27, 0.05, 0.035, s * 0.32);
      disk(steel, s * 0.335, -0.38, 0.32, 0.07, 0.08);
      disk(black, s * 0.34, 0.075, -0.47, 0.21, 0.27, 'y');
      disk(lit, s * 0.34, -0.065, -0.47, 0.15, 0.046, 'y');
    }
  }

  attach('head');
  disk(black, 0, 0.915, 0, 0.235, 0.28, 'y');
  shell(base, 0, 1.213, 0.045, 0.855, 0.708, 0.68, 0, 0.77);
  shell(black, 0, 1.205, 0.369, 0.74, 0.425, 0.15);
  shell(plate, 0, 1.46, 0.16, 0.788, 0.25, 0.55, 0, 0.97);
  shell(steel, 0, 1.026, 0.394, 0.355, 0.282, 0.2, 0, 0.56);
  shell(paint, 0, 1.47, 0.459, 0.137, 0.2, 0.052);
  for (const s of [-1, 1]) {
    shell(lit, s * 0.178, 1.25, 0.459, 0.294, 0.093, 0.048, s * 0.19, 0.75);
    if (detail) {
      shell(hot, s * 0.164, 1.251, 0.488, 0.154, 0.027, 0.015, s * 0.19);
      shell(plate, s * 0.207, 1.356, 0.449, 0.386, 0.087, 0.098, s * 0.17);
      shell(base, s * 0.292, 1.091, 0.39, 0.163, 0.29, 0.13, -s * 0.38);
      disk(seam, s * 0.384, 1.238, 0.02, 0.18, 0.177, 'x');
      disk(steel, s * 0.478, 1.238, 0.02, 0.122, 0.046, 'x');
      for (let i = 0; i < 3; i++) shell(black, s * 0.072, 1.102 - i * 0.061, 0.495, 0.063, 0.024, 0.03);
    }
    if (!heavy || carrier)
      shell(
        carrier ? paint : steel,
        s * 0.41,
        1.504,
        -0.115,
        0.083,
        carrier ? 0.596 : 0.429,
        0.124,
        -s * 0.27,
      );
  }

  for (const [i, s] of [-1, 1].entries()) {
    attach('shoulder' + i);
    disk(seam, s * 0.83, 0.61, 0, 0.268, 0.475, 'x');
    shell(black, s * 0.93, 0.3, 0, 0.34, 0.671, 0.4, s * 0.2);
    shell(
      heavy ? paint : plate,
      s * 0.945,
      0.62,
      0.036,
      heavy ? 0.74 : 0.59,
      heavy ? 0.65 : 0.47,
      0.67,
      -s * 0.13,
    );
    shell(base, s * 0.98, 0.565, 0.36, 0.435, 0.25, 0.08, -s * 0.13);
    shell(lit, s * 0.99, 0.582, 0.409, 0.248, 0.048, 0.028, -s * 0.13);
    if (detail) {
      shell(paint, s * 1.125, 0.678, 0.042, 0.1, 0.385, 0.69, -s * 0.13);
      disk(steel, s * 0.957, 0.156, 0, 0.161, 0.28, 'y');
      disk(black, s * 0.987, 0.044, 0, 0.19, 0.42, 'x');
      disk(silver, s * 1.194, 0.044, 0, 0.112, 0.075, 'x');
    }
    attach('elbow' + i);
    shell(base, s * 0.98, -0.345, 0, heavy ? 0.52 : 0.41, 0.66, 0.48, s * 0.035, 0.91);
    shell(steel, s * 0.976, -0.323, 0.233, 0.315, 0.36, 0.112);
    shell(black, s * 0.98, -0.718, 0.015, 0.35, 0.269, 0.36);
    disk(seam, s * 0.98, -0.47, 0.012, heavy ? 0.224 : 0.156, 0.53, 'y');
    disk(lit, s * 0.98, -0.855, 0.012, 0.113, 0.025, 'y');
    if (detail) {
      shell(paint, s * 1.16, -0.33, 0.115, 0.095, 0.39, 0.256);
      disk(black, s * 0.98, -0.805, 0.015, 0.2, 0.103, 'y');
      for (let n = -1; n <= 1; n++)
        shell(seam, s * 0.98 + n * 0.105, -0.708, 0.203, 0.085, 0.168, 0.082);
    }

    attach('hip' + i);
    shell(seam, s * 0.347, -0.739, 0, 0.396, 0.615, 0.44, s * 0.09);
    shell(base, s * 0.355, -0.721, 0.16, 0.396, 0.389, 0.324, s * 0.098);
    if (detail) disk(steel, s * 0.441, -0.98, 0.01, 0.178, 0.35, 'x');
    attach('knee' + i);
    shell(black, s * 0.39, -1.305, 0, 0.357, 0.648, 0.43);
    shell(plate, s * 0.39, -1.299, 0.172, 0.41, 0.559, 0.303);
    shell(paint, s * 0.38, -1.069, 0.299, 0.319, 0.23, 0.152);
    shell(seam, s * 0.407, -1.625, 0.102, 0.42, 0.268, 0.705, 0, 1.12);
    if (detail) {
      shell(base, s * 0.399, -1.584, 0.33, 0.437, 0.158, 0.272);
      shell(black, s * 0.392, -1.359, 0.334, 0.119, 0.216, 0.031);
      disk(black, s * 0.39, -1.627, -0.165, 0.189, 0.3, 'y');
    }
    disk(lit, s * 0.39, -1.787, -0.135, 0.137, 0.055, 'y');

    attach('wing' + i);
    if (heavy) {
      const x = s * (carrier ? 1.065 : 0.938);
      shell(base, x, 1.046, -0.26, 0.59, 0.584, 0.823);
      shell(black, x, 1.078, 0.16, 0.504, 0.458, 0.09);
      if (carrier) {
        disk(steel, x, 1.09, 0.351, 0.216, 0.396);
        disk(black, x, 1.09, 0.56, 0.171, 0.075);
        disk(lit, x, 1.09, 0.606, 0.104, 0.032);
        shell(paint, s * 1.31, 0.94, -0.41, 0.166, 0.893, 0.48, -s * 0.215);
      } else {
        for (const j of [-1, 1])
          for (const k of [-1, 1])
            disk(j === k ? lit : steel, x + j * 0.109, 1.076 + k * 0.1, 0.226, 0.074, 0.066, 'z', 6);
      }
    } else {
      const x = s * (winged ? 1.151 : 0.724),
        roll = -s * (winged ? 1.07 : 0.446);
      shell(base, x, 0.862, -0.553, winged ? 0.521 : 0.296, winged ? 1.81 : 1.202, 0.188, roll, 1.31);
      shell(paint, x, 0.943, -0.436, 0.127, winged ? 1.754 : 1.131, 0.075, roll);
      if (winged) shell(plate, s * 1.176, 0.28, -0.51, 0.248, 1.243, 0.165, -s * 1.68);
    }
  }
  return { armor: armor.finish(), lights: lights.finish() };
}
