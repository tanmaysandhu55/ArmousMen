import { Batch } from './geometry.js';

const ivory = 0xfff2d9,
  navy = 0x132539,
  glass = 0x185168,
  chrome = 0xb4cbd0;
const teak = 0xba7744,
  rubber = 0x151924,
  rescue = 0xf25b24;

// Local +X points toward the bow. Each station describes length, half-beam
// and sheer. The lower rings narrow towards a keel below the waterline.
const stations = [
  [-1, 0.69, 0],
  [-0.91, 0.9, 0],
  [-0.6, 1, 0],
  [0, 1, 0.01],
  [0.32, 0.93, 0.05],
  [0.6, 0.74, 0.12],
  [0.8, 0.47, 0.21],
  [0.94, 0.18, 0.3],
  [1, 0.018, 0.36],
];

function band(b, lower, upper, color) {
  for (let i = 0; i < lower.length; i++) {
    const j = (i + 1) % lower.length;
    b.quad(lower[i], upper[i], upper[j], lower[j], color);
  }
}

function cap(b, ring, color) {
  for (let i = 1; i < ring.length - 1; i++) b.tri(ring[0], ring[i], ring[i + 1], color);
}

function hull(b, length, width, height, paint, stripe, detail) {
  const outline = stations.concat(
    stations
      .slice()
      .reverse()
      .map(([x, z, y]) => [x, -z, y]),
  );
  const ring = (y, beam, scale) =>
    outline.map(([x, z, rise]) => [x * length * scale, y + rise * height, z * width * beam]);
  const waterline = ring(0.13, 0.94, 0.96);
  const lip = ring(height, 1, 1);
  band(b, ring(-0.62, 0.38, 0.83), waterline, navy);
  band(b, waterline, ring(0.24, 0.95, 0.97), stripe);
  band(b, ring(0.24, 0.95, 0.97), lip, paint);
  const inner = ring(height + 0.045, 0.91, 0.96);
  band(b, lip, inner, ivory);
  for (let i = 0; i < stations.length - 1; i++) {
    const k = inner.length - 1 - i;
    b.quad(inner[i], inner[i + 1], inner[k - 1], inner[k], teak);
  }
  if (!detail) return;
  band(b, ring(height - 0.095, 1.005, 1.005), lip, navy);
  for (const side of [-1, 1]) {
    let previous;
    for (const [x, z, rise] of stations) {
      const foot = [x * length * 0.982, height + rise * height + 0.012, side * z * width * 0.96];
      const top = [foot[0], foot[1] + height * 0.49, foot[2]];
      b.rod(foot, top, 0.031, chrome, 5, 0.031, false);
      if (previous) b.rod(previous, top, 0.044, ivory, 5, 0.044, false);
      previous = top;
    }
  }
}

// A clipped footprint keeps the windscreen raked around both bow corners.
function cabin(b, x, y, len, w, h, color, detail) {
  function frame(dy, front, half) {
    const rear = x - len / 2,
      nose = x + len / 2 - front;
    const chamfer = w * 0.17;
    return [
      [rear, half],
      [nose - chamfer, half],
      [nose, half - chamfer],
      [nose, -half + chamfer],
      [nose - chamfer, -half],
      [rear, -half],
    ].map(([u, v]) => [u, y + dy, v]);
  }
  const bottom = frame(0, 0, w / 2),
    sill = frame(h * 0.43, 0.08, w / 2);
  const top = frame(h, 0.52, w * 0.425);
  band(b, bottom, sill, color);
  band(b, sill, top, glass);
  const cover = frame(h + 0.15, 0.34, w * 0.48);
  band(b, top, cover, ivory);
  cap(b, cover, ivory);
  if (!detail) return;
  for (let i = 0; i < 6; i++) b.beam(sill[i], top[i], 0.093, 0.093, ivory);
  for (const side of [-1, 1]) {
    const count = Math.ceil(len / 1.15);
    for (let i = 1; i < count; i++) {
      const px = x - len * 0.5 + ((len - w * 0.17 - 0.08) * i) / count;
      b.beam(
        [px, y + h * 0.43, side * w * 0.5],
        [px - (0.44 * i) / count, y + h, side * w * 0.425],
        0.075,
        0.08,
        navy,
      );
    }
  }
  b.beam([sill[2][0], sill[2][1], 0], [top[2][0], top[2][1], 0], 0.089, 0.082, ivory);
}

function radar(b, x, y) {
  b.rod([x, y, 0], [x - 0.25, y + 1.32, 0], 0.1, chrome, 6, 0.054);
  b.box(x - 0.22, y + 1.14, 0, 0.2, 0.14, 1.55, ivory);
  b.sphere(x - 0.25, y + 1.4, 0, 0.14, 0.14, 0.14, rescue, 6, 4);
}

function lifebuoy(b, x, y, z) {
  const point = angle => [x + .257 * Math.cos(angle), y + .257 * Math.sin(angle), z];
  for (let i = 0; i < 20; i++) {
    b.rod(point(i * Math.PI / 10), point((i+1) * Math.PI / 10),
      .069, i % 5 === 0 ? ivory : rescue, 6, .069, false);
  }
}

function cruiser(b, detail) {
  hull(b, 6.6, 2.08, 1.13, navy, 0xe3ad56, detail);
  cabin(b, -0.49, 1.14, 7.54, 3.15, 1.46, ivory, detail);
  cabin(b, -0.89, 2.74, 4.42, 2.38, 1.01, ivory, detail);
  b.box(-4.91, 1.34, 0, 0.89, 0.44, 2.6, ivory);
  b.box(4.32, 1.46, 0, 1.44, 0.19, 1.55, ivory);
  if (!detail) return;
  radar(b, -1.7, 3.9);
  b.box(-0.33, 3.93, 0, 1.42, 0.094, 1.33, glass);
  b.box(-4.91, 1.61, 0, 0.91, 0.16, 2.62, 0x308ea0);
  for (const s of [-1, 1]) {
    lifebuoy(b, -3.57, 1.69, 1.62 * s);
    for (const x of [-2.83, -1.92, -1.01, -.1, .81]) {
      b.rod([x, 2.7, s*1.38], [x, 3.15, s*1.38], .025, chrome, 6);
    }
    b.rod([-2.83, 3.15, s*1.38], [.81, 3.15, s*1.38], .032, chrome, 6);
    for (const x of [-3, -1.8, -0.6, 0.6, 1.8]) {
      const z = s * (2.02 - Math.max(0, x) * 0.059);
      b.rod([x, 0.73, z - s * 0.13], [x, 0.73, z + s * 0.09], 0.147, chrome, 10);
      b.rod([x, 0.73, z + s * 0.09], [x, 0.73, z + s * 0.106], 0.108, glass, 10);
    }
  }
}

function tug(b, detail) {
  hull(b, 5.5, 2.18, 1.27, 0x17606a, rescue, detail);
  cabin(b, 0.52, 1.29, 4.55, 3.12, 1.97, rescue, detail);
  b.box(-3.38, 1.55, 0, 2, 0.53, 2.54, navy);
  for (const side of [-1, 1]) {
    const z = side * 0.94;
    b.rod([-2.51, 1.74, z], [-2.85, 3.46, z], 0.355, navy, 8, 0.3);
    b.rod([-2.85, 3.46, z], [-2.91, 3.77, z], 0.31, rescue, 8);
    if (!detail) continue;
    lifebuoy(b, -.97, 1.81, side * 1.61);
    for (let i = 0; i < 6; i++) {
      const x = -3.97 + i * .19;
      b.rod([x, 1.47, side*1.28], [x+.09, 1.74, side*1.28], .036, chrome, 5);
    }
    b.rod([-2.91, 3.77, z], [-2.96, 4, z], 0.33, rubber, 8);
    for (const x of [-3.88, -2.06, -0.24, 1.58, 3.4]) {
      const sideZ = side * (2.19 - Math.max(0, x - 1) * 0.24);
      b.rod([x, 1.34, sideZ * 0.92], [x, 0.85, sideZ], 0.049, teak, 5);
      b.rod([x, 0.77, sideZ - side * 0.15], [x, 0.77, sideZ + side * 0.19], 0.47, rubber, 10);
      b.rod([x, 0.77, sideZ + side * 0.19], [x, 0.77, sideZ + side * 0.21], 0.232, 0x384053, 8);
    }
  }
  if (detail) {
    radar(b, 0.04, 3.4);
    for (let j = 0; j < 5; j++) {
      const y = 1.45 + j * .095;
      b.rod([3.67, y, 0], [3.67, y+.086, 0], .315, teak, 14);
    }
    b.box(1.36, 3.51, 0, 0.38, 0.23, 1.28, navy);
    for (let i = -2; i <= 2; i++) b.box(1.56, 3.51, i * 0.255, 0.04, 0.15, 0.18, 0xffdc83);
    b.rod([3.67, 1.38, 0], [3.67, 1.96, 0], 0.26, navy, 8);
    b.rod([3.67, 1.96, 0], [3.67, 2.08, 0], 0.38, chrome, 8);
  }
}

function runabout(b, detail) {
  // Keep the former close-up for the review page and match the new
  // launch's teal waterline and upholstery at sailing distance.
  hull(b, 4.48, 1.42, detail ? .69 : .79, detail ? 0xc62e34 : 0x0b4657, ivory, detail);
  b.box(-1.12, 0.78, 0, 4.62, 0.17, 2.29, navy);
  b.box(-2.67, 0.96, 0, 1.41, 0.24, 2.13, detail ? ivory : 0xc87943);
  b.quad([1.56, 0.89, 1.04], [1.56, 0.89, -1.04], [0.94, 1.59, -0.91], [0.94, 1.59, 0.91], glass);
  for (const s of [-1, 1]) {
    b.box(-0.17, 1.09, s * 0.56, 0.58, 0.5, 0.71, ivory);
    b.box(-0.46, 1.31, s * 0.56, 0.2, 0.68, 0.71, ivory);
    b.box(-4.43, 0.64, s * 0.51, 0.81, 0.88, 0.55, navy);
    b.tri([1.56, 0.89, s * 1.04], [0.94, 1.59, s * 0.91], [-0.84, 0.88, s * 1.11], glass);
    if (!detail) continue;
    b.beam([0.94, 1.59, s * 0.91], [-0.84, 0.88, s * 1.11], 0.064, 0.064, chrome);
    b.box(-4.43, 1.11, s * 0.51, 0.77, 0.075, 0.53, 0xea6744);
    b.beam([1.56, 0.89, s * 0.43], [3.92, 0.99, s * 0.12], 0.09, 0.042, ivory);
  }
  b.box(0.94, 1.59, 0, 0.06, 0.055, 1.86, chrome);
}

export function boatGeometry(kind, detail) {
  const b = new Batch();
  const build = { cruiser, tug, runabout };
  build[kind](b, detail);
  const geo = b.geometry(true);
  geo.deleteAttribute('surface');
  geo.deleteAttribute('uv');
  return geo;
}
