// Offline only. Run from project root with node scripts/samurai/bake.mjs
import * as T from 'three';
import { tailor } from './tailor.mjs';
import { bakeContact } from './contact.mjs';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ARMOR_PRESETS } from '../../src/game/armors.js';
import { buildSculptedSuitRig } from '../../src/game/suitModel.js';
import { vanguardJoints } from '../../src/game/vanguardJoints.js';
import { packModel } from '../pack-transit.mjs';
import { forge } from '../vanguard-geometry.mjs';
import { sculpt, palettes } from './designs.mjs';

mkdirSync('out',{recursive:true});
const preset=ARMOR_PRESETS.find(p=>p.id==='mk4-vanguard');
const {rig,parts}=buildSculptedSuitRig(preset.colors,preset.frame,false);
rig.scale.setScalar(1);
rig.updateMatrixWorld(true);
const targets=vanguardJoints(parts);
const names=Object.keys(targets);
const glow='glow',glass='visor',dark='accent';
const channels=['primary','secondary',dark,glow,glass];
for (const [id,colors] of Object.entries(palettes)) {
  const tools=forge(names,channels);
  sculpt(id,tools);
  const {geometry}=tools;
  // Build a real glTF skin. Preserve rest transforms even across intermediate
  // groups such as the shared shoulder-pod carrier.
  const model=new T.Group();
  model.name=id;
  const bones=new Map();
  for (const [name,node] of Object.entries(targets)) {
    const bone=new T.Bone();
    bone.name=name;
    let ancestor=node.parent;
    while (ancestor!==rig && !bones.has(ancestor)) ancestor=ancestor.parent;
    const local=new T.Matrix4().copy(ancestor.matrixWorld).invert().multiply(node.matrixWorld);
    local.decompose(bone.position,bone.quaternion,bone.scale);
    (bones.get(ancestor)??model).add(bone);
    bones.set(node,bone);
  }
  model.updateMatrixWorld(true);
  const skeleton=new T.Skeleton([...bones.values()]);
  for (const name of channels) {
    const {geometry:geo,baseCount}=geometry(name);
    tailor(geo,names,id);
    const normals=geo.attributes.normal;
    for(let i=0;i<normals.count;i++){
      const length=Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i));
      if(!Number.isFinite(length)||Math.abs(1-length)>.0005) throw new Error(id+' invalid '+name+' normal at vertex '+i);
    }
    const luminous=name===glow;
    const material=new T.MeshStandardMaterial({
      color:colors[name]??0x101624,
      emissive:luminous?colors.glow:0,
      metalness:luminous ? .08 : name===glass ? .68 : name===dark ? .32 : .83,
      roughness:luminous ? .14 : name===glass ? .12 : name===dark ? .55 : .32,
    });
    material.name=name;
    const mesh=new T.SkinnedMesh(geo,material);
    mesh.name=id+'_'+name;
    mesh.userData.baseCount=baseCount;
    mesh.bind(skeleton);
    model.add(mesh);
    console.log(name,baseCount/3,'base triangles,',geo.index.count/3,'full');
  }
  bakeContact(model.children.filter(m=>m.isSkinnedMesh));
  globalThis.FileReader=class {
    async readAsArrayBuffer(blob) {
      this.result=await blob.arrayBuffer();
      this.onloadend();
    }
  };
  const result=await new GLTFExporter().parseAsync(model,{binary:true,trs:true});
  const packed=await packModel(Buffer.from(result));
  writeFileSync('out/'+id+'.glb',packed);
  console.log(id,names.length,'joints,',packed.length,'bytes');
}
