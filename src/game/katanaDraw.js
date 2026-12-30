import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { equipKatana } from './suitPowers.js';

const { sin, cos, PI } = Math;
const ease = T.MathUtils.smoothstep;
const down = new T.Vector3(0, -1, 0);
const reachAxis = new T.Vector3(), bend = new T.Vector3(), forearm = new T.Vector3();
const upper = new T.Quaternion(), lower = new T.Quaternion();
const local = new T.Matrix4();

// Solve the two arm links in chest space. The pole keeps the elbows outside
// the cuirass while the hands meet the grip, scabbard or floor.
export function placeFist(rig, arm, target, side, weight) {
  if (!weight) return;
  const { shoulder, elbow, hand } = arm;
  shoulder.parent.updateWorldMatrix(true, false);
  local.copy(shoulder.parent.matrixWorld).invert().multiply(rig.matrixWorld);
  reachAxis.copy(target).applyMatrix4(local).sub(shoulder.position);
  const a = -elbow.position.y, b = 0.055 - hand.position.y;
  const length = T.MathUtils.clamp(reachAxis.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
  reachAxis.normalize();
  const along = (a * a - b * b + length * length) / (2 * length);
  bend.set(0.82 * side, -1, -0.42).projectOnPlane(reachAxis).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along))).addScaledVector(reachAxis, along);
  upper.setFromUnitVectors(down, forearm.copy(bend).normalize());
  forearm.copy(reachAxis).multiplyScalar(length).sub(bend).normalize();
  lower.setFromUnitVectors(down, forearm);
  shoulder.quaternion.slerp(upper, weight);
  elbow.quaternion.slerp(lower.premultiply(upper.invert()), weight);
}

// A polished ridge, darker spine and luminous sharpened bevel on both faces.
// The blade has a constant length and its last section tapers to a kissaki.
const guard = 0.135, length = 0.87, curve = 0.052;
const steel = new T.Color('#bbdcfa'), edge = new T.Color('#fff6cc');
function bladeCurve(t) {
  return curve * t * t + 0.033 * ease(t, 0.87, 1);
}

function forgeBlade() {
  const xyz = [], colors = [], indices = [];
  const sections = 32;
  for (const face of [-1, 1]) {
    const first = xyz.length / 3;
    for (let i = 0; i <= sections; i++) {
      const t = i / sections;
      const taper = 1 - ease(t, 0.87, 1);
      const base = bladeCurve(t);
      const width = (0.047 - t * 0.011) * taper;
      const hamon = 0.67 + 0.065 * sin(42 * t);
      for (const [x, z, value, color] of [
        [-1, 0, 0.46, steel], [-0.77, 0.009, 1.16, steel],
        [-0.24, 0.015, 0.61, steel], [hamon, 0.006, 1.24, steel],
        [hamon + 0.03, 0.005, 1.9, edge], [1, 0, 2.35, edge],
      ]) {
        xyz.push(base + x * width, guard + t * length, face * z * taper);
        colors.push(color.r * value, color.g * value, color.b * value);
      }
      if (!i) continue;
      for (let k = 0; k < 5; k++) {
        const j = first + (i - 1) * 6 + k;
        if (face > 0) indices.push(j, j+1, j+6, j+1, j+7, j+6);
        else indices.push(j, j+6, j+1, j+1, j+6, j+7);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // A minimum light level keeps the edge readable against dark skyline reflections.
  return new T.Mesh(geo, new T.MeshStandardMaterial({
    vertexColors: true, metalness: 0.56, roughness: 0.23,
    emissive: '#54779a', emissiveIntensity: 0.58,
  }));
}

function fitting(radius, height, y, depth = 1) {
  return new T.CylinderGeometry(radius, radius, height, 12).scale(1, 1, depth).translate(0, y, 0);
}

function makeMounts(display, saya) {
  const gold = new T.MeshStandardMaterial({ color: '#ffbf4c', metalness: 0.69, roughness: 0.29, emissive: '#683004' });
  const lacquer = new T.MeshStandardMaterial({ color: '#6b101d', metalness: 0.34, roughness: 0.24 });
  const fittings = [fitting(0.098, 0.023, 0.12, 0.76), fitting(0.05, 0.047, 0.156, 0.47),
    fitting(0.036, 0.028, -0.223)];
  const wrap = [fitting(0.027, 0.324, -0.05)];
  for (let i = 0; i < 9; i++) {
    const y = -0.191 + i * 0.035;
    fittings.push(fitting(0.028, 0.015, y));
    for (const sign of [-1, 1]) wrap.push(fitting(0.031, 0.009, 0).rotateZ(sign * 0.47).translate(0, y, 0));
  }
  display.add(forgeBlade(), new T.Mesh(mergeGeometries(fittings), gold),
    new T.Mesh(mergeGeometries(wrap), lacquer));
  const scabbard = new T.CylinderGeometry(0.049, 0.061, length, 12, 24).translate(0, length / 2, 0);
  const points = scabbard.attributes.position;
  for (let i = 0; i < points.count; i++) {
    points.setX(i, points.getX(i) + curve * (points.getY(i) / length) ** 2);
  }
  scabbard.computeVertexNormals();
  const bands = [fitting(0.065, 0.037, 0), fitting(0.064, 0.013, 0.075),
    fitting(0.061, 0.04, 0.29).translate(0.006, 0, 0), fitting(0.052, 0.06, length).translate(curve, 0, 0)];
  saya.add(new T.Mesh(scabbard, lacquer), new T.Mesh(mergeGeometries(bands), gold));
}

const sheathed = PI + 0.39;
const axis = new T.Vector3(), cross = new T.Vector3();
const start = new T.Vector3(), leftGrip = new T.Vector3();
export const CUT_START = 0.61, CUT_END = 0.74;

// Sample the exact same rigid blade curve for the hand pose and the trailing arc.
function drawAmount(t) {
  return ease(t, 0.47, CUT_START) * (1 - ease(t, 0.89, 0.97));
}

function swordPath(t, hilt) {
  const draw = drawAmount(t);
  const swing = ease(t, CUT_START, CUT_END) * (1 - ease(t, 0.815, 0.89));
  const enter = 1 - ease(t, 0.24, 0.415) + ease(t, 0.97, 1);
  axis.set(cos(sheathed), sin(sheathed), 0);
  cross.set(axis.y, -axis.x, 0);
  start.set(-0.012 + enter * 0.15, 1.285 + enter * 0.19, 0.415 - enter * 0.6);
  hilt.copy(start).addScaledVector(axis, -0.63 * draw)
    .addScaledVector(cross, curve * draw * draw);
  hilt.x -= 0.145 * swing;
  hilt.y += 0.16 * sin(PI * swing) - 0.14 * swing;
  hilt.z += 0.18 * swing;
  return sheathed + 0.115 * draw - 3.23 * swing;
}

export function bladePoint(t, fraction, out) {
  const angle = swordPath(t, out);
  const u = guard + length * fraction;
  const v = bladeCurve(fraction);
  out.x += u * cos(angle) + v * sin(angle);
  out.y += u * sin(angle) - v * cos(angle);
  return out;
}

export function createDraw(player) {
  if (player.katanaRig) return player.katanaRig;
  equipKatana(player);
  const { rig, parts: {armR, armL} } = player;
  const sword = armR.katana;
  const combatParts = sword.children.slice();
  const display = new T.Group(), saya = new T.Group();
  display.name = 'Ceremonial katana';
  saya.name = 'Lacquered saya';
  makeMounts(display, saya);
  // Stow the hilt at the mouth of the scabbard while the hand is free.
  // These two fittings share the drawn sword's materials and buffers.
  const handle = new T.Group();
  handle.add(display.children[1].clone(), display.children[2].clone());
  handle.position.y = -guard;
  handle.visible = false;
  const finishes = new Set([...display.children, ...saya.children].map(mesh => mesh.material));
  saya.add(handle);
  display.visible = saya.visible = false;
  display.matrixAutoUpdate = false;
  sword.add(display);
  rig.add(saya);
  const hilt = new T.Vector3();
  const transform = new T.Matrix4();
  const grip = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const orientation = new T.Quaternion();
  function opacityFor(value) {
    for (const material of finishes) {
      material.opacity = value;
      if (material.transparent !== (value < 1)) {
        material.transparent = value < 1;
        material.needsUpdate = true;
      }
    }
  }
  return player.katanaRig = {
    saya, display,
    reset() {
      handle.visible = false;
      saya.rotation.set(0, 0, 0);
      display.visible = saya.visible = sword.visible = false;
      for (const mesh of combatParts) mesh.visible = true;
    },
    field(mouth, direction, blade) {
      opacityFor(1);
      saya.visible = true;
      saya.position.copy(mouth);
      saya.quaternion.setFromUnitVectors(up, direction);
      handle.visible = !blade;
      display.visible = sword.visible = Boolean(blade);
      for (const mesh of combatParts) mesh.visible = false;
      if (!blade) return;
      // Use the IK result as the actual grip, even at the reach limit.
      armR.hand.localToWorld(grip.set(0, -0.055, 0));
      rig.worldToLocal(grip);
      orientation.setFromUnitVectors(up, blade);
      transform.makeRotationFromQuaternion(orientation).setPosition(grip);
      sword.updateWorldMatrix(true, false);
      display.matrix.copy(sword.matrixWorld).invert().multiply(rig.matrixWorld).multiply(transform);
      display.matrixWorldNeedsUpdate = true;
    },
    tip(out) {
      return display.localToWorld(out.set(bladeCurve(1), guard + length, 0));
    },
    pose(t) {
      if (t < 0.24 || t >= 0.998) return;
      const opacity = ease(t, 0.24, 0.35) * (1 - ease(t, 0.97, 0.998));
      opacityFor(opacity);
      const angle = swordPath(t, hilt);
      const draw = drawAmount(t);
      const hold = ease(t, 0.32, 0.47) * (1 - ease(t, 0.965, 1));
      saya.position.copy(start).addScaledVector(axis, guard + 0.055 + draw * 0.315);
      saya.rotation.z = sheathed - PI / 2;
      leftGrip.copy(saya.position).addScaledVector(axis, 0.112);
      placeFist(rig, armL, leftGrip, -1, hold);
      placeFist(rig, armR, hilt, 1, hold);
      display.visible = saya.visible = sword.visible = true;
      for (const mesh of combatParts) mesh.visible = false;
      // Follow the sheath before hand contact, then the authored grip path.
      sword.updateWorldMatrix(true, false);
      transform.makeRotationZ(angle - PI / 2).setPosition(hilt);
      display.matrix.copy(sword.matrixWorld).invert().multiply(rig.matrixWorld).multiply(transform);
      display.matrixWorldNeedsUpdate = true;
    },
  };
}
