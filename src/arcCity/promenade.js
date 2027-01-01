import { cafe, planting } from './terrace.js';
import { tileUV } from './atlas.js';
import { matStyle, glowStyle } from './palette.js';

// Use the same static batches and sign atlas as the surrounding buildings.
export function buildPromenade(ctx, batches) {
  const { structure, neon, signs } = batches;
  const iron = matStyle(0x29344a, 'iron'),
    brass = matStyle(0xbd8950, 'iron');
  const oak = matStyle(0x9a5840, 'wood'),
    cream = matStyle(0xffe0aa, 'stone');
  const amber = glowStyle(0xffc67b, 1.68),
    jade = glowStyle(0x61e0db, 1.3);
  function stall(x, y, z, blue) {
    const canopy = matStyle(blue ? 0x167078 : 0xae3749, 'stone');
    structure.box(x, y + 0.52, z, 4.4, 1.04, 2.15, oak);
    structure.box(x, y + 1.08, z, 4.65, 0.12, 2.43, brass);
    structure.box(x, y + 1.92, z - 0.99, 4.38, 1.75, 0.15, iron);
    for (const dx of [-2.1, 2.1])
      structure.rod([x + dx, y, z + 0.95], [x + dx, y + 2.92, z + 0.95], 0.079, brass, 6);
    for (let i = -5; i <= 5; i++) {
      const fabric = i % 2 ? cream : canopy;
      const a = x + i * 0.45;
      structure.beam([a, y + 3.23, z - 1.23], [a, y + 2.79, z + 1.38], 0.454, 0.14, fabric);
      structure.box(a, y + 2.68, z + 1.38, 0.45, 0.22, 0.14, fabric);
    }
    for (let i = -2; i <= 2; i++) {
      const a = x + i * 0.72;
      structure.box(a, y + 1.23, z + 0.64, 0.66, 0.16, 0.58, oak);
      for (const dx of [-0.16, 0.14])
        structure.sphere(a + dx, y + 1.4, z + 0.63, 0.13, 0.14, 0.14, i % 2 ? canopy : cream, 6, 4);
    }
    neon.box(x, y + 2.59, z + 0.85, 4.15, 0.075, 0.09, amber);
    neon.box(x, y + 0.89, z + 1.09, 4.3, 0.055, 0.045, blue ? jade : amber);
    signs.quad(
      [x - 1.7, y + 1.42, z - 0.89],
      [x + 1.7, y + 1.42, z - 0.89],
      [x + 1.7, y + 2.69, z - 0.89],
      [x - 1.7, y + 2.69, z - 0.89],
      glowStyle(0xffffff, 1.22),
      tileUV(2, 0, 4, 2),
    );
    ctx.solid(x, y + 1.51, z, 4.46, 3.02, 2.28, { tag: 'building', grip: true, roof: true });
    ctx.contact(x, y + 0.02, z, 3, 1.8, 0.47);
    ctx.light(x, y + 2, z + 1.32, 7, 0xffb068, 0.68);
  }
  function lights(x, z, dx, dz, y, startPost = true) {
    const point = (t) => [x + t * dx, y + 5.55 - 1.13 * Math.sin(t * Math.PI), z + t * dz];
    for (const f of [0, 1]) {
      if (!f && !startPost) continue;
      const p = point(f);
      structure.rod([p[0], y, p[2]], p, 0.089, iron, 6, 0.058);
      structure.rod([p[0], y, p[2]], [p[0], y + 0.42, p[2]], 0.176, brass, 8);
    }
    for (let i = 1; i <= 12; i++) {
      const b = point(i / 12);
      structure.beam(point((i - 1) / 12), b, 0.029, 0.029, iron);
      if (i < 12) {
        structure.rod(b, [b[0], b[1] - 0.18, b[2]], 0.028, brass, 5);
        if (dz) {
          structure.rod([b[0], b[1]-0.15, b[2]], [b[0], b[1]-0.21, b[2]], 0.043, brass, 6, 0.085);
          neon.sphere(b[0], b[1]-0.276, b[2], 0.074, 0.098, 0.074, glowStyle(0xffce86,1.1),6,4);
        } else {
          neon.sphere(b[0], b[1]-0.28, b[2], 0.115,0.155,0.115,i % 4 ? amber : jade,6,4);
        }
      }
    }
  }
  for (const s of [-1, 1]) {
    cafe(ctx, batches, s);
    lights(s * 16, -17, 0, 21, 0.35);
    lights(s * 16, 4, 0, 18, 0.35, false);
    for (const z of [-14, 7, 21]) planting(ctx, batches, s * 23, z);
  }
  for (const x of [-140, -76, -12, 52, 116]) {
    stall(x, 0.22, 134.83, x % 3 === 0);
    lights(x - 10, 140, 24, 0, 0.22);
    for (let i = 0; i < 3; i++) {
      const bx = x + 5 + 3.3 * i;
      structure.box(bx, 0.71, 139, 2.44, 0.14, 0.61, oak);
      for (const dx of [-0.91, 0.91]) structure.box(bx + dx, 0.46, 139, 0.109, 0.49, 0.54, iron);
      ctx.solid(bx, 0.5, 139, 2.44, 0.56, 0.61, { tag: 'building', grip: true, roof: true });
    }
  }
}
