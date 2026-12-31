import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

async function load(name) {
  const buf=readFileSync(new URL('../../public/models/samples/'+name+'.glb',import.meta.url));
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'');
  gltf.scene.traverse(o=>{
    if(!o.isMesh)return;
    for(const a of Object.values(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite));
  });
  for(const clip of gltf.animations) {
    assert.ok(clip.validate());
    for(const t of clip.tracks)assert.ok(gltf.scene.getObjectByName(t.name.split('.')[0]),t.name);
  }
  return gltf;
}
test('courier clips keep planted shoes stationary in street coordinates',async()=>{
  const {scene,animations}=await load('courier');
  assert.deepEqual(animations.map(c=>c.name),['Idle','Walk','Run']);
  for(const [clip,speed,stance] of [[animations[0],0,1],[animations[1],1.32,.52],[animations[2],4.4,.28]]){
    const mixer=new T.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    let error=0,lowest=1;
    for(const [id,leg] of ['LeftAnkle','RightAnkle'].entries()) {
      const ankle=scene.getObjectByName(leg);
      const box=new T.Box3();
      let start;
      for(let i=0;i<160;i++) {
        const phase=i/160,t=(phase+.5*id)*clip.duration;
        mixer.setTime(t);
        scene.updateMatrixWorld();
        box.setFromObject(ankle,true);
        lowest=Math.min(lowest,box.min.y);
        if(phase<stance) {
          const sole=ankle.localToWorld(new T.Vector3(.057,-.093,0));
          sole.x+=t*speed;
          start??=sole.clone();
          error=Math.max(error,sole.distanceTo(start),Math.abs(sole.y));
        }
      }
    }
    console.log(clip.name,error,lowest);
    assert.ok(error<.004 && lowest>-.004);
    mixer.stopAllAction();
  }
});
test('the wagon retains all four rotating wheels and both steering pivots',async()=>{
  const {scene,animations}=await load('estate');
  assert.equal(animations[0].tracks.length,6);
  const mixer=new T.AnimationMixer(scene);
  mixer.clipAction(animations[0]).play(); mixer.setTime(.4);
  for (const suffix of ['L','R']) {
    assert.ok(scene.getObjectByName('Steer'+suffix).rotation.y>.1);
    for(const axle of ['F','B'])assert.ok(Math.abs(scene.getObjectByName('Wheel'+axle+suffix).rotation.z)>1);
  }
  const bounds=new T.Box3().setFromObject(scene,true);
  assert.ok(Math.abs(bounds.min.y)<.01 && Math.abs(bounds.max.y-1.89)<.02);
});
test('the launch straddles the waterline through its complete bob cycle',async()=>{
  const {scene,animations}=await load('launch');
  const mixer=new T.AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  for(let i=0;i<=32;i++) {
    mixer.setTime(i/8);
    const box=new T.Box3().setFromObject(scene,true);
    assert.ok(box.min.y<-.3&&box.max.y>1.4);
  }
});
