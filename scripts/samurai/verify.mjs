import {readFileSync as read} from 'node:fs';
import {createPreview} from './poses.mjs';
import assert from 'node:assert/strict';
import * as T from 'three';

const html=read('out/SamuraiPreview.html','utf8');
const models=JSON.parse(html.split('id="collection">')[1].split('</script>')[0]);
const ids=Object.keys(models);
assert.deepEqual(ids,['Shogun','Oni','Tsuru','Raijin']);
for(const id of ids) {
  const {data,colors}=models[id];
  const bytes=Uint8Array.from(Buffer.from(data,'base64'));
  assert.deepEqual(Buffer.from(bytes),read('out/'+id+'.glb'));
  const {asset,player,scene,pose,animate,armor}=await createPreview(id,colors,bytes.buffer);
  const meshes=player.vanguard.model.children;
  assert.equal(meshes.length,5);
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
