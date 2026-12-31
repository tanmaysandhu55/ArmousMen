import {appearance, makeCrowd} from '../../src/arcCity/crowd.js';
import {streetLife} from '../../src/arcCity/streetLife.js';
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

test('the whole population has distinct, persistent outfits and distance-based strides',()=>{
  const life=streetLife(new T.Scene(),new T.PerspectiveCamera());
  const looks=life.people.map(p=>p.look);
  assert.equal(looks.length,160);
  assert.equal(new Set(looks.map(l=>l.style+':'+l.colors[0])).size,looks.length);
  assert.deepEqual(looks,looks.map((_,i)=>appearance(i)));
  const walker=life.people[1];
  for(const run of [false,true]){
    if(run)life.frighten(new T.Vector3(walker.x-.1,1,walker.z),3);
    const {x,stride}=walker;
    life.update(.1,.1);
    const travel=((walker.stride-stride+1)%1)*walker.look.height*(run?4.4*.64:1.32);
    assert.ok(Math.abs(travel-Math.abs(walker.x-x))<1e-7);
  }
  assert.deepEqual(life.people.map(p=>p.look),looks);
});

test('every wardrobe uses the same resident palette and pose across both detail levels',async()=>{
  const scene=new T.Scene();
  const people=streetLife(new T.Scene(),new T.PerspectiveCamera()).people;
  const crowd=makeCrowd(scene,people,{courier:await load('courier'),wardrobe:await load('wardrobe')});
  const draw=(range)=>{
    crowd.begin();
    for(const p of people) crowd.draw(p,20**2,range);
    crowd.finish();
  };
  const ids=new Set();
  for(const range of [26,12]){
    draw(range);
    ids.clear();
    for(let i=0;i<8;i++){
      const near=scene.getObjectByName('Resident '+i);
      const far=scene.getObjectByName('Resident '+(i+8));
      const [live,other]=range===26?[near,far]:[far,near];
      assert.equal(other.count,0);
      assert.equal(live.count,20);
      assert.equal(live.count,live.instanceMatrix.count);
      assert.ok(far.geometry.index.count<near.geometry.index.count*.25);
      const {pedestrian,garment}=live.geometry.attributes;
      assert.ok(Array.from({length:garment.count},(_,v)=>garment.getY(v)).includes(0));
      const {motion,wardrobe}=live.material.userData.crowd;
      assert.ok(motion.image.data.every(Number.isFinite));
      for(let j=0;j<live.count;j++){
        const id=pedestrian.getY(j),look=people[id].look;
        ids.add(id);
        assert.equal(look.style,i);
        const c=new T.Color().fromArray(wardrobe.image.data,id*40);
        assert.equal(c.getHex(),look.colors[0]);
        assert.ok(live.instanceMatrix.array.every(Number.isFinite));
      }
    }
    assert.equal(ids.size,160);
  }
  const p=people[0],near=scene.getObjectByName('Resident 0');
  for(const [walking,panic,wave,index] of [[false,0,0,0],[true,0,0,1],[true,1,0,2],[false,0,1,3]]){
    Object.assign(p,{walking,panic,wave});
    draw(26);
    assert.equal(Math.floor(near.geometry.attributes.pedestrian.getX(0)/101),index);
  }
});
