// Original Arc City approval models. Run with Node 22+ from the project root.
import { packModel } from '../scripts/pack-transit.mjs';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { writeFileSync } from 'node:fs';
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const pi = Math.PI,
  sides = [-1, 1],
  steel = 'aabacc',
  rubber = '182032',
  ink = '182940',
  glass = '284663',
  chrome = 'e1e6e2',
  red = 'ab3445',
  teal = '137681',
  warm = 'ffce84';
const mats = new Map();
let root, parent;
function group(name, x = 0, y = 0, z = 0, base = root) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  base?.add(g);
  return g;
}
function mesh(geo, c, x = 0, y = 0, z = 0, rz = 0) {
  if (!mats.has(c)) {
    const lit = c.startsWith('+'),
      color = '#' + c.replace('+', '');
    const m = new T.MeshStandardMaterial({
      color,
      roughness: c === glass ? 0.15 : 0.47,
      metalness: [steel, chrome, red].includes(c) ? 0.38 : 0.08,
      emissive: lit ? color : 0,
      emissiveIntensity: lit ? 0.85 : 0,
      side: T.DoubleSide,
    });
    m.name =
      { [red]: 'BodyPaint', [glass]: 'TintedGlass', '+ff3644': 'BrakeLamps', '+fff1ce': 'Headlights' }[
        c
      ] || 'Finish_' + c.replace('+', 'L');
    if (c === '65aabc') {
      m.transparent = true;
      m.opacity = 0.26;
      m.depthWrite = false;
      m.side = T.FrontSide;
    }
    mats.set(c, m);
  }
  const o = new T.Mesh(geo, mats.get(c));
  o.position.set(x, y, z);
  o.rotation.z = rz;
  parent.add(o);
  return o;
}
// Profile extrusion and rounded panels. Local X points forwards.
function prism(path, z, d, c) {
  const shape = new T.Shape(path.map(([x, y]) => new T.Vector2(x, y)));
  return mesh(new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }), c, 0, 0, z - d / 2);
}
function panel(x, y, z, w, h, d, c, r = 0.015, angle = 0) {
  r = Math.min(r, w / 2, h / 2);
  const pts = [];
  for (let i = 0; i < 4; i++)
    for (let j = 0; j <= 2; j++) {
      const a = ((i + j / 2) * pi) / 2;
      pts.push([
        (i === 0 || i === 3 ? 1 : -1) * (w / 2 - r) + r * Math.cos(a),
        (i < 2 ? 1 : -1) * (h / 2 - r) + r * Math.sin(a),
      ]);
    }
  const o = prism(pts, 0, d, c);
  o.position.set(x, y, z - d / 2);
  o.rotation.z = angle;
  return o;
}
function face(x, y, z, w, h, d, c, r = 0.04) {
  const o = panel(0, 0, 0, w, h, d, c, r);
  o.position.set(x - d / 2, y, z);
  o.rotation.y = pi / 2;
  return o;
}
function disk(x, y, z, r, d, c, n = 24) {
  const o = mesh(new T.CylinderGeometry(r, r, d, n), c, x, y, z);
  o.rotation.x = pi / 2;
}
function bar(a, b, r, c) {
  const p = new T.Vector3(...a),
    q = new T.Vector3(...b),
    m = p.clone().lerp(q, 0.5);
  const o = mesh(new T.CylinderGeometry(r, r, p.distanceTo(q), 6), c, ...m.toArray());
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize());
}
function skin(pts, c) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  mesh(g, c);
}
function loft(rows, c) {
  for (let i = 1; i < rows.length; i++)
    for (let j = 1; j < rows[0].length; j++)
      skin([rows[i - 1][j - 1], rows[i - 1][j], rows[i][j], rows[i][j - 1]], c);
}
function wheel(s) {
  disk(0, 0, 0, 0.344, 0.208, rubber, 32);
  disk(0, 0, s * 0.106, 0.252, 0.009, '384459');
  disk(0, 0, s * 0.114, 0.222, 0.012, steel);
  disk(0, 0, s * 0.122, 0.2, 0.009, ink);
  disk(0, 0, s * 0.129, 0.154, 0.006, '697587');
  panel(0.115, 0, s * 0.138, 0.052, 0.146, 0.018, red);
  for (let i = 0; i < 10; i++) {
    const a = (i * pi) / 5;
    panel(
      0.119 * Math.cos(a),
      0.119 * Math.sin(a),
      s * 0.15,
      0.19,
      0.032,
      0.017,
      chrome,
      0.007,
      a + 0.12,
    );
  }
  disk(0, 0, s * 0.16, 0.064, 0.019, ink, 16);
  disk(0, 0, s * 0.174, 0.039, 0.01, steel, 12);
  // Machined lip and five recessed lug heads, shared by the whole fleet.
  mesh(new T.TorusGeometry(.237, .011, 4, 24), chrome, 0, 0, s * .13);
  for (let i = 0; i < 5; i++) {
    const a = i * pi * .4;
    disk(.052 * Math.cos(a), .052 * Math.sin(a), s * .174, .009, .012, chrome, 6);
  }
}
function sedan() {
  root = group('Arc_Sedan', 0, 0, 0, null);
  parent = root;
  const lower = [
    [-2.34, 0.47],
    [-2.27, 0.27],
    [-1.865, 0.22],
  ];
  for (const x of [-1.46, 1.46]) {
    lower.push([x - 0.39, 0.345]);
    for (let i = 0; i <= 16; i++)
      lower.push([x - 0.39 * Math.cos((i * pi) / 16), 0.345 + 0.39 * Math.sin((i * pi) / 16)]);
    lower.push([x + 0.395, 0.22]);
    if (x < 0) lower.push([1.065, 0.22]);
  }
  lower.push(
    [2.2, 0.25],
    [2.36, 0.4],
    [2.31, 0.73],
    [2.13, 0.79],
    [1.15, 0.88],
    [-1.64, 0.91],
    [-2.31, 0.83],
  );
  prism(lower, 0, 1.81, red);
  const profile = [
    [-2.3, 0.83, 0.9],
    [-1.67, 0.91, 0.9],
    [-1.02, 1.37, 0.724],
    [-0.76, 1.445, 0.7],
    [0.25, 1.43, 0.7],
    [0.51, 1.36, 0.73],
    [1.26, 0.871, 0.9],
    [2.12, 0.79, 0.9],
    [2.31, 0.73, 0.9],
  ];
  for (let i = 1; i < profile.length; i++)
    loft(
      profile
        .slice(i - 1, i + 1)
        .map(([x, y, w]) =>
          [-1, -0.91, 0, 0.91, 1].map((k) => [x, y + (1 - Math.abs(k)) * 0.048, k * w]),
        ),
      [2, 6].includes(i) ? glass : red,
    );
  for (const s of sides) {
    const side = (pts, c, offset = 0) =>
      skin(
        pts.map(([x, y]) => [x, y, s * (0.91 - 0.38 * (y - 0.89) + offset)]),
        c,
      );
    side(
      [
        [-1.71, 0.893],
        [-0.99, 1.39],
        [0.45, 1.38],
        [1.25, 0.869],
      ],
      red,
    );
    skin(
      [
        [-1.67, 0.91, s * 0.9],
        [-1.02, 1.37, s * 0.724],
        [-0.76, 1.445, s * 0.7],
        [-0.92, 1.331, s * 0.753],
      ],
      red,
    );
    skin(
      [
        [-0.99, 1.39, s * 0.72],
        [-0.76, 1.445, s * 0.7],
        [0.25, 1.43, s * 0.7],
        [0.48, 1.35, s * 0.737],
      ],
      red,
    );
    side(
      [
        [-1.48, 0.923],
        [-0.93, 1.335],
        [-0.28, 1.341],
        [-0.25, 0.918],
      ],
      glass,
      0.01,
    );
    side(
      [
        [-0.174, 0.918],
        [-0.213, 1.34],
        [0.431, 1.324],
        [1.105, 0.905],
      ],
      glass,
      0.01,
    );
    side(
      [
        [-0.26, 0.918],
        [-0.29, 1.345],
        [-0.2, 1.345],
        [-0.16, 0.918],
      ],
      rubber,
      0.014,
    );
    bar([-1.5, 0.92, s * 0.911], [1.12, 0.897, s * 0.918], 0.014, chrome);
    bar([0.46, 1.346, s * 0.744], [1.2, 0.89, s * 0.914], 0.035, red);
    bar([-1.65, 0.905, s * 0.9], [-1, 1.37, s * 0.728], 0.048, red);
    for (const x of [-0.25, 0.99, -1.03])
      bar([x, 0.29, s * 0.908], [x + 0.03, 0.892, s * 0.908], 0.006, '62273a');
    for (const x of [-1.02, -0.093]) panel(x, 0.804, s * 0.918, 0.168, 0.031, 0.024, chrome);
    panel(0, 0.26, s * 0.912, 2.09, 0.063, 0.035, ink);
    panel(0, 0.321, s * 0.918, 2.08, 0.016, 0.02, 'df6d62');
    bar([0.84, 0.924, s * 0.89], [0.86, 1.004, s * 1.001], 0.029, rubber);
    panel(0.84, 1.016, s * 1.047, 0.17, 0.094, 0.154, red, 0.042);
    face(0.752, 1.016, s * 1.047, 0.137, 0.073, 0.009, steel);
    for (const x of [-1.46, 1.46]) {
      const pivot = group((x > 0 ? 'Steer' : 'Axle') + (s > 0 ? 'R' : 'L'), x, 0.345, s * 0.802);
      parent = group('Wheel' + (x > 0 ? 'F' : 'B') + (s > 0 ? 'R' : 'L'), 0, 0, 0, pivot);
      wheel(s);
      parent = root;
      for (let i = 0; i < 16; i++) {
        const pt = (j) => [
          x - 0.395 * Math.cos((j * pi) / 16),
          0.345 + 0.395 * Math.sin((j * pi) / 16),
          s * 0.909,
        ];
        bar(pt(i), pt(i + 1), 0.018, '52283b');
      }
    }
    face(2.324, 0.661, s * 0.643, 0.482, 0.145, 0.051, ink);
    face(2.355, 0.682, s * 0.643, 0.405, 0.044, 0.021, '+fff1ce');
    face(2.35, 0.438, s * 0.707, 0.262, 0.084, 0.034, rubber);
    face(-2.326, 0.712, s * 0.624, 0.519, 0.145, 0.05, '+ff3644');
    panel(-2.185, 0.712, s * 0.913, 0.26, 0.128, 0.015, '+ff3644');
    panel(2.16, 0.668, s * 0.914, 0.256, 0.068, 0.02, '+fff1ce');
  }
  face(2.346, 0.48, 0, 1.02, 0.264, 0.04, rubber);
  for (let i = 0; i < 4; i++) face(2.373, 0.39 + i * 0.058, 0, 0.92, 0.012, 0.012, '516077');
  face(2.384, 0.474, 0, 0.417, 0.104, 0.012, chrome);
  face(-2.345, 0.494, 0, 0.428, 0.118, 0.035, chrome);
  face(-2.302, 0.363, 0, 1.68, 0.101, 0.062, ink);
  panel(-2.16, 0.863, 0, 0.33, 0.046, 1.79, red);
}
// Paint the side panels with thin decals, without extruding a mesh for
// each square or reflector. The same finish batches are shared in play.
function stripe(x, y, z, w, h, color, skew = 0) {
  skin([[x,y,z], [x+w,y,z], [x+w+skew,y+h,z], [x+skew,y+h,z]], color);
}

function service(kind) {
  if (kind === 'taxi' || kind === 'police' || kind === 'suv') {
    sedan();
    root.name = 'Arc_' + kind;
    if (kind === 'suv') {
      // Extend the rear greenhouse into a wagon profile.
      prism(
        [
          [-2.27, 0.84],
          [-2.11, 1.5],
          [-0.64, 1.53],
          [0.29, 1.47],
          [0.52, 1.34],
          [-1.35, 0.87],
        ],
        0,
        1.48,
        red,
      );
      for (const side of sides) {
        const windowSide = (pts, c, offset) =>
          skin(
            pts.map(([x, y]) => [x, y, side * (0.93 - (y - 0.915) * 0.315 + offset)]),
            c,
          );
        windowSide(
          [
            [-2.26, 0.884],
            [-2.11, 1.5],
            [-0.92, 1.421],
            [-1.09, 0.89],
          ],
          red,
          0,
        );
        windowSide(
          [
            [-2.174, 0.964],
            [-2.044, 1.393],
            [-1.109, 1.361],
            [-1.176, 0.964],
          ],
          glass,
          0.014,
        );
        panel(-0.88, 1.575, side * 0.57, 2.13, 0.066, 0.075, ink);
      }
      face(-2.203, 1.17, 0, 1.41, 0.395, 0.097, glass);
      root.scale.set(1.06, 1.15, 1.08);
    } else {
      panel(0, 1.51, 0, 0.32, 0.08, 1.04, ink);
      for (const s of sides) {
        panel(
          0,
          1.605,
          s * 0.247,
          0.26,
          0.14,
          0.481,
          kind === 'taxi' ? '+ffbb34' : s > 0 ? '+ff3644' : '+518aff',
        );
        panel(0, 0.662, s * 0.923, 2.085, 0.126, 0.03, ink);
        if (kind === 'taxi') {
          for (let i = 0; i < 32; i++)
            stripe(-1.02 + i*.064, .602 + (i%2)*.06, s*.941, .063, .059, chrome);
          // Fare badge behind the rear door and a dark inset on the roof light.
          disk(-1.22, .735, s*.924, .091, .02, ink, 12);
          disk(-1.22, .735, s*.938, .055, .01, warm, 12);
          face(.135, 1.605, s*.245, .324, .088, .012, ink);
          for(let j=-2;j<=2;j++) face(.144,1.605,s*.245+j*.056,.034,.046,.008,'+ffbb34');
        } else {
          stripe(-1.02,.627,s*.94,2.04,.062,chrome);
          for(let j=0;j<4;j++) stripe(-.98+j*.152,.526,s*.945,.083,.135,steel,.094);
          disk(.457,.655,s*.952,.132,.025,ink,12);
          disk(.457,.655,s*.97,.101,.014,warm,6);
          disk(.457,.655,s*.98,.064,.01,ink,6);
        }
      }
    }
    return;
  }
  root = group('Arc_' + kind, 0, 0, 0, null);
  parent = root;
  const bus = kind === 'bus',
    med = kind === 'ambulance',
    L = bus ? 4.65 : 3.38,
    W = bus ? 1.21 : 1.1,
    H = bus ? 3.19 : med ? 2.72 : 3.16;
  const cab = bus ? -L : L - 2.24;
  panel(0, 0.83, 0, L * 2, 0.65, W * 2, red, 0.18);
  panel((L + cab) / 2, (H + 1) / 2, 0, L - cab, H - 1, 2 * W, red, 0.26);
  if (!bus) {
    panel(
      (cab - L) / 2 - 0.032,
      (1.07 + H) / 2,
      0,
      L + cab - 0.064,
      H - 1.07,
      2 * W + 0.066,
      chrome,
      0.1,
    );
    face(-L, 1.94, 0, 1.994, 1.58, 0.065, steel);
    face(-L - 0.05, 1.92, 0, 0.033, 1.6, 0.036, ink);
  }
  face(L - 0.018, H - 0.825, 0, W * 1.86, 1.13, 0.081, glass, 0.126);
  face(L, 0.978, 0, 1.33, 0.47, 0.065, ink);
  for (let i = 0; i < 4; i++) face(L + 0.04, 0.834 + i * 0.086, 0, 1.23, 0.026, 0.023, steel);
  face(L, 0.636, 0, W * 1.91, 0.203, 0.096, ink);
  if (bus) {
    face(L, 2.994, 0, 1.762, 0.22, 0.045, ink);
    // A compact amber dot-matrix 24 on the destination board.
    const route = ['1110101','0010101','1110111','1000001','1110001'];
    route.forEach((row,j)=>[...row].forEach((lit,k)=>{
      if(lit==='1') face(L+.031,3.068-j*.037,(3-k)*.047,.035,.028,.018,'+ffbb34');
    }));
    face(-L, 2, 0, 2.16, 1.21, 0.058, glass);
    panel(0, H + 0.107, 0, 4.66, 0.226, 1.71, steel, 0.095);
  }
  for (const s of sides) {
    // Paired windshield wipers, clearance lights and reflective side tape.
    const base = H - 1.33;
    bar([L+.037,base,s*.25], [L+.037,base+.26,s*.68], .018, ink);
    bar([L+.039,base+.14,s*.4], [L+.039,base+.37,s*.936], .025, ink);
    for (let j=0;j<7;j++) {
      stripe(-L+.28+j*(2*L-.8)/6,1.126,s*(W+.057),.19,.039,j%2?chrome:'+ffbb34');
    }
    for (const x of [-L+.27,L-.26]) {
      panel(x,H-.18,s*(W+.022),.18,.075,.04,ink);
      stripe(x-.066,H-.199,s*(W+.045),.132,.042,'+ffbb34');
    }
    if (bus) {
      for (let j=0;j<6;j++)
        stripe(-L+.19+j*1.16,2.51,s*(W+.074),1,.031,ink);
    } else {
      for (const y of [1.37,2.53]) face(-L-.048,y,s*.935,.146,.079,.043,ink);
      bar([-L-.087,1.22,s*.205],[-L-.087,2.54,s*.205],.029,chrome);
      face(-L-.097,1.65,s*.245,.175,.057,.052,ink);
    }
    face(L + 0.04, 0.985, s * 0.868, 0.354, 0.194, 0.062, '+fff1ce');
    face(-L - 0.044, 0.849, s * 0.937, 0.196, 0.354, 0.035, '+ff3644');
    panel(L - 1.022, H - 0.838, s * (W + 0.015), 1.563, 1.056, 0.06, glass, 0.12);
    bar([L - 0.36, 2.22, s * W], [L - 0.15, 2.23, s * (W + 0.268)], 0.039, ink);
    panel(L - 0.16, 2.115, s * (W + 0.262), 0.135, 0.323, 0.172, ink);
    panel(0, 1.215, s * (W + 0.043), 2 * L - 0.18, 0.156, 0.023, med ? 'c32b45' : teal);
    if (bus) {
      for (let j = 0; j < 6; j++)
        panel(-L + 0.69 + j * 1.16, 2.27, s * (W + 0.035), 1.115, 1.116, 0.073, glass, 0.064);
      for (const x of [-1.46, 2.58])
        for (const k of sides) {
          panel(x + k * 0.294, 1.696, s * (W + 0.086), 0.573, 2.301, 0.06, ink);
          panel(x + k * 0.294, 1.803, s * (W + 0.121), 0.468, 1.913, 0.023, '436077', 0.06);
        }
    } else if (med) {
      for (const a of [0, pi / 3, -pi / 3])
        panel(-1.077, 1.962, s * (W + 0.064), 1.04, 0.221, 0.05, '196ca3', 0.018, a);
      panel(-1.077, 1.962, s * (W + 0.098), 0.056, 0.666, 0.028, chrome);
      panel(L - 0.48, H + 0.074, s * 0.412, 0.32, 0.155, 0.808, s > 0 ? '+ff3644' : '+598aff');
    } else
      for (let j = 0; j < 12; j++)
        panel(-L + 0.22 + j * 0.348, 2.105, s * (W + 0.054), 0.048, 1.727, 0.032, steel);
    for (const x of [-L + 1.16, L - 1.16]) {
      const pivot = group((x > 0 ? 'Steer' : 'Axle') + (s > 0 ? 'R' : 'L'), x, 0.461, s * (W - 0.072));
      parent = group('Wheel' + (x > 0 ? 'F' : 'B') + (s > 0 ? 'R' : 'L'), 0, 0, 0, pivot);
      parent.scale.setScalar(1.34);
      wheel(s);
      parent = root;
    }
  }
}
function coach() {
  root = group('Arc_Metro', 0, 0, 0, null);
  parent = root;
  const rows = [
    [-5.73, 1.32],
    [-5.48, 1.49],
    [5.12, 1.49],
    [5.48, 1.39],
    [5.74, 1.14],
  ];
  loft(
    rows.map(([x, w]) =>
      [
        [-w, 2.99],
        [-w + 0.08, 3.18],
        [-w + 0.26, 3.31],
        [0, 3.37],
        [w - 0.26, 3.31],
        [w - 0.08, 3.18],
        [w, 2.99],
      ].map(([z, y]) => [x, y, z]),
    ),
    steel,
  );
  panel(-0.09, 0.77, 0, 11.23, 0.44, 2.901, ink, 0.16);
  panel(-0.09, 1.05, 0, 11.28, 0.17, 2.94, steel);
  for (const x of [-3.4, 0, 3.4]) {
    panel(x, 3.43, 0, 2.19, 0.235, 1.69, '7a8da5', 0.1);
    for (let j = -4; j <= 4; j++) panel(x + j * 0.194, 3.555, 0, 0.095, 0.022, 1.31, ink);
  }
  for (const x of [-4.09, 3.99]) {
    for (const k of sides) disk(x + k * 0.652, 0.356, 0, 0.356, 2.19, rubber);
    for (const s of sides) {
      panel(x, 0.51, s * 1.129, 2.14, 0.32, 0.21, '364153', 0.109);
      for (const k of sides) {
        disk(x + k * 0.652, 0.356, s * 1.18, 0.265, 0.115, '506078');
        disk(x + k * 0.652, 0.356, s * 1.25, 0.135, 0.064, ink);
        disk(x + k * 0.652, 0.356, s * 1.29, 0.077, 0.023, steel);
      }
    }
  }
  for (const s of sides) {
    panel(0, 0.649, s * 1.335, 5.55, 0.55, 0.19, '43546c', 0.09);
    for (let j = -6; j < 7; j++) panel(j * 0.3, 0.634, s * 1.447, 0.149, 0.32, 0.03, ink);
    panel(-0.12, 2.131, s * 1.236, 10.84, 1.983, 0.064, '60465a');
    for (let i = -10; i <= 10; i++) {
      panel(i * 0.491, 2.328, s * 1.282, 0.459, 0.74, 0.059, '+ffd79d');
      panel(i * 0.491, 2.638, s * 1.326, 0.4, 0.031, 0.06, '+fff1ce');
      panel(i * 0.491, 2.02, s * 1.35, 0.325, 0.364, 0.077, '356274', 0.086);
    }
    panel(-0.139, 1.409, s * 1.45, 11.09, 0.731, 0.089, chrome);
    panel(-0.139, 1.311, s * 1.505, 11.09, 0.205, 0.022, teal);
    panel(-0.139, 1.487, s * 1.507, 11.09, 0.049, 0.022, 'e58b42');
    panel(-0.139, 2.88, s * 1.454, 11.09, 0.412, 0.081, chrome);
    panel(-0.139, 2.992, s * 1.504, 11.09, 0.096, 0.028, teal);
    for (const [x0, x1, n] of [
      [-5.68, -4.395, 1],
      [-2.945, -0.845, 2],
      [0.605, 2.705, 2],
      [4.155, 5.412, 1],
    ]) {
      const width = (x1 - x0) / n;
      for (let j = 0; j < n; j++) {
        const x = x0 + (j + 0.5) * width;
        for (const k of sides) {
          panel(x + k * (width / 2 - 0.058), 2.22, s * 1.477, 0.116, 1.008, 0.08, ink);
          panel(x, 2.22 + k * 0.433, s * 1.477, width, 0.152, 0.079, ink);
        }
        panel(x, 2.22, s * 1.476, width - 0.224, 0.724, 0.013, '65aabc', 0.057);
        panel(x, 2.48, s * 1.502, width - 0.22, 0.029, 0.032, ink);
      }
    }
    for (const x of [-3.67, -0.12, 3.43]) {
      panel(x, 2.013, s * 1.53, 1.45, 1.99, 0.022, ink);
      panel(x, 2.001, s * 1.546, 1.33, 1.882, 0.012, 'ae7957');
      panel(x, 2.74, s * 1.555, 1.22, 0.066, 0.009, '+fff1ce');
      panel(x, 1.009, s * 1.536, 1.51, 0.054, 0.222, steel);
      stripe(x-.72,1.037,s*1.642,1.44,.026,warm);
      for(const k of sides) {
        bar([x+.555*k,1.078,s*1.475],[x+.555*k,2.69,s*1.475],.024,warm);
        disk(x+.598*k,2.977,s*1.534,.052,.041,ink,12);
        disk(x+.598*k,2.977,s*1.558,.034,.016,'+ffd79d',10);
      }
      for (const k of sides) {
        parent = group('Door_' + s + '_' + x + '_' + k, x + k * 0.348, 2.001, s * 1.609);
        parent.userData = { slide: k * 0.67, platform: s };
        panel(0, 0, 0, 0.676, 1.916, 0.051, teal, 0.048);
        panel(0, 0.23, s * 0.031, 0.514, 0.863, 0.035, ink, 0.083);
        panel(0, 0.23, s * 0.053, 0.444, 0.785, 0.018, glass, 0.071);
        panel(0, -0.52, s * 0.033, 0.673, 0.046, 0.021, 'f1ac50');
        panel(-k * 0.279, -0.218, s * 0.042, 0.022, 0.247, 0.03, chrome);
        parent = root;
      }
    }
    for (const x of [-2.22, 1.73]) panel(x, 1.599, s * 1.513, 0.45, 0.034, 0.028, ink);
  }
  for (const s of sides) {
    face(s * 5.54, 2.033, 0, 2.93, 2.436, 0.337, chrome, 0.344);
    face(s * 5.728, 2.345, 0, 2.674, 1.584, 0.109, ink, 0.252);
    for (const k of sides) {
      face(s * 5.796, 2.24, k * 0.619, 1.19, 1.044, 0.038, glass, 0.121);
      face(s * 5.784, 1.363, k * 0.995, 0.551, 0.228, 0.071, ink, 0.108);
      face(s * 5.828, 1.363, k * 0.995, 0.412, 0.099, 0.025, s > 0 ? '+fff1ce' : '+ff3644', 0.045);
      bar([s * 5.833, 1.785, k * 0.222], [s * 5.833, 2.096, k * 0.89], 0.018, ink);
    }
    face(s * 5.769, 1.023, 0, 2.755, 0.212, 0.09, teal);
    face(s * 5.844, 0.778, 0, 0.54, 0.202, 0.384, rubber);
    for (const [i, ch] of [...'A1'].entries()) {
      const pattern = i ? ['010', '110', '010', '010', '111'] : ['010', '101', '111', '101', '101'];
      pattern.forEach((row, j) =>
        [...row].forEach((v, k) => {
          if (v === '1')
            face(
              s * 5.795,
              3.044 - j * 0.047,
              s * (0.15 - i * 0.19 - k * 0.046),
              0.038,
              0.038,
              0.023,
              '+ffbc51',
            );
        }),
      );
    }
  }
}
for (const [name, build] of [
  ['sedan', sedan],
  ['metro', coach],
  ...['taxi', 'police', 'suv', 'ambulance', 'bus', 'truck'].map((k) => [k, () => service(k)]),
]) {
  build();
  if (['sedan','taxi','police'].includes(name)) {
    for (const side of sides) {
      bar([1.12,.94,side*.14],[.99,1.018,side*.55],.01,ink);
      bar([1.05,.988,side*.27],[.935,1.052,side*.732],.016,ink);
      stripe(-.96,.358,side*.923,1.93,.018,steel);
      stripe(.795,.995,side*1.126,.096,.021,'+ffbb34');
    }
  }
  root.userData = { license: 'CC0-1.0', forward: '+X', up: '+Y' };
  for (const g of [
    root,
    ...root.children
      .filter((c) => c.isGroup)
      .flatMap((c) => [c, ...c.children.filter((d) => d.isGroup)]),
  ]) {
    const bins = new Map();
    for (const m of [...g.children].filter((m) => m.isMesh)) {
      m.updateMatrix();
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      geo.deleteAttribute('uv');
      geo.applyMatrix4(m.matrix);
      if (!bins.has(m.material)) bins.set(m.material, []);
      bins.get(m.material).push(geo);
      g.remove(m);
    }
    for (const [mat, geos] of bins) {
      const o = new T.Mesh(mergeGeometries(geos), mat);
      g.add(o);
    }
  }
  const livery = {
    taxi: 0xffb200,
    police: 0x25416a,
    suv: 0x2e7879,
    bus: 0x15778b,
    truck: 0xad4b29,
    ambulance: 0xf1eee0,
  };
  if (livery[name])
    root.traverse((o) => {
      if (o.material?.name === 'BodyPaint') {
        o.material = o.material.clone();
        o.material.color.set(livery[name]);
      }
    });
  const tracks = [];
  root.traverse((o) => {
    if (o.name.startsWith('Wheel') || o.name.startsWith('Steer')) {
      const spin = o.name.startsWith('Wheel');
      const angles = spin ? [0, -pi / 2, -pi, -pi * 1.5, -pi * 2] : [0, 0.22, 0, -0.22, 0];
      tracks.push(
        new T.QuaternionKeyframeTrack(
          o.name + '.quaternion',
          [0, 0.5, 1, 1.5, 2],
          angles.flatMap((a) =>
            new T.Quaternion()
              .setFromAxisAngle(new T.Vector3(0, spin ? 0 : 1, spin ? 1 : 0), a)
              .toArray(),
          ),
        ),
      );
    }
    if (o.userData.platform === 1) {
      const { x, y, z } = o.position;
      tracks.push(
        new T.VectorKeyframeTrack(
          o.name + '.position',
          [0, 0.15, 1, 2, 2.85, 3],
          [
            x,
            y,
            z,
            x,
            y,
            z + 0.092,
            x + o.userData.slide,
            y,
            z + 0.092,
            x + o.userData.slide,
            y,
            z + 0.092,
            x,
            y,
            z + 0.092,
            x,
            y,
            z,
          ],
        ),
      );
    }
  });
  const animations = [
    new T.AnimationClip(name !== 'metro' ? 'RollingSteer' : 'PlatformDoors', -1, tracks),
  ];
  const result = await new GLTFExporter().parseAsync(root, { binary: true, trs: true, animations });
  writeFileSync('public/models/transit/' + name + '.glb', await packModel(Buffer.from(result)));
}
