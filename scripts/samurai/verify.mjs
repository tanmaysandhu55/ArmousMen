import {readFileSync as read} from 'node:fs';
import {createPreview} from './poses.mjs';
import assert from 'node:assert/strict';
import * as T from 'three';

import {portable} from './portable.mjs';
import {inflateSync,crc32} from 'node:zlib';

async function checkDownload(id,bytes,maps,meshes){
  const file=read('out/SamuraiPBR/'+id+'.glb');
  assert.deepEqual(Buffer.from(await portable(bytes,id,maps)),file);
  assert.equal(file.readUInt32LE(8),file.length);
  const end=20+file.readUInt32LE(12);
  const doc=JSON.parse(file.toString('utf8',20,end));
  assert.equal(doc.images.length,4);
  assert.equal(doc.buffers.length,1);
  assert.equal(doc.buffers[0].byteLength,file.length-end-8);
  assert.ok(!doc.extensionsRequired?.includes('EXT_meshopt_compression'));
  for(const {bufferView} of doc.images){
    const view=doc.bufferViews[bufferView];
    const start=end+8+view.byteOffset;
    const png=file.subarray(start,start+view.byteLength);
    assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
    const chunks=[];
    for(let i=8;i<png.length;){
      const stop=i+8+png.readUInt32BE(i);
      assert.equal(crc32(png.subarray(i+4,stop)),png.readUInt32BE(stop));
      if(png.toString('ascii',i+4,i+8)==='IDAT')chunks.push(png.subarray(i+8,stop));
      i=stop+4;
    }
    assert.equal(inflateSync(Buffer.concat(chunks)).length,(512*3+1)*512);
  }
  for(const mesh of meshes){
    const primitive=doc.meshes.find(m=>m.name===mesh.name)?.primitives[0]
      ?? doc.meshes.find(m=>doc.materials[m.primitives[0].material].name===mesh.name.split('_').at(-1))?.primitives[0];
    assert.ok(primitive);
    const mat=doc.materials[primitive.material];
    if(mat.name!=='glow'){
      assert.ok(doc.textures[mat.normalTexture.index]);
      assert.ok(doc.textures[mat.pbrMetallicRoughness.metallicRoughnessTexture.index]);
    }
    const g=mesh.geometry;
    for(const [a,attr] of [[primitive.indices,g.index],[primitive.attributes.POSITION,g.attributes.position],
      [primitive.attributes.JOINTS_0,g.attributes.skinIndex],[primitive.attributes.WEIGHTS_0,g.attributes.skinWeight]]){
      const accessor=doc.accessors[a];
      const view=doc.bufferViews[accessor.bufferView];
      const start=end+8+view.byteOffset+(accessor.byteOffset||0);
      const data=Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength);
      assert.ok(data.equals(file.subarray(start,start+data.length)),id+' '+mat.name+' accessor '+a);
    }
  }
}

const html=read('out/SamuraiPreview.html','utf8');
const models=JSON.parse(html.split('id="collection">')[1].split('</script>')[0]);
const maps=JSON.parse(html.split('id="maps">')[1].split('</script>')[0]);
const ids=Object.keys(models);
assert.deepEqual(ids,['Shogun','Oni','Tsuru','Raijin']);
for(const id of ids) {
  const {data,colors}=models[id];
  const bytes=Uint8Array.from(Buffer.from(data,'base64'));
  assert.deepEqual(Buffer.from(bytes),read('out/'+id+'.glb'));
  const {asset,player,scene,pose,animate,armor}=await createPreview(id,colors,bytes.buffer);
  const meshes=player.vanguard.model.children;
  assert.equal(meshes.length,5);
  await checkDownload(id,bytes,maps,meshes);
  assert.ok(player.coreLight.isLight && player.backLight.isLight);
  for(const mesh of meshes){
    if(mesh.material===player.materials.glow) continue;
    const color=mesh.geometry.attributes.color;
    assert.ok(mesh.material.vertexColors && color.normalized);
    assert.equal(color.count,mesh.geometry.attributes.position.count);
    assert.ok(color.array.some(c=>c<150) && color.array.some(c=>c===255));
    assert.ok(mesh.material.bumpMap?.isDataTexture);
    assert.equal(mesh.material.bumpMap,mesh.material.roughnessMap);
    assert.ok(mesh.material.customProgramCacheKey().length>0);
  }
  assert.notEqual(player.materials.primary.bumpMap,player.materials.accent.bumpMap);
  let low,high;
  for(const q of ['low','high']){
    asset.setQuality(q);
    let n=0;
    const used=new Set();
    for(const mesh of meshes) {
      const g=mesh.geometry;
      assert.equal(mesh.skeleton.bones.length,31);
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.ok(g.attributes.normal.array.every(Number.isFinite));
      const count=g.drawRange.count;
      n+=count/3;
      for(let j=0;j<count;j++) used.add(g.attributes.skinIndex.getX(g.index.getX(j)));
    }
    assert.equal(used.size,31);
    if(q==='low')low=n;else high=n;
  }
  assert.ok(low<high && high<50000 && low<25000);
  console.log(id,low,high);
  for(const mode of ['idle','flight','aim','visor','idle']){
    pose(mode);
    let lift=0;
    for(let i=0;i<100;i++){
      animate();
      scene.updateMatrixWorld(true);
      const rig=meshes[0].skeleton;
      rig.update();
      assert.ok(rig.boneMatrices.every(Number.isFinite));
      lift=Math.max(lift,Math.abs(player.parts.faceplatePivot.rotation.x));
    }
    if(mode==='visor') {
      assert.ok(lift>1);
      assert.ok(Math.abs(player.parts.faceplatePivot.rotation.x)<.001);
    }
    if(mode==='flight')assert.ok(player.parts.legL.bootFlame.visible);
    const bounds=new T.Box3();
    for(const mesh of meshes){
      mesh.computeBoundingBox();
      bounds.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
    }
    assert.ok(!bounds.isEmpty() && bounds.getSize(new T.Vector3()).length()<4);
    const hand=player.parts.armR.hand.getWorldPosition(new T.Vector3());
    if(mode==='aim') assert.ok(hand.y>1.5 && hand.z>.48);
    if(mode==='idle') assert.ok(hand.y<1.25);

  }
  armor.colors.primary='#bcabde';
  player.applyArmor(armor);
  assert.equal(meshes[0].material.color.getHexString(),'bcabde');
}
