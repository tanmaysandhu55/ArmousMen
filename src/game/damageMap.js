import { DataTexture, LinearMipmapLinearFilter, LinearFilter } from 'three';

// Linear mask in the neutral suit's XY plane. R/G = silver and dark gouges,
// B = exposed underlayer, A = hot copper. Mips keep narrow cuts stable in flight.
const W = 384, H = 576, ppm = 240;
let shared;

export function damageMap() {
  if (shared) return shared;
  const pixels = new Uint8Array(W * H * 4);
  let seed = 0xabbaf;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  function dab(x, y, radius, channel, strength) {
    for (let j = Math.floor(y - radius); j <= y + radius; j++) {
      for (let i = Math.floor(x - radius); i <= x + radius; i++) {
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const k = 4 * (j * W + i) + channel;
        const coverage = Math.min(1, radius - Math.hypot(i - x, j - y));
        pixels[k] = Math.max(pixels[k], 255 * strength * coverage);
      }
    }
  }

  // Tapered parallel scrape marks. An offset dark cut catches the bright edge.
  function scrape(x, y, angle, length, width) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    for (let i = 0; i < length; i++) {
      const r = width * Math.sin(Math.PI * i / length) ** 0.55;
      const u = x + dx * i, v = y + dy * i + Math.sin(i * 0.36) * 0.51;
      dab(u, v, r + 1.5, 1, 0.95);
      dab(u, v + 1, r + 0.64, 0, 0.48 + rand() * 0.52);
    }
  }
  for (const [x, y, a, len] of [
    [-0.5, 1.71, 0.58, 41], [0.12, 1.76, -0.69, 40], [-0.25, 1.42, 0.45, 56],
    [0.34, 1.23, 0.58, 34], [-0.23, 0.84, -1.14, 51], [0.11, 0.47, -1.06, 36],
    [-0.11, 2.18, -0.77, 30], [0.36, 1.82, -0.4, 35], [-0.48, 1.34, -1.03, 36],
  ]) {
    for (let n = 0; n < 4; n++) {
      scrape(W / 2 + x * ppm + n * 2, y * ppm - n * 4, a + rand() * 0.11, len * (1 - rand() * 0.35), n ? 0.78 : 1.9);
    }
  }

  // Scattered chips taper into speckled soot outside a fracture.
  function chips(x, y, size) {
    for (let n = 0; n < 92; n++) {
      const angle = rand() * Math.PI * 2;
      const r = size * (0.88 + rand() ** 2 * 1.19);
      const u = x + r * Math.cos(angle), v = y + r * Math.sin(angle);
      dab(u, v, 0.8 + rand() * 1.7, 1, 0.24 + rand() * 0.71);
      if (n % 4 === 0) dab(u, v + 0.75, 1.2, 0, 0.62);
    }
  }

  function rupture(cx, cy, size, tilt) {
    const x = W / 2 + cx * ppm, y = cy * ppm;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    for (let j = -size * 2; j <= size * 2; j++) {
      for (let i = -size * 2; i <= size * 2; i++) {
        const u = (i * cos + j * sin) / size, v = (j * cos - i * sin) / size;
        const angle = Math.atan2(v, u);
        const r = Math.hypot(u, v * 1.62) + 0.09 * Math.cos(7 * angle) + 0.06 * Math.sin(13 * angle) + 0.09 * rand();
        if (r > 1.65) continue;
        const k = 4 * ((Math.round(y) + j) * W + Math.round(x) + i);
        pixels[k + 1] = Math.max(pixels[k + 1], 255 * Math.min(1, (1.65 - r) * 1.66));
        if (r >= 1.12) continue;
        // Ragged silver bevel around a recessed, ribbed cavity.
        pixels[k] = r > 0.93 ? 98 + 74 * Math.sin(angle) + 65 * rand() : 0;
        pixels[k + 2] = r < 0.94 ? 236 + 19 * Math.cos(25 * u) : 0;
        if (r > 0.89) continue;
        const wire = Math.abs(v - 0.16 * Math.sin(4 * u) + 0.08);
        const braid = Math.abs(v + 0.18 * Math.cos(4 * u) - 0.21);
        if (wire < 0.092) pixels[k + 3] = (1 - wire / 0.12) * (u > 0.15 && u < 0.28 ? 0 : 255);
        if (braid < 0.07) pixels[k] = (1 - braid / 0.09) * 159;
      }
    }
    chips(x, y, size);
    for (let n = 0; n < 5; n++) {
      let angle = n * 1.26 + rand() * 0.4;
      let u = x + size * 0.74 * Math.cos(angle), v = y + size * 0.67 * Math.sin(angle);
      for (let i = 0; i < 4; i++) {
        angle += rand() * 1.5 - 0.75;
        const d = size * (0.23 + rand() * 0.33);
        scrape(u, v, angle, d, 1.29 - i * 0.27);
        u += d * Math.cos(angle);
        v += d * Math.sin(angle);
      }
    }
  }
  rupture(-0.416, 1.774, 23, -0.52);
  rupture(0.188, 1.58, 25, 0.68);
  rupture(0.44, 1.29, 15, 0.25);
  rupture(-0.177, 0.34, 14, -1.08);
  shared = new DataTexture(pixels, W, H);
  shared.name = 'Armour cuts and wire channels';
  shared.generateMipmaps = true;
  shared.minFilter = LinearMipmapLinearFilter;
  shared.magFilter = LinearFilter;
  shared.needsUpdate = true;
  return shared;
}
