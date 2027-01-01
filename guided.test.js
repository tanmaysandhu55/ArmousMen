import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, Box3, Ray } from 'three';
import { Batch } from './src/arcCity/geometry.js';
import { buildDowntownTowers } from './src/arcCity/towers.js';
import { districts, locateSites } from './src/portfolio/districts.js';
import { duration, stops, playhead, sampleValue, frameStop } from './src/portfolio/itinerary.js';

test('90 second itinerary reaches each stop once and holds contact at the end',()=>{
  assert.equal(duration,90);
  assert.deepEqual(stops.map(x=>x.at),[0,8,20,35,43,52,60,75]);
  for (const [i,stop] of stops.entries()) {
    const at = playhead(stop.at);
    assert.equal(at.index,i);
    assert.equal(at.progress,0);
    assert.equal(at.ended,false);
    if (i) assert.equal(playhead(stop.at-.001).index,i-1);
  }
  assert.equal(playhead(-1).seconds,0);
  assert.deepEqual(playhead(120),playhead(90));
  assert.equal(playhead(90).stop.name,'Contact');
  assert.equal(playhead(90).ended,true);
  assert.equal(playhead(90).progress,1);
});

test('all three rooftop previews use valid input steps and reach their endpoints',()=>{
  const projects = stops.filter(s=>s.site!==undefined);
  assert.equal(projects.length,districts.length);
  for (const [i,{min,max}] of districts.entries()) {
    assert.equal(projects[i].site,i);
    const values = Array.from({length:101},(_,n)=>sampleValue(i,n/100));
    assert.equal(values[0],min);
    assert.equal(values.at(-1),max);
    assert.ok(values.every((v,k)=>Number.isInteger(v) && (!k || v>=values[k-1])));
  }
});

const batches = {rooftops:[],steamAnchors:[]};
for (const key of ['structure','roads','facade','neon','signs']) batches[key] = new Batch();
const buildings = [];
buildDowntownTowers({
  contact(){},light(){},
  solid(x,y,z,w,h,d) {
    buildings.push(new Box3().setFromCenterAndSize(new Vector3(x,y,z),new Vector3(w,h,d)));
  },
},batches);
const sites = locateSites(batches.rooftops.map(p=>new Vector3(p.x,p.y,p.z)));
const player = new Vector3(0,.35,16);

for (const [width,height,left,top,w,h] of [
  [1280,720,514,85,702,510],[390,844,16,76,358,408],[740,375,356,50,354,235],
]) {
  test(`tour keeps the camera outside towers and subjects clear of captions at ${width}x${height}`,()=>{
    const camera = new PerspectiveCamera(58,width/height,.09,2200);
    for (const stop of stops) for(let i=0;i<=50;i++) {
      const site = sites[stop.site];
      frameStop(camera,stop,i/50,width,height,{left,top,width:w,height:h},player,site);
      camera.updateMatrixWorld();
      assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
      assert.ok(!buildings.some(box=>box.containsPoint(camera.position)),stop.name+' '+i);
      if (!site && stop.at!==0) continue;
      const centre = site ? site.pad.clone().add(new Vector3(0,2,0)) : player.clone().add(new Vector3(0,1.6,0));
      const ray = new Ray(camera.position,camera.getWorldDirection(new Vector3()));
      for (const box of buildings) {
        const point = ray.intersectBox(box,new Vector3());
        if (point) assert.ok(camera.position.distanceTo(point)>camera.position.distanceTo(centre),stop.name);
      }
      for (const side of [-1,1]) for (const vertical of [-1,1]) {
        const corner = centre.clone().add(new Vector3(side*(site?3.6:1),vertical*(site?2:1.5),0));
        corner.project(camera);
        const x=width*(1+corner.x)/2, y=height*(1-corner.y)/2;
        assert.ok(x>left && x<left+w && y>top && y<top+h,stop.name);
      }
    }
  });
}
