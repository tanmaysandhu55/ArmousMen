import { Bone, MathUtils, Skeleton, Vector3 } from 'three';
import { vanguardJoints } from './vanguardJoints.js';

export const ASSEMBLY_TIME = 1.4;

// Start fraction and travel from the joint in local metres, boots to visor.
const paths = {
  foot: [0, 0.48, 0.1, 0.48], ankle: [0.04, 0.58, 0.14, -0.25],
  knee: [0.09, 0.63, 0.05, 0.39], thigh: [0.14, 0.7, 0.14, -0.18],
  pelvis: [0.2, 0, 0.12, 0.54], hip: [0.26, 0.76, 0.1, -0.3],
  spine: [0.23, 0, 0.3, -0.6], chest: [0.32, 0, 0.24, 0.7],
  flap: [0.34, 0.68, 0.36, -0.5], nozzle: [0.28, 0.5, 0.12, -0.68],
  shoulder: [0.41, 0.67, 0.36, -0.16], pod: [0.38, 0.56, 0.51, -0.22],
  lid: [0.45, 0.56, 0.51, -0.22], elbow: [0.46, 0.55, 0.12, 0.46],
  hand: [0.5, 0.57, -0.15, 0.42], helmet: [0.55, 0, 0.53, -0.21],
  visor: [0.69, 0, 0.18, 0.62], eye: [0.69, 0, 0.18, 0.62],
};

function track(node, name, trim = false) {
  const [start, x, y, z] = paths[name.replace(/[LR]$/, '')];
  const side = name.endsWith('L') ? -1 : 1;
  return {
    node, rest: node.position.clone(), offset: new Vector3(x * side, y, z),
    start: start + (x && side > 0 ? 0.025 : 0) + (trim ? 0.03 : 0),
  };
}

export function createPlateAssembly(parts, materials, model) {
  const joints = vanguardJoints(parts);
  const legacy = [];
  // Keep the frame and control pivots at full size. Move only their outer shells.
  for (const [name, joint] of Object.entries(joints)) {
    for (const mesh of joint.children) {
      const visorLight = mesh === parts.eyeL || mesh === parts.eyeR;
      if (mesh.isMesh && (mesh.material === materials.primary || mesh.material === materials.secondary || visorLight)) {
        legacy.push(track(mesh, name, mesh.material === materials.secondary || visorLight));
      }
    }
  }

  // All five GLBs share rigid weights. A temporary set of offset bones lets
  // their plates travel independently of the underlying dark frame.
  const frame = model?.children[0].skeleton;
  const plates = model?.children.filter(mesh => mesh.material !== materials.accent);
  const skin = Object.keys(joints).map(name => track(new Bone(), name));
  const flying = frame && new Skeleton(skin.map(t => t.node), frame.boneInverses);
  let active = null;

  function finish() {
    if (!active) return;
    if (active === skin) {
      for (const mesh of plates) mesh.skeleton = frame;
      for (const t of skin) t.node.removeFromParent();
    } else {
      for (const t of legacy) t.node.position.copy(t.rest);
    }
    parts.faceplatePivot.rotation.x = 0;
    materials.glow.emissiveIntensity = 2.25;
    active = null;
  }

  function sample(progress) {
    if (!active) return;
    if (progress >= 1) return finish();
    for (const t of active) {
      const u = MathUtils.clamp((progress - t.start) / 0.25, 0, 1);
      const distance = 1 - MathUtils.smoothstep(u, 0, 0.85)
        - 0.026 * Math.sin(Math.PI * MathUtils.smoothstep(u, 0.85, 1));
      t.node.position.copy(t.rest).addScaledVector(t.offset, distance);
      t.node.position.y += 0.09 * Math.sin(Math.PI * u);
    }
    parts.faceplatePivot.rotation.x = -0.68 * (1 - MathUtils.smoothstep(progress, 0.76, 0.94));
    const ignition = MathUtils.smoothstep(progress, 0.67, 0.93);
    materials.glow.emissiveIntensity = 0.24 + ignition * 2.01
      + 1.6 * Math.sin(Math.PI * MathUtils.smoothstep(progress, 0.87, 1));
  }

  return {
    begin() {
      finish();
      active = model?.visible ? skin : legacy;
      if (active === skin) {
        skin.forEach((t, i) => frame.bones[i].add(t.node));
        for (const mesh of plates) mesh.skeleton = flying;
      }
      sample(0);
    },
    sample, finish,
  };
}
