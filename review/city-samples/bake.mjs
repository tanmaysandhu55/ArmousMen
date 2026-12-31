import { readFileSync,writeFileSync } from 'node:fs';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { packModel } from '../../scripts/pack-transit.mjs';
import { walker } from './courier.mjs';
import * as T from 'three';
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {this.result=await blob.arrayBuffer(); this.onloadend();}
};
async function load(buffer) {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length),'');
}
async function save(name,{root,animations}) {
  const glb=await new GLTFExporter().parseAsync(root,{binary:true,trs:true,animations});
  const packed=await packModel(Buffer.from(glb));
  const {scene}=await load(packed);
  const box=new T.Box3().setFromObject(scene,true);
  let triangles=0;
  scene.traverse(o=>{if(o.isMesh) triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
  console.log(name,packed.length,triangles,box.min.toArray(),box.max.toArray());
  writeFileSync('public/models/samples/'+name+'.glb',packed);
}
await save('courier',walker());
import { wagon } from './wagon.mjs';
await save('estate',wagon(await load(readFileSync('public/models/transit/suv.glb'))));
import { launch } from './launch.mjs';
await save('launch',launch());

import { outfit } from './outfits.mjs';
const closet = new T.Group();
// The GLB stores rigid parts in joint space. The courier GLB supplies the
// animation tracks and the unmodified style 0 geometry.
for (let style = 0; style < 8; style++) {
  for (const distant of [false, true]) {
    const sources = [outfit(style, distant)];
    if (!distant && style) sources.push(walker(style).root);
    for (const source of sources) {
      source.traverse(mesh => {
        if (!mesh.isMesh) return;
        const part = new T.Mesh(mesh.geometry, mesh.material);
        part.userData = { anchor: mesh.parent.name, style, distant };
        closet.add(part);
      });
    }
  }
}
await save('wardrobe', {root:closet, animations:[]});

import { boatGeometry } from '../../src/arcCity/boatModels.js';
for (const kind of ['cruiser', 'tug']) {
  const root = new T.Mesh(boatGeometry(kind, true),
    new T.MeshStandardMaterial({vertexColors:true, roughness:.45, metalness:.14, side:T.DoubleSide}));
  root.name = kind;
  await save(kind, {root, animations:[]});
}
