import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { climateAt, conditions, createWeather } from './src/arcCity/weather.js';
import { liftY } from './src/arcCity/cityDetails.js';
import { nearTrees } from './src/arcCity/leaves.js';
import { platformGeometry } from './src/arcCity/subway.js';

test('Arc City crosses the full day and night cycle continuously',()=>{
  assert.deepEqual(climateAt(0),conditions.sunset);
  assert.deepEqual(climateAt(78),conditions.night);
  assert.deepEqual(climateAt(137),conditions.storm);
  assert.deepEqual(climateAt(202),conditions.day);
  for(let t=0;t<240;t+=.25) {
    assert.deepEqual(climateAt(t),climateAt(t+240));
    const next=climateAt(t+.25);
    climateAt(t).forEach((value,i)=>{
      assert.ok(value>=0 && value<=1);
      assert.ok(Math.abs(next[i]-value)<.02);
    });
  }
  assert.deepEqual(climateAt(30,'rain'),climateAt(137,'rain'));
});

function world(still=false) {
  const stage={
    scene:new T.Scene(),camera:new T.PerspectiveCamera(),quality:{key:'low'},
    u:{weather:{value:new T.Vector4()},themeWeights:{value:new T.Vector3()},
      night:{value:0},mist:{value:new T.Color()},skyTime:{value:0},time:{value:0}},
  };
  stage.scene.fog=new T.FogExp2();
  const lights={sunLight:new T.DirectionalLight(),fillLight:new T.HemisphereLight(),
    avenueFill:new T.DirectionalLight(),warmBounce:new T.DirectionalLight()};
  const weather=createWeather(stage,lights,{matches:still});
  weather.select('storm',true);
  return {weather,stage,rain:stage.scene.getObjectByName('Arc City rain')};
}

test('lightning precedes thunder, rain density scales and the cloud has a ceiling',()=>{
  const {weather,stage,rain}=world();
  weather.update(5);
  assert.ok(rain.visible && stage.u.weather.value.z>.9);
  assert.equal(weather.thunder,0);
  const count=rain.geometry.drawRange.count;
  stage.quality.key='high';
  weather.update(1.5);
  assert.ok(rain.geometry.drawRange.count>count);
  assert.equal(weather.thunder,1);
  weather.update(.1);
  assert.equal(weather.thunder,1);
  stage.camera.position.y=94;
  weather.update(.01);
  assert.ok(stage.u.weather.value.w>.7);
  stage.camera.position.y=160;
  weather.update(.01);
  assert.ok(!rain.visible);
  assert.equal(stage.u.weather.value.w,0);
});

test('reduced motion suppresses lightning, moving rain and automatic sky changes',()=>{
  const {weather,stage,rain}=world(true);
  weather.update(5);
  assert.ok(!rain.visible);
  assert.equal(stage.u.weather.value.z,0);
  weather.select('auto');
  weather.update(105);
  assert.equal(stage.u.skyTime.value,0);
  assert.equal(stage.u.weather.value.x,1);
});

test('portals retain their own sky and do not feed weather back into the controller',()=>{
  const {weather,stage,rain}=world();
  const worldState={currWeights:new T.Vector3(0,0,1)};
  weather.update(.1,worldState);
  assert.deepEqual(stage.u.themeWeights.value.toArray(),[0,0,1]);
  assert.ok(!rain.visible);
  worldState.currWeights.set(.75,.25,0);
  for(let i=0;i<100;i++) weather.update(.1,worldState);
  assert.deepEqual(worldState.currWeights.toArray(),[.75,.25,0]);
  assert.equal(stage.u.themeWeights.value.toArray().reduce((a,b)=>a+b),1);
});

test('lift cabins wait at terminals and stay within the shaft',()=>{
  for (const h of [45,80,110]) {
    assert.equal(liftY(0,h,0),7);
    assert.equal(liftY(Math.PI/.34,h,0),h-2);
    for(let t=0;t<35;t+=.1) assert.ok(liftY(t,h,5)>=7 && liftY(t,h,5)<=h-2);
  }
});

test('leaf bursts are confined to ground near the planted areas',()=>{
  const trees=[[5,.35,8]];
  assert.equal(nearTrees(trees,{x:3,y:.35,z:12}),true);
  assert.equal(nearTrees(trees,{x:3,y:25,z:12}),false);
  assert.equal(nearTrees(trees,{x:3,y:.35,z:44}),false);
});

test('both subway stops and the track fit below street level',()=>{
  const geometry=platformGeometry();
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox.max.y<17);
  for(const x of [-131,131])assert.ok(geometry.boundingBox.containsPoint(new T.Vector3(x,2,5)));
  geometry.dispose();
});
