import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { panorama, addSky } from './src/arcCity/sky.js';

const sun=new T.Vector3(.26,.36,-.94).normalize();
test('HDR skies are distinct, periodic, deterministic and contain a bright sun',()=>{
  const maps=[0,1,2].map(i=>panorama(i,sun,true,128));
  const images=maps.map(m=>m.image.data);
  assert.notDeepEqual(images[0],images[1]);
  assert.notDeepEqual(images[0],images[2]);
  assert.deepEqual(images[1],panorama(1,sun,true,128).image.data);
  for(const map of maps){
    assert.equal(map.wrapS,T.RepeatWrapping);
    const values=Array.from(map.image.data,T.DataUtils.fromHalfFloat);
    assert.ok(values.every(Number.isFinite));
    assert.ok(Math.max(...values)>1);
  }
});

test('no floating point targets still provide a shared sky for all themes and water',()=>{
  const stage={scene:new T.Scene(),u:{sun:{value:sun},themeWeights:{value:new T.Vector3(1,0,0)}}};
  const sky=addSky(stage,false);
  assert.equal(stage.scene.environment,null);
  assert.equal(stage.scene.children[0].material.uniforms,sky);
  assert.equal(sky.themeWeights,stage.u.themeWeights);
  assert.ok(sky.daySky.value.image.data instanceof Uint8Array);
  assert.notEqual(sky.neonSky.value,sky.desertSky.value);
});
