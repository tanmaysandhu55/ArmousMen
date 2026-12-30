import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Weapons are authored along +Y with the origin inside the grip. Merge the
// different metals into one vertex-coloured mesh and keep a separate hot edge.
export function forgeWeapon(design) {
  const steel = [], light = [];
  const gold = '#efb55e', dark = '#393348', silver = '#d6ecff';
  const tint = new T.Color();
  function add(geometry, color) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.deleteAttribute('uv');
    if (!color) {
      light.push(geo);
      return;
    }
    const count = geo.attributes.position.count;
    const rgb = new Float32Array(count * 3);
    tint.set(color);
    for (let i = 0; i < count; i++) tint.toArray(rgb, i * 3);
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    steel.push(geo);
  }
  function band(y, h, r, color, top = r) {
    add(new T.CylinderGeometry(top, r, h, 10).translate(0, y, 0), color);
  }

  const club = design === 'Oni';
  const base = club ? -0.43 : -0.16;
  band((0.17 + base) / 2, 0.17 - base, 0.033, dark);
  for (let y = base; y < 0.14; y += 0.047) band(y, 0.012, 0.036, gold);
  band(base, 0.052, 0.05, gold, 0.039);
  band(0.156, 0.045, 0.064, gold);
  let tip, glow;
  if (club) {
    tip = new T.Vector3(0, 1.097, 0);
    glow = '#ff3213';
    band(0.27, 0.19, 0.05, dark, 0.105);
    band(0.7, 0.7, 0.101, '#575262', 0.145);
    for (let i = 0; i < 6; i++) {
      const y = 0.414 + i * 0.112, r = 0.105 + i * 0.007;
      band(y - 0.047, 0.016, r + 0.003, i % 2 ? gold : null);
      for (let j = 0; j < 8; j++) {
        const angle = (j + 0.5 * (i % 2)) * Math.PI / 4;
        add(new T.ConeGeometry(0.043, 0.074, 4).rotateZ(-Math.PI / 2)
          .translate(r + 0.019, y, 0).rotateY(angle), i % 2 ? silver : gold);
      }
    }
    band(1.038, 0.05, 0.16, gold, 0.144);
    band(1.07, 0.026, 0.122, null, 0.097);
    band(1.088, 0.018, 0.08, dark);
  } else if (design === 'Tsuru') {
    tip = new T.Vector3(-0.094, 0.92, 0);
    glow = '#55faff';
    band(0.14, 0.022, 0.103, gold);
    // Faceted, swept feathers. Each barb has a ridge and a luminous cutting edge.
    function feather(x, y, dx, dy, width) {
      const a = [x, y, 0], b = [x - width, y + dy * 0.38, 0];
      const c = [x + dx, y + dy, 0], d = [x + width, y + dy * 0.42, 0];
      function face(p, q, r, color) {
        // Wind the front and back facets in opposite directions.
        if (r[2] > 0) [p, q] = [q, p];
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute([...p, ...q, ...r], 3));
        g.computeVertexNormals();
        add(g, color);
      }
      for (const side of [-1, 1]) {
        const mid = [x, y + dy * 0.42, 0.026 * side];
        const edge = [d[0] - width * 0.31, d[1], 0.011 * side];
        face(a, b, mid, '#5482b1');
        face(b, c, mid, '#88bde1');
        face(c, edge, mid, silver);
        face(edge, d, mid, gold);
        face(c, d, edge, null);
        face(d, a, mid, silver);
      }
    }
    feather(0, 0.16, -0.094, 0.76, 0.068);
    for (let i = 0; i < 3; i++) feather(-0.024, 0.17 + 0.11 * i, -0.16, 0.21 + i * 0.047, 0.058);
  } else {
    tip = new T.Vector3(0, 0.635, 0);
    glow = '#c087ff';
    band(0.34, 0.34, 0.04, '#655099', 0.054);
    for (let i = 0; i < 4; i++) band(0.24 + 0.066 * i, 0.017, 0.056, null);
    band(0.51, 0.092, 0.066, silver, 0.097);
    add(new T.IcosahedronGeometry(0.115, 1).translate(0, 0.635, 0));
    for (let i = 0; i < 3; i++) {
      add(new T.TorusGeometry(0.126, 0.015, 5, 16).rotateY(i * Math.PI / 3).translate(0, 0.635, 0), gold);
    }
    band(0.639, 0.032, 0.145, silver);
    band(0.747, 0.034, 0.066, gold, 0.036);
  }
  const body = new T.Mesh(mergeGeometries(steel), new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.32, metalness: 0.62, side: T.DoubleSide,
  }));
  body.add(new T.Mesh(mergeGeometries(light), new T.MeshBasicMaterial({
    color: new T.Color(glow).multiplyScalar(2.2), side: T.DoubleSide,
  })));
  return { body, tip };
}
