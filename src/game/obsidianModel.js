import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bake the facets and edge bands of each moving part into one vertex-colored mesh.
function plates(parent, material, shapes) {
  const pieces = shapes.map(([color, x, y, z, width, height, depth, taper = 1, tilt = 0, rake = 0]) => {
    const g = new THREE.CylinderGeometry(taper, 1, 2, 6, 1, false, Math.PI / 6).toNonIndexed();
    g.scale(width / 2, height / 2, depth / Math.sqrt(3));
    g.rotateX(rake);
    g.rotateZ(tilt);
    g.translate(x, y, z);
    const colors = new Float32Array(g.attributes.position.count * 3);
    const tint = new THREE.Color(color);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  const geometry = mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  return mesh;
}

export function buildObsidian(cfg) {
  const group = new THREE.Group();
  group.name = 'Obsidian';
  const black = cfg.bodyColor,
    edge = '#45495e',
    red = '#ab092d',
    steel = '#282c3a',
    glow = cfg.color;
  const hullMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    metalness: 0.52,
    roughness: 0.38,
  });
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const torso = plates(group, hullMat, [
    [black, 0, 0.2, 0, 1.24, 1.05, 0.85, 1.45],
    [steel, 0, 0.46, 0.16, 1.32, 0.55, 0.92, 1.32],
    [red, 0, -0.37, 0, 1.05, 0.13, 0.82, 1.12],
    [black, 0, -0.57, 0, 1.15, 0.35, 0.8, 1.12],
    [edge, 0, 0.78, 0, 0.67, 0.2, 0.56],
    [black, 0, 1.14, 0.04, 0.73, 0.64, 0.68, 1.08],
    [steel, 0, 1.49, 0, 0.8, 0.14, 0.62, 0.63],
    [edge, 0, 1.01, 0.32, 0.36, 0.36, 0.2, 1.65],
    [black, 0, 1.25, 0.32, 0.7, 0.18, 0.26],
    ...[-1, 1].flatMap((s) => [
      [red, s * 0.46, 0.4, 0.59, 0.78, 0.15, 0.15, 1, 0.4 * s],
      [edge, s * 0.54, 0.58, 0.49, 0.77, 0.12, 0.14, 1, 0.34 * s],
      [red, s * 0.39, 1.31, -0.13, 0.19, 0.64, 0.35, 0.22, -s * 0.2, -0.38],
      [black, s * 0.84, 0.68, -0.62, 0.43, 1.78, 0.56, 0.27, -s * 0.45, -0.62],
      [red, s * 1.06, 0.91, -0.79, 0.14, 1.25, 0.38, 0.1, -s * 0.45, -0.62],
    ]),
    ...[0, 1, 2].map((i) => [steel, 0, -0.23 + i * 0.16, 0.37, 0.75 + i * 0.07, 0.13, 0.2, 1.13]),
  ]);
  plates(torso, light, [
    [glow, 0, 0.35, 0.68, 0.37, 0.35, 0.13, 0.98, Math.PI / 4],
    ['#fff2ce', 0, 0.35, 0.75, 0.17, 0.17, 0.06, 1, Math.PI / 4],
    ...[-1, 1].map((s) => [glow, s * 0.16, 1.24, 0.461, 0.32, 0.067, 0.05, 1, s * 0.21]),
  ]);
  const arms = [],
    legs = [];
  for (const s of [-1, 1]) {
    const arm = plates(torso, hullMat, [
      [black, 0, -0.38, 0, 0.43, 0.8, 0.51, 1.35],
      [red, 0, 0.04, 0, 0.68, 0.49, 0.86, 1.15, -0.16 * s],
      [steel, 0, 0.18, 0, 0.81, 0.36, 0.95, 0.72, -0.16 * s],
      [edge, 0, -0.63, 0, 0.49, 0.12, 0.57],
      [black, 0, -1, 0.04, 0.44, 0.64, 0.55, 1.48],
      [red, 0, -0.88, 0.31, 0.3, 0.38, 0.13, 1.42],
      [steel, 0, -1.45, 0.07, 0.49, 0.38, 0.5, 1.1],
    ]);
    arm.position.set(s * 1, 0.53, 0);
    plates(arm, light, [
      [glow, 0, -1.28, 0.04, 0.49, 0.08, 0.57],
      [glow, 0, -1.65, 0.09, 0.25, 0.05, 0.21],
    ]);
    const leg = plates(torso, hullMat, [
      [steel, 0, -0.35, 0, 0.46, 0.79, 0.59, 1.32],
      [red, 0, -0.76, 0.2, 0.43, 0.27, 0.3, 1.18],
      [black, 0, -1.13, 0, 0.37, 0.74, 0.51, 1.39],
      [edge, 0, -1.51, 0.11, 0.45, 0.25, 0.76, 0.88],
    ]);
    leg.position.set(s * 0.36, -0.62, 0);
    leg.rotation.z = s * 0.16;
    const jet = plates(leg, light, [[glow, 0, -0.3, 0, 0.11, 0.6, 0.14, 3]]);
    jet.position.y = -1.63;
    arms.push(arm);
    legs.push({ leg, jet });
  }
  const warnMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.91, 1, 32),
    new THREE.MeshBasicMaterial({ color: glow, side: THREE.DoubleSide }),
  );
  warnMesh.visible = false;
  group.add(warnMesh);
  const guide = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    warnMesh.material,
  );
  guide.visible = false;
  group.add(guide);
  return { group, hullMat, warnMesh, torso, arms, legs, guide, light };
}

export function poseObsidian(e) {
  const { torso, arms, legs, warnMesh, guide, light } = e.rig;
  const { state, attack, time, duration, age, enraged } = e.brain;
  const stunned = e.stunTimer > 0;
  const charging = state === 'charge';
  const followThrough = state === 'recover' && duration - time < 0.1;
  const punching = state === 'dash' || (followThrough && attack === 'dash');
  const blocking = state === 'block';
  const t = Math.min(1, 1 - time / duration);
  const raise = charging ? Math.min(1, t * 3) : 0;
  const flare = enraged ? 1.6 : 1;
  light.color.setScalar(flare * (charging ? 1 + 2 * t : 1));
  torso.rotation.x = stunned ? 0.52 : punching ? 0.87 : charging ? -0.16 * raise : 0.08;
  torso.rotation.z = state === 'dodge' ? 0.48 * e.brain.side : 0;
  // Keep the locked attack pose and firing socket intact.
  if (e.hitFlash > 0 && (state === 'orbit' || state === 'recover')) {
    const recoil = e.hitFlash / 0.16;
    torso.rotation.z += Math.sin((1 - recoil) * 7) * recoil * 0.34;
    torso.rotation.x -= recoil * 0.24;
  }
  torso.position.y = 0.08 * Math.sin(age * 3.4);
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1;
    const arm = arms[i];
    arm.rotation.x = stunned ? 0.35 : blocking ? -1.28 : -0.12;
    arm.rotation.z = blocking ? -s * 0.64 : s * 0.17;
    if (charging) {
      if (attack === 'beam') arm.rotation.z = s * (0.17 + raise * 1.18);
      else if (i === 1) arm.rotation.x = raise * (attack === 'blast' ? -1.67 : 1.06);
    }
    if (followThrough && attack === 'blast' && i === 1) arm.rotation.x = -1.78;
    if (punching && i === 1) arm.rotation.x = -2.44;
    const { leg, jet } = legs[i];
    leg.rotation.x = punching ? 0.38 : 0.24 + s * 0.13;
    jet.scale.y = stunned ? 0.12 : punching ? 2.8 : flare * (0.77 + 0.17 * Math.sin(age * 26 + s));
  }
  warnMesh.visible = charging;
  if (charging) {
    warnMesh.position.set(attack === 'blast' ? 1 : 0, 0.38, 1.95);
    warnMesh.scale.setScalar(0.44 + (1 - t) * 1.68);
    warnMesh.material.color.set(t > 0.78 ? '#ffefb5' : e.cfg.color);
  }
  guide.visible = charging && attack === 'beam';
  e.hullMat.emissive.set(
    stunned ? '#44dcff' : e.hitFlash > 0 ? '#ffede0' : blocking ? '#5266ff' : '#ff0834',
  );
  e.hullMat.emissiveIntensity = stunned
    ? 0.95
    : e.hitFlash > 0
      ? 0.74
      : blocking
        ? 0.39
        : charging
          ? 0.14 + t * 0.52
          : enraged
            ? 0.13
            : 0.025;
}
