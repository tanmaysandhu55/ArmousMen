import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, Box3, Ray } from 'three';
import { Batch } from './src/arcCity/geometry.js';
import { buildDowntownTowers } from './src/arcCity/towers.js';
import { districts, locateSites } from './src/portfolio/districts.js';
import { buildArcSpireAndPlaza } from './src/arcCity/spire.js';
import { exhibits } from './src/portfolio/exhibits.js';
import { stops, sampleValue, makeRoute, flightPath, readingTime, flightProgress } from './src/portfolio/itinerary.js';
import { createPilot } from './src/portfolio/pilot.js';

test('every HQ tab gets its own stop with the original text and tools',()=>{
  for(const [i,bay] of exhibits.entries()) {
    const visits = stops.filter(stop=>stop.bay===i);
    assert.deepEqual(visits.map(s=>s.label),bay.items.map(item=>item.label));
    visits.forEach((stop,k)=>{
      assert.equal(stop.text,bay.items[k].text);
      assert.deepEqual(stop.tools,bay.items[k].tools);
      assert.ok(readingTime(stop)>=8);
    });
  }
  assert.equal(stops.at(-1).group,'Contact');
});

test('all three rooftop previews use valid input steps and reach their endpoints',()=>{
  const projects = stops.filter(s=>s.site!==undefined && s.site<districts.length);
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
const ctx = {
  contact(){},light(){},
  solid(x,y,z,w,h,d) {
    buildings.push(new Box3().setFromCenterAndSize(new Vector3(x,y,z),new Vector3(w,h,d)));
  },
};
buildDowntownTowers(ctx,batches);
buildArcSpireAndPlaza(ctx,batches,batches.rooftops);
const sites = locateSites(batches.rooftops.map(p=>new Vector3(p.x,p.y,p.z)));
const launch = new Vector3(0,.715,16);
const points = makeRoute(launch,sites);
const route = stops.map((stop,i)=>({...stop,position:points[i]}));

test('guided flights and chapter shortcuts clear the city including the new districts',()=>{
  assert.deepEqual(points[0],launch);
  assert.equal(sites[stops.at(-1).site].name,'Communication Tower');
  const hull = buildings.map(box=>box.clone().expandByVector(new Vector3(.65,0,.65)));
  const p = new Vector3();
  for(const from of route) for(const to of route) {
    if(from.position.distanceTo(to.position)<2) continue;
    const {curve} = flightPath(from,to,from.position,to.position);
    assert.ok(curve.getPointAt(0).distanceTo(from.position)<.001);
    assert.ok(curve.getPointAt(1).distanceTo(to.position)<.001);
    for (let i=0;i<=200;i++) {
      curve.getPointAt(flightProgress(i/200),p);
      const hit = hull.find(box=>box.containsPoint(p));
      if (hit) assert.fail(from.label+' to '+to.label+' at '+p.toArray()+' hit '+JSON.stringify(hit));
    }
  }
});

for (const [fullWidth,fullHeight,left,top,width,height] of [
  [1280,720,514,85,702,510],[390,844,16,76,358,408],[740,375,356,50,354,235],
]) {
  test('pilot stays in view at stops and in flight at '+fullWidth+'x'+fullHeight,()=>{
    const bounds = {width,height,left,top,fullWidth,fullHeight};
    const camera = new PerspectiveCamera(58,fullWidth/fullHeight,.09,2200);
    const player = {position:launch.clone(),rig:{rotation:{}},animator:{update(){}}};
    const pose = createPilot(player,camera,sites);
    function check(stop,leg) {
      pose(1/60,stop,stop.position,leg,bounds,false);
      camera.updateMatrixWorld();
      const body = player.position.clone();
      body.y+=1.25;
      const point = body.clone().project(camera);
      assert.ok(Math.abs(point.z)<1 && Math.abs(point.x)<1 && Math.abs(point.y)<1,stop.label);
      if (!leg) {
        const x=fullWidth*(1+point.x)/2, y=fullHeight*(1-point.y)/2;
        assert.ok(x>left && x<left+width && y>top && y<top+height,stop.label);
        const ray = new Ray(camera.position,body.clone().sub(camera.position).normalize());
        for (const box of buildings) {
          const hit = ray.intersectBox(box,new Vector3());
          if (hit) assert.ok(camera.position.distanceTo(hit)>camera.position.distanceTo(body),stop.label);
        }
      }
    }
    for(const [i,stop] of route.entries()) {
      const from = route[i-1];
      if(from && from.position.distanceTo(stop.position)>2) {
        const leg = {...flightPath(from,stop,from.position,stop.position),from};
        for(leg.time=0;leg.time<leg.seconds;leg.time+=1/60) check(stop,leg);
      }
      check(stop,null);
    }
  });
}

test('all landmark pages join the flight, with the contact tower last',()=>{
  for(const [i,site] of sites.entries()) {
    if (!site.pages) continue;
    const visits=stops.filter(s=>s.site===i);
    assert.deepEqual(visits.map(s=>s.label),site.pages.map(p=>p.label));
    assert.ok(visits.every(s=>s.group===site.category));
  }
  assert.equal(stops.length,17);
  assert.ok(stops.at(-1).contact);
});

test('email draft preserves punctuation, newlines and Unicode in the message body',async()=>{
  const { mailDraft }=await import('./src/portfolio/contact.js');
  const subject='Project #3 + R&D', body='Hi Tanmay,\nA test? &bcc=example@example.org — thanks';
  const link=new URL(mailDraft('test@example.org',subject,body));
  assert.equal(link.protocol,'mailto:');
  assert.equal(link.pathname,'test@example.org');
  assert.deepEqual([...link.searchParams],[['subject',subject],['body',body]]);
});
