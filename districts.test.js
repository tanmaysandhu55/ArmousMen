import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { Batch } from './src/arcCity/geometry.js';
import { buildDowntownTowers } from './src/arcCity/towers.js';
import { buildDistricts, recentForm, inRange } from './src/portfolio/districts.js';

const batches = {rooftops:[],steamAnchors:[]};
for (const key of ['structure','roads','facade','neon','signs']) batches[key] = new Batch();
const shapes = [];
buildDowntownTowers({
  contact(){},light(){},
  solid(x,y,z,w,h,d,options) { shapes.push({x,y,z,w,h,d,...options}); },
},batches);
const city = {
  scene:new T.Scene(),
  rooftopPads:batches.rooftops.map(p => new T.Vector3(p.x,p.y,p.z)),
};
const sites = buildDistricts(city);

test('all six rooftop stops have a clear approach and a solid landing surface', () => {
  assert.equal(new Set(sites.map(site=>site.pad)).size,6);
  for (const {pad} of sites) {
    const landing = pad.clone();
    landing.z+=7;
    assert.ok(inRange(landing,pad));
    assert.ok(!inRange(landing.clone().setY(0),pad));
    assert.ok(!inRange(landing.clone().setY(pad.y+12),pad));
    const below = shapes.filter(s => Math.abs(s.x-landing.x)<s.w/2+1 &&
      Math.abs(s.z-landing.z)<s.d/2+1 && s.y+s.h/2>=landing.y-.1);
    assert.equal(below.length,1);
    assert.ok(below[0].roof);
    assert.ok(Math.abs(below[0].y+below[0].h/2-landing.y)<.06);
  }
});

test('recent form uses the latest N sample innings', () => {
  assert.equal(recentForm(1),57);
  assert.equal(recentForm(3),53);
  assert.equal(recentForm(5),44);
});

test('project controls change existing meshes without accumulating geometry', () => {
  const [motor,plan,batting] = sites;
  const meshes=city.scene.getObjectsByProperty('isMesh',true);
  for(const site of sites) {
    for(let i=0;i<120;i++) site.animate(1/60,i%2 ? site.min : site.max);
  }
  assert.deepEqual(city.scene.getObjectsByProperty('isMesh',true),meshes);
  const [core,inner,outer]=motor.projection.children;
  assert.ok(inner.rotation.y>0 && outer.rotation.y<0);
  assert.ok(core.material.opacity<.3);
  plan.animate(0,15);
  assert.equal(plan.projection.children[0].scale.y,.5);
  batting.animate(0,3);
  assert.equal(batting.projection.children.at(-1).position.y,.65+53/16);
});

test('simulated rack lights switch at 32-player boundaries and reset cleanly',()=>{
  const lab=sites.find(site=>site.category==='Experience');
  const meters=[1,2,3].map(n=>lab.projection.getObjectByName('Rack '+n+' load'));
  for(const n of [0,1,32,33,64,65,96,32,0]) {
    lab.animate(.1,n);
    assert.equal(meters.filter(m=>m.visible).length,Math.ceil(n/32));
    const capacity=meters.reduce((sum,m)=>sum+(m.visible ? m.scale.y*32 : 0),0);
    assert.equal(capacity,n);
    assert.match(lab.read(n),new RegExp(Math.ceil(n/32)+' of 3'));
  }
});

test('each landmark retains its category and a valid scene group',()=>{
  const places=sites.filter(s=>s.pages);
  assert.deepEqual(places.map(s=>s.category),['Experience','Education','Contact']);
  for(const place of places) {
    assert.ok(place.group.isGroup);
    place.group.updateMatrixWorld(true);
    const extent=new T.Box3().setFromObject(place.projection);
    assert.ok(!extent.isEmpty());
    assert.ok(extent.min.y>=place.pad.y);
    assert.ok(extent.max.z<place.pad.z+6);
  }
});
