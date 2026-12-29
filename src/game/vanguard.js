import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { vanguardJoints } from './vanguardJoints.js';

// A single linear, mipmapped mask for directional brushing and fine scoring.
// Keep this local to Vanguard so the other suits retain their original finish.
function wornMetal() {
  const size = 256;
  const data = new Uint8Array(size * size * 2);
  let seed = 371;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    const grain = 190 + 22 * noise() + 9 * Math.sin(y * 0.15);
    for (let x = 0; x < size; x++) data[2 * (size * y + x) + 1] = grain + 14 * noise();
  }
  for (let i = 0; i < 110; i++) {
    const x = size * noise(), y = size * noise();
    const angle = (noise() - 0.5) * (i % 5 ? 0.68 : 3);
    const length = 4 + 40 * noise() ** 3;
    for (let t = 0; t < length; t++) {
      const u = Math.floor(x + Math.cos(angle) * t) & 255;
      const v = Math.floor(y + Math.sin(angle) * t) & 255;
      data[2 * (size * v + u) + 1] = i % 3 ? 250 : 94;
    }
  }
  const texture = new T.DataTexture(data, size, size, T.RGFormat);
  texture.name = 'Vanguard scored metal';
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function legacyPlates(parts) {
  const effects = new Set([parts.orbitalRingGroup, parts.nanoWings, parts.crest]);
  for (const jet of Object.values(parts.microJets ?? {})) effects.add(jet.grp);
  for (const side of ['L', 'R']) {
    const arm = parts['arm' + side], leg = parts['leg' + side];
    for (const effect of [arm.blade, arm.palmFlame, arm.palmOrb, leg.bootFlame, leg.bootOrb]) {
      effects.add(effect);
    }
  }
  const plates = [];
  function collect(node) {
    if (effects.has(node)) return;
    if (node.isMesh) plates.push([node, node.visible]);
    for (const child of node.children) collect(child);
  }
  collect(parts.pelvisPivot);
  return plates;
}

// One decoded asset supplies both the worn suit and its display bay. They
// share immutable bind data and vertex buffers, but animate independently.
export async function loadVanguard(bytes) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = bytes ? await loader.parseAsync(bytes, '') :
    await loader.loadAsync(import.meta.env.BASE_URL + 'models/vanguard.glb?v=vector');
  const surfaces = [];
  gltf.scene.traverse((mesh) => {
    if (mesh.isSkinnedMesh) surfaces.push(mesh);
  });
  const names = new Set(surfaces.map((mesh) => mesh.material.name));
  const required = ['primary', 'secondary', 'accent', 'glow', 'visor'];
  if (surfaces.length !== required.length || required.some((key) => !names.has(key))) {
    throw new Error('Incomplete Vector GLB skin');
  }
  const bindPose = surfaces[0].skeleton;
  const scratches = wornMetal();
  // The tinted optical coating stays smooth and independent of custom paint.
  const visor = surfaces.find((m) => m.material.name === 'visor').material;
  visor.envMapIntensity = 1.4;
  let lowDetail;
  return {
    setQuality(tier) {
      const low = tier === 'low';
      if (low === lowDetail) return;
      lowDetail = low;
      for (const m of surfaces) {
        m.geometry.setDrawRange(0, low ? m.userData.baseCount : m.geometry.index.count);
      }
    },
    attach({ rig, parts, materials }) {
      const targets = vanguardJoints(parts);
      const joints = bindPose.bones.map(({ name }) => {
        if (!targets[name]) throw new Error('Unknown Vanguard joint ' + name);
        return targets[name];
      });
      const skeleton = new T.Skeleton(joints, bindPose.boneInverses);
      const original = legacyPlates(parts);
      const finish = materials.primary.roughnessMap;
      const model = new T.Group();
      model.name = 'Vanguard';
      for (const source of surfaces) {
        const material = source.material.name === 'visor' ? visor : materials[source.material.name];
        const skin = new T.SkinnedMesh(source.geometry, material);
        skin.name = source.name;
        skin.bind(skeleton, source.bindMatrix);
        skin.castShadow = material !== materials.glow;
        skin.userData.dynamic = true;
        // Conservative bounds cover flight and assembly without CPU skinning.
        skin.boundingSphere = new T.Sphere(new T.Vector3(0, 1.1, 0), 2.5);
        model.add(skin);
      }
      model.visible = false;
      rig.add(model);
      return {
        model,
        select(enabled) {
          if (model.visible === enabled) return;
          model.visible = enabled;
          for (const [node, visible] of original) node.visible = !enabled && visible;
          for (const key of ['primary', 'secondary', 'accent']) {
            materials[key].roughnessMap = enabled ? scratches : finish;
          }
          rig.userData.shadowVariant = enabled ? 'vanguard' : 'standard';
        },
      };
    },
  };
}
