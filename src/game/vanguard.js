import { finishSamurai } from './samuraiFinish.js';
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

const channels = ['primary', 'secondary', 'accent', 'glow', 'visor'];

async function decodeSkin(loader, input, name) {
  const gltf = typeof input === 'string'
    ? await loader.loadAsync(input)
    : await loader.parseAsync(input, '');
  const meshes = new Map();
  gltf.scene.traverse(mesh => {
    if (mesh.isSkinnedMesh) meshes.set(mesh.material.name, mesh);
  });
  if (meshes.size !== channels.length || channels.some(key => !meshes.has(key))) {
    throw new Error('Incomplete GLB skin for ' + name);
  }
  const surfaces = channels.map(key => meshes.get(key));
  const visor = meshes.get('visor').material;
  visor.envMapIntensity = 1.4;
  return { name, surfaces, visor, bindPose: surfaces[0].skeleton };
}

// Share the decoded meshes across the bay and player. Each rig has only one
// live skeleton and five skinned meshes, regardless of the number of designs.
export async function loadVanguard(bytes, variants = {}) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [base, ...others] = await Promise.all([
    decodeSkin(loader, bytes || import.meta.env.BASE_URL + 'models/vanguard.glb?v=vector', 'Vanguard'),
    ...Object.entries(variants).map(([name, input]) => decodeSkin(loader, input, name)),
  ]);
  const { bindPose } = base;
  const designs = new Map([[base.name, base]]);
  for (const skin of others) {
    const { bones, boneInverses } = skin.bindPose;
    if (bones.length !== bindPose.bones.length || bones.some((bone, i) =>
      bone.name !== bindPose.bones[i].name || !boneInverses[i].equals(bindPose.boneInverses[i])
    ) || skin.surfaces.some((surface, i) => !surface.bindMatrix.equals(base.surfaces[i].bindMatrix))) {
      throw new Error('Mismatched Vanguard rig for ' + skin.name);
    }
    designs.set(skin.name, skin);
  }
  const scratches = wornMetal();
  let lowDetail;
  return {
    setQuality(tier) {
      const low = tier === 'low';
      if (low === lowDetail) return;
      lowDetail = low;
      for (const { surfaces } of designs.values()) {
        for (const m of surfaces) {
          m.geometry.setDrawRange(0, low ? m.userData.baseCount : m.geometry.index.count);
        }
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
      // Restore only surface properties. Paint, glow and damage flashes
      // continue to be driven by the player's shared animated materials.
      const finishes = ['primary', 'secondary', 'accent'].map(key => {
        const material = materials[key];
        const { roughnessMap, roughness, metalness, bumpMap, bumpScale,
          envMapIntensity, onBeforeCompile, vertexColors } = material;
        return [material, { roughnessMap, roughness, metalness, bumpMap, bumpScale,
          envMapIntensity, onBeforeCompile, vertexColors }];
      });
      const model = new T.Group();
      model.name = base.name;
      for (const source of base.surfaces) {
        const material = source.material.name === 'visor' ? base.visor : materials[source.material.name];
        const skin = new T.SkinnedMesh(source.geometry, material);
        skin.name = source.name;
        skin.bind(skeleton, source.bindMatrix);
        skin.castShadow = material !== materials.glow;
        skin.userData.dynamic = true;
        skin.boundingSphere = new T.Sphere(new T.Vector3(0, 1.1, 0), 2.5);
        model.add(skin);
      }
      model.visible = false;
      rig.add(model);
      let current = base;
      return {
        model,
        select(enabled, design) {
          const next = enabled ? designs.get(design) ?? base : base;
          if (model.visible === enabled && current === next) return;
          model.visible = enabled;
          for (const [node, visible] of original) node.visible = !enabled && visible;
          if (current !== next) {
            model.name = next.name;
            next.surfaces.forEach((source, i) => {
              const mesh = model.children[i];
              mesh.geometry = source.geometry;
              mesh.name = source.name;
              mesh.boundingBox = null;
              if (channels[i] === 'visor') mesh.material = next.visor;
            });
          }
          if (next !== base) {
            finishSamurai(model, materials, next.name);
          } else {
            for (const [material, finish] of finishes) {
              Object.assign(material, finish);
              if (enabled) material.roughnessMap = scratches;
              if (current !== base) material.needsUpdate = true;
            }
            for (const mesh of model.children) mesh.receiveShadow = false;
          }
          current = next;
          rig.userData.shadowVariant = enabled ? next.name.toLowerCase() : 'standard';
        },
      };
    },
  };
}
