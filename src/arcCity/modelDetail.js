import * as T from 'three';
import { Batch } from '../swingverse/world/batch.js';
import { matStyle } from './palette.js';

const steel = matStyle(0x8793a3, 'zinc');
const rim = matStyle(0xbfc6ce, 'iron');
const inset = matStyle(0x202839, 'iron');
const bronze = matStyle(0xb17244, 'iron');

// Local coordinates span a district chiller. The smaller downtown unit uses
// the same geometry with a nonuniform instance scale.
export function coolerDetail(b) {
  for (const x of [-1, 1]) {
    const y = 1.49;
    const point = (r, a, dy) => [x + r * Math.cos(a), y + dy, r * Math.sin(a)];
    for (let j = -2; j <= 2; j++) {
      const z = j * .265, length = Math.sqrt(.79 ** 2 - z * z);
      b.quad([x - length, y + .18, z - .015], [x - length, y + .18, z + .015],
        [x + length, y + .18, z + .015], [x + length, y + .18, z - .015], rim);
    }
    b.rod([x, y + .08, 0], [x, y + .16, 0], .16, bronze, 8);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      b.quad(point(.12,a,.09), point(.68,a+.19,.09), point(.68,a+.52,.12), point(.12,a+.48,.1), steel);
    }
    // A single recessed disc and annulus, without overlapping cylinder caps.
    b.rod([x, y - .04, 0], [x, y + .18, 0], .79, steel, 16, .79, false);
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, next = a + Math.PI / 8;
      b.quad(point(.79,a,.18), point(.74,a,.18), point(.74,next,.18), point(.79,next,.18), rim);
      b.tri([x,y+.075,0], point(.79,next,.075), point(.79,a,.075), inset);
    }
  }
  for (const side of [-1, 1]) {
    const z = side * 1.28;
    for (const x of [-2, 0, 2]) b.box(x, .76, z + side * .04, .065, 1.05, .08, rim);
    for (let i = 0; i < 6; i++) {
      const y = .38 + i * .15, lip = z + side * .065;
      b.quad([-1.99,y,z], [1.99,y,z], [1.99,y-.04,lip], [-1.99,y-.04,lip], steel);
    }
    b.quad([-2,.27,z], [2,.27,z], [2,1.25,z], [-2,1.25,z], inset);
    for (const dz of [-.44, .44]) {
      const x = side * 2.24;
      b.rod([x, 0, dz], [x, 1, dz], .07, bronze, 6);
      b.rod([x, 1, dz], [side * 2.15, 1, dz], .07, bronze, 6);
    }
  }
}

export function tankDetail(b) {
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * i / 5;
    const x = 1.28 * Math.sin(a), z = 1.28 * Math.cos(a);
    b.beam([x, 2.72, z], [x, 5.78, z], .05, .05, bronze);
  }
  for (const x of [-.29, .29]) b.box(x, 3.02, 1.36, .06, 6, .06, steel);
  for (let i = 0; i < 16; i++) b.box(0, .28 + i * .36, 1.36, .59, .047, .06, rim);
  for (const side of [-1, 1]) {
    b.beam([-1.04, .18, side], [.65, 2.54, side * .65], .085, .085, steel);
    b.beam([1.04, .18, side], [-.65, 2.54, side * .65], .085, .085, steel);
  }
}

// A continuous folded metal pier, with bronze seams and a recessed centre.
// Scale vertically to the existing wall height, leaving its windows clear.
function pier(b) {
  b.box(0, .5, 0, .43, 1, .18, inset);
  for (const sign of [-1, 1]) {
    b.box(sign * .2, .5, 0, .09, 1, .32, steel);
    b.box(sign * .11, .5, 0, .035, 1, .26, bronze);
  }
}

function instances(make) {
  const placements = [];
  function add(x, y, z, sx = 1, sy = 1, sz = 1) {
    placements.push(new T.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z));
  }
  function build(ctx, name, material) {
    if (!placements.length) return;
    const batch = new Batch();
    make(batch);
    const mesh = new T.InstancedMesh(batch.geometry(true), material, placements.length);
    mesh.name = name;
    // Draw the exposed fittings before the larger opaque surfaces behind them.
    mesh.renderOrder = -1;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    ctx.scene.add(mesh);
    const selected = new Uint8Array(placements.length);
    return (eye, range) => {
      let count = 0;
      for (let i = 0; i < placements.length; i++) {
        const m = placements[i], e = m.elements;
        // Distance to the entire column, not just to the ground floor.
        const dy = Math.max(0, e[13] - eye.y, eye.y - e[13] - e[5]);
        const d2 = (e[12] - eye.x) ** 2 + (e[14] - eye.z) ** 2 + dy * dy;
        selected[i] = d2 < (range + 8 * selected[i]) ** 2;
        if (selected[i]) mesh.setMatrixAt(count++, m);
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
  }
  return { add, build };
}

// Keep a single city draw. The stable prefix contains silhouettes and decks.
// Only the index tail for close architectural fixtures changes during flight.
function compact(geometry, spans) {
  const index = geometry.index.setUsage(T.DynamicDrawUsage);
  const data = index.array, source = data.slice();
  let start = 0, base = 0;
  for (const s of spans) {
    data.set(source.subarray(start, s.first), base);
    base += s.first - start;
    start = s.last;
  }
  data.set(source.subarray(start), base);
  base += source.length - start;
  let first = true;
  return (eye, range) => {
    let changed = first;
    for (const s of spans) {
      const r = range + s.radius + (s.visible ? 12 : 0);
      const visible = eye.distanceToSquared(s.center) < r * r;
      if (s.visible !== visible) changed = true;
      s.visible = visible;
    }
    if (!changed) return;
    let count = base;
    for (const s of spans) {
      if (!s.visible) continue;
      data.set(source.subarray(s.first, s.last), count);
      count += s.last - s.first;
    }
    geometry.setDrawRange(0, count);
    index.clearUpdateRanges();
    if (count > base || first) {
      index.addUpdateRange(first ? 0 : base, first ? count : count - base);
      index.needsUpdate = true;
    }
    first = false;
  };
}

export function cityModels() {
  const fans = instances(coolerDetail), tanks = instances(tankDetail), piers = instances(pier);
  const spans = [];
  return {
    cooler: fans.add,
    tank: tanks.add,
    facade(x, y, z, width, height, depth) {
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
          piers.add(x + side * (width / 2 - .35), y, z + end * (depth / 2 + .055), 1, height, 1);
        }
      }
    },
    trim(batch, first, x, y, z, radius = 0) {
      const last = batch.indexCount;
      if (last > first) spans.push({ first, last, center: new T.Vector3(x, y, z), radius });
    },
    attach(ctx, structure) {
      const material = ctx.material({ name: 'ArcCityFittings' });
      const layers = [
        fans.build(ctx, 'Ventilation', material),
        tanks.build(ctx, 'Water tower fittings', material),
        piers.build(ctx, 'Facade piers', material),
      ].filter(Boolean);
      const previous = new T.Vector3();
      let level, updateTrim;
      ctx.tick((t, dt, camera) => {
        if (level === ctx.quality.name && previous.distanceToSquared(camera.position) < 16) return;
        level = ctx.quality.name;
        previous.copy(camera.position);
        const low = level === 'bare', high = level === 'full' || level === 'trim';
        updateTrim ??= compact(structure.geometry, spans);
        updateTrim(previous, low ? 95 : high ? 178 : 132);
        for (const update of layers) update(previous, low ? 26 : high ? 66 : 44);
      });
    },
  };
}
