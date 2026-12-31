import { SIGNAL_AVENUES, SIGNAL_STREETS } from './layout.js';
export const fleet = ['sedan', 'taxi', 'suv', 'bus', 'police', 'truck', 'ambulance'];
export const sizes = [4.8, 4.8, 5.1, 9.5, 4.8, 7, 7];
export const signal = (time, vertical) => {
  const phase = (time + (vertical ? 10 : 0)) % 20;
  return phase < 7 ? 2 : phase < 9 ? 1 : 0;
};
const mod = (x, n) => ((x % n) + n) % n;
// Right-hand circuits occupy distinct lanes. Rounded corners are measured in metres.
export function circuit(left, top, right, bottom, reverse = false) {
  const offset = reverse ? -3.4 : 3.4;
  left += offset;
  top += offset;
  right -= offset;
  bottom -= offset;
  const r = reverse ? 13 : 6.2,
    w = right - left - 2 * r,
    h = bottom - top - 2 * r;
  const parts = [],
    stops = [];
  let length = 0;
  for (const [x, z, a, len] of [
    [left + r, top, 0, w],
    [right, top + r, Math.PI / 2, h],
    [right - r, bottom, Math.PI, w],
    [left, bottom - r, -Math.PI / 2, h],
  ]) {
    const dx = Math.cos(a),
      dz = Math.sin(a),
      vertical = Math.abs(dz) > 0.5;
    for (const pos of vertical ? SIGNAL_STREETS.map((s) => s.z) : SIGNAL_AVENUES) {
      const d = vertical ? (pos - z) * dz : (pos - x) * dx;
      const margin = vertical && pos === 14 ? 15 : 10;
      if (reverse ? d < len && d >= -18 : d > 0 && d < len + 18)
        stops.push({ d: reverse ? -length - d - margin : length + d - margin, vertical });
    }
    parts.push({ start: length, x, z, a, len });
    length += len + (Math.PI * r) / 2;
  }
  function sample(d, out) {
    const u = mod(reverse ? -d : d, length);
    const p = parts.findLast((v) => v.start <= u);
    const straight = Math.min(u - p.start, p.len),
      turn = (u - p.start - straight) / r,
      a = p.a + turn;
    out.x = p.x + straight * Math.cos(p.a) + r * (Math.sin(a) - Math.sin(p.a));
    out.z = p.z + straight * Math.sin(p.a) - r * (Math.cos(a) - Math.cos(p.a));
    out.heading = a + (reverse ? Math.PI : 0);
    out.steer = turn > 0 ? (reverse ? 0.29 : -0.4) : 0;
    out.toTurn = turn > 0 ? 0 : reverse ? straight : p.len - straight;
    return out;
  }

  return { length, sample, stops };
}
export function traffic(level) {
  const cars = [];
  const paths = [
    circuit(-168, -182, 168, 126),
    circuit(-52, -68, 52, 72),
    circuit(-52, -68, 52, 72, true),
    circuit(-168, -182, 168, 126, true),
  ];
  const districts = [
    circuit(226, -182, 342, 126),
    circuit(-328, -182, -214, 126),
    circuit(-214, -334, 342, -270, true),
  ];
  const spacing = [94, 55, 35][level];
  for (const path of paths.concat(districts)) {
    // Less traffic on the outskirts, with the downtown headways unchanged.
    const n = Math.round(path.length / (districts.includes(path) ? spacing * 1.5 : spacing)),
      base = cars.length;
    for (let i = 0; i < n; i++) {
      const kind = (i + base) % fleet.length;
      const car = {
        path,
        kind,
        size: sizes[kind],
        d: ((i + 0.5) * path.length) / n,
        v: 8,
        spin: 0,
        wait: 0,
        lead: base + ((i + 1) % n),
      };
      cars.push(path.sample(car.d, car));
    }
  }
  return cars;
}
// Dimensions in vehicle-local space, including the road surface offset.
export const widths = [1.9, 1.9, 2.06, 2.5, 1.9, 2.32, 2.32];
export const roofs = [1.52, 1.72, 1.89, 3.42, 1.72, 3.21, 2.92];
function playerGap(c, feet, radius) {
  if (!feet || feet.y > roofs[c.kind] + 0.18 || feet.y < -3) return Infinity;
  const dx = feet.x - c.x,
    dz = feet.z - c.z;
  if (dx * dx + dz * dz > 900) return Infinity;
  const cos = Math.cos(c.heading),
    sin = Math.sin(c.heading);
  const ahead = cos * dx + sin * dz;
  const lateral = Math.abs(cos * dz - sin * dx);
  // Include a margin for the outer corners sweeping round a bend.
  const margin = c.steer || c.toTurn < 5 ? 0.83 : 0.27;
  if (ahead < -c.size / 2 - radius || lateral > widths[c.kind] / 2 + radius + margin) return Infinity;
  return ahead - c.size / 2 - radius - 0.65;
}
export function drive(cars, dt, t, feet, radius = 0.56) {
  for (const c of cars) {
    const { path } = c,
      front = cars[c.lead];
    let gap = mod(front.d - c.d, path.length) - (front.size + c.size) / 2 - 2;
    gap = Math.min(gap, playerGap(c, feet, radius));
    for (const s of path.stops) {
      const d = mod(s.d - c.d, path.length) - c.size / 2;
      const light = signal(t, s.vertical);
      if (d >= -0.01 && (!light || (light === 1 && d > c.v * 0.55))) gap = Math.min(gap, d);
    }
    c.wait = Math.max(0, c.wait - dt);
    const limit = Math.min(
      c.size > 6 ? 11 : 14,
      Math.sqrt(25 + 7 * c.toTurn),
      Math.sqrt(9 * Math.max(0, gap)),
    );
    const v =
      c.wait || gap < 0.0001
        ? 0
        : Math.min(c.v + dt * 2.8, Math.max(c.v - dt * 6, limit), Math.max(0, gap) / dt);
    c.braking = v < c.v - 0.001 || v < 0.1;
    c.v = v;
  }
  for (const c of cars) {
    c.d = (c.d + c.v * dt) % c.path.length;
    c.spin = (c.spin - (c.v * dt) / (c.kind === 2 ? 0.395 : c.size > 6 ? 0.46 : 0.345)) % (2 * Math.PI);
    c.path.sample(c.d, c);
  }
}
// Measured in the coach GLB's local coordinates, in metres.
export const coach = { kind: 7, railHeight: 10.42, spacing: 12.6, halfLength: 5.85,
  halfWidth: 1.65, undercarriage: 0.22, height: 3.566 };
export function railZ(x) {
  const q = Math.min(1, Math.abs(x) / 90);
  return -68 + 1.35 * Math.sin(Math.PI * q) ** 2;
}
export const service = () => ({ x: -131, v: 0, dir: 1, dwell: 4, door: 0 });
export function trainStep(m, dt) {
  m.depart = false;
  if (m.dwell > 0) {
    m.dwell = Math.max(0, m.dwell - dt);
    m.door = Math.min(1, m.dwell, 4 - m.dwell);
    m.depart = m.dwell === 0;
    return;
  }
  const gap = 131 - m.dir * m.x;
  m.v = Math.min(23, m.v + dt * 3.1, Math.sqrt(7 * gap));
  m.x += m.dir * Math.min(gap, dt * m.v);
  if (gap <= dt * m.v + 0.001) {
    m.x = 131 * m.dir;
    m.v = 0;
    m.dir *= -1;
    m.dwell = 4;
  }
}

// Park on the quieter north/south side streets, away from crosswalks.
export function curbParking() {
  const parked = [];
  for (const avenue of [-110, 110]) {
    for (const [i, z] of [-158, -148, -98, -90, -37, -27, 42, 51, 94, 103].entries()) {
      const side = i % 4 < 2 ? 1 : -1;
      const kind = [0, 2, 1, 0, 4, 2, 0, 1, 2, 0][i];
      parked.push({
        x: avenue + side * 6.27,
        z,
        kind,
        size: sizes[kind],
        heading: (-side * Math.PI) / 2,
        spin: 0,
        steer: 0,
        parked: true,
      });
    }
  }
  return parked;
}
