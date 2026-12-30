import { cuePlate, movePlate, sequenceKey, SEQUENCES } from './assemblySequences.js';
import { Bone, MathUtils, Skeleton, Vector3 } from 'three';
import { vanguardJoints } from './vanguardJoints.js';

export const ASSEMBLY_TIME = 1.4;

// Travel from each joint in local metres.
const paths = {
  foot: [0.48, 0.1, 0.48], ankle: [0.58, 0.14, -0.25],
  knee: [0.63, 0.05, 0.39], thigh: [0.7, 0.14, -0.18],
  pelvis: [0, 0.12, 0.54], hip: [0.76, 0.1, -0.3],
  spine: [0, 0.3, -0.6], chest: [0, 0.24, 0.7],
  flap: [0.68, 0.36, -0.5], nozzle: [0.5, 0.12, -0.68],
  shoulder: [0.67, 0.36, -0.16], pod: [0.56, 0.51, -0.22],
  lid: [0.56, 0.51, -0.22], elbow: [0.55, 0.12, 0.46],
  hand: [0.57, -0.15, 0.42], helmet: [0, 0.53, -0.21],
  visor: [0, 0.18, 0.62], eye: [0, 0.18, 0.62],
};

function track(node, name, trim = false) {
  const part = name.replace(/[LR]$/, '');
  const [x, y, z] = paths[part];
  const side = name.endsWith('L') ? -1 : name.endsWith('R') ? 1 : 0;
  return {
    node, rest: node.position.clone(), offset: new Vector3(x * side, y, z),
    part, side, trim,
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
  let key;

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
    for (const t of active) movePlate(t, key, progress);
    const { lock } = SEQUENCES[key];
    const closure = MathUtils.smoothstep(progress, lock - 0.16, lock);
    parts.faceplatePivot.rotation.x = -0.68 * (1 - closure);
    materials.glow.emissiveIntensity = 0.24 + 2.01 * closure
      + 2.1 * Math.sin(Math.PI * MathUtils.smoothstep(progress, lock - 0.035, lock + 0.09));
  }

  return {
    begin(armor) {
      finish();
      key = sequenceKey(armor);
      active = model?.visible ? skin : legacy;
      if (active === skin) {
        skin.forEach((t, i) => frame.bones[i].add(t.node));
        for (const mesh of plates) mesh.skeleton = flying;
      }
      for (const t of active) cuePlate(t, key);
      sample(0);
      return SEQUENCES[key];
    },
    sample, finish,
  };
}
