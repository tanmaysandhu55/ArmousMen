import * as T from 'three';

export const TAU = Math.PI * 2;
export const navy = 0x20304c, steel = 0x607895, brass = 0xe6ad62, ice = 0x69eaff;

export function radial(r, angle, y, z = 0) {
  return [r * Math.cos(angle), y, z + r * Math.sin(angle)];
}

// Closed or partial horizontal annulus. Match segment endpoints across layers.
export function band(batch, inner, outer, y, color, from = 0, to = TAU, n = 80, z = 0) {
  for (let i = 0; i < n; i++) {
    const a = from + (to - from) * i / n, b = from + (to - from) * (i + 1) / n;
    batch.quad(radial(inner,a,y,z), radial(inner,b,y,z), radial(outer,b,y,z), radial(outer,a,y,z), color);
  }
}

export function metal(batch) {
  const mesh = new T.Mesh(batch.geometry(), new T.MeshStandardMaterial({
    vertexColors: true, metalness: 0.58, roughness: 0.32, side: T.DoubleSide, envMapIntensity: 1.35,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

export function luminous(batch, tint = 0xffffff) {
  return new T.Mesh(batch.geometry(), new T.MeshBasicMaterial({
    vertexColors: true, color: tint, side: T.DoubleSide,
  }));
}
