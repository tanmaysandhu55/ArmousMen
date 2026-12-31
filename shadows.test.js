import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { localSun } from './src/arcCity/stage.js';
import { QUALITY_PRESETS as tiers } from './src/game/qualitySettings.js';

test('Low disables shadows, switching quality restores a local sun frustum',()=>{
  const sun=new T.DirectionalLight(), scene=new T.Scene();
  const track=localSun({shadowMap:{}},sun,scene);
  const focus=new T.Vector3(78,108,-75);
  const rig=new T.Group();
  const plate=new T.Mesh(),glow=new T.Mesh();
  glow.material.transparent=true;
  rig.add(plate,glow);
  track(focus,rig,tiers.low);
  assert.equal(sun.castShadow,false);
  for(const preset of [tiers.medium,tiers.high]){
    track(focus,rig,preset);
    assert.ok(sun.castShadow && sun.shadow.needsUpdate);
    assert.ok(sun.target.position.distanceTo(focus)<.3);
    assert.ok(sun.shadow.camera.right<=100);
    assert.ok(plate.castShadow && !glow.castShadow);
    focus.set(-51,160,12);
  }
  track(focus,rig,tiers.low);
  assert.equal(sun.castShadow,false);
});

test('high altitude movement keeps the sun direction stable',()=>{
  const sun=new T.DirectionalLight(),scene=new T.Scene(),rig=new T.Group();
  const dir=sun.position.clone().normalize();
  const track=localSun({shadowMap:{}},sun,scene);
  for(let i=0;i<40;i++){
    const point=new T.Vector3(i*5,150+i,9);
    track(point,rig,tiers.high);
    assert.ok(sun.position.clone().sub(sun.target.position).normalize().distanceTo(dir)<1e-5);
    assert.ok(sun.target.position.distanceTo(point)<25);
  }
});
