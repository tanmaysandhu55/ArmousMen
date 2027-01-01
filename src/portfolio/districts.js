import { landmarks } from './landmarks.js';
import * as T from 'three';
import { Batch } from '../arcCity/geometry.js';
import { band, TAU } from '../arcCity/metalwork.js';
import { exhibits, PROJECTS } from './exhibits.js';

export const scores = [42, 19, 68, 34, 57];
export function recentForm(count) {
  return scores.slice(-count).reduce((sum,n) => sum+n,0) / count;
}

export const districts = [
  {
    x:-81, z:-17, color:'#ffba69', name:'West Foundry', title:'Reactor test',
    label:'Rotor speed', min:0, max:100, initial:42,
    read:v => v+'% power',
    description:'Turn up the power to spin the two rings in opposite directions. The same animation runs at different speeds without changing the flight controls.',
    build:reactor,
  },
  {
    x:81, z:-18, color:'#77efff', name:'East Design Lab', title:'From plan to rooms',
    label:'Wall height', min:0, max:30, initial:21,
    read:v => (v/10).toFixed(1)+' m',
    description:'Raise the walls of this sample plan. The original room boundaries stay in place as the flat drawing becomes a walkable layout. This illustrates the 3D step of FloorPlan3D.',
    build:rooms,
  },
  {
    x:-21, z:99, color:'#80f7bf', name:'South Pavilion', title:'Batting form',
    label:'Recent innings', min:1, max:5, initial:3,
    read:v => recentForm(v).toFixed(1)+' runs per innings',
    description:'Choose how many of the latest scores count towards recent form. The gold line marks the mean of the highlighted bars. Sample data only, not a match prediction.',
    build:innings,
  },
];

export const destinations = [...districts,...landmarks];

export function locateSites(pads) {
  return destinations.map((district,index) => {
    const pad = pads.find(p => Math.hypot(p.x-district.x,p.z-district.z)<1);
    if (!pad) throw new Error('Missing landing pad at '+district.name);
    return { ...district, project:district.project ?? exhibits[PROJECTS].items[index].label, pad, value:district.initial };
  });
}

export function inRange(p,pad) {
  const altitude = p.y-pad.y;
  return altitude >= -0.6 && altitude < 10 && (p.x-pad.x)**2 + (p.z-pad.z)**2 < 11**2;
}

function glow(parent, batch, opacity=1) {
  const mesh = new T.Mesh(batch.geometry(), new T.MeshBasicMaterial({
    vertexColors:true, side:T.DoubleSide, transparent:true, depthWrite:false,
    blending:T.AdditiveBlending, opacity, forceSinglePass:true,
  }));
  parent.add(mesh);
  return mesh;
}

function reactor(group,color) {
  const core = new Batch();
  core.sphere(0,3.3,0,.69,.69,.69,0xffe7bd,20,14);
  const heart = glow(group,core);
  const rings = [1.5,2.48].map((r,k) => {
    const batch = new Batch();
    band(batch,r-.12,r,0,color);
    for(let i=0;i<12;i++) {
      const a=i*TAU/12;
      band(batch,r+.13,r+.38,0,i%3 ? color : 0xffffff,a,a+.36,10);
      const x = r*Math.cos(a), z=r*Math.sin(a);
      batch.rod([x,-.19,z],[x,.19,z],.06,0xffdfac);
    }
    const ring = glow(group,batch);
    ring.position.y = 3.3;
    ring.rotation.x = k ? .87 : -.61;
    ring.rotation.z = k ? .45 : -.25;
    return ring;
  });
  return (dt,v) => {
    const step = dt*v*.035;
    rings[0].rotation.y += step;
    rings[1].rotation.y -= step*.65;
    heart.material.opacity = .25 + .0075*v;
  };
}

function rooms(group,color) {
  const lines = new Batch(), glass = new Batch();
  // Split the walls at doors so the floor plan and elevation share openings.
  for(const [x,z,u,v] of [
    [-3,-2.4,3,-2.4],[-3,-2.4,-3,2.4],[3,-2.4,3,2.4],
    [-3,2.4,-1,2.4],[0,2.4,3,2.4],[-.6,-2.4,-.6,-.7],[-.6,.3,-.6,1],
    [-3,1,-1.8,1],[-.9,1,1.6,1],[2.5,1,3,1],[1.4,-2.4,1.4,-1],
  ]) {
    const a=[x,0,z], b=[u,0,v], c=[u,3,v], d=[x,3,z];
    glass.quad(a,b,c,d,color);
    for(const [p,q] of [[a,b],[b,c],[c,d],[d,a]]) lines.beam(p,q,.052,.052,color);
  }
  const plan = new T.Group();
  group.add(plan);
  plan.position.y = .58;
  glow(plan,lines);
  glow(plan,glass,.17);
  return (dt,value) => { plan.scale.y = Math.max(.005,value/30); };
}

function innings(group,color) {
  const lines = new Batch();
  for(let i=0;i<4;i++) band(lines,3.5+i*.28,3.57+i*.28,.18+i*.15,color);
  for(const y of [0,1,2,3,4]) lines.beam([-3.6,y+.65,-.64],[3.6,y+.65,-.64],.025,.025,0x688599);
  glow(group,lines);
  const bars = scores.map((value,i) => {
    const batch=new Batch(), x=(i-2)*1.35;
    batch.rod([x,.65,0],[x,.65+value/16,0],.42,color,6);
    return glow(group,batch);
  });
  const marker = new Batch();
  marker.beam([-3.6,0,.59],[3.6,0,.59],.08,.08,0xffbf52);
  const mean=glow(group,marker);
  let previous;
  return (dt,count) => {
    if (count===previous) return;
    previous = count;
    for(let i=0;i<bars.length;i++) bars[i].material.opacity=i>=bars.length-count ? .64 : .08;
    mean.position.y=.65+recentForm(count)/16;
  };
}

export function buildDistricts(city) {
  const sites=locateSites(city.rooftopPads);
  for (const site of sites) {
    const group = new T.Group(), floor = new Batch();
    group.position.copy(site.pad);
    group.name = site.name;
    const color = new T.Color(site.color).getHex();
    for (const radius of [4.75,5.25]) band(floor,radius,radius+.06,.045,color);
    for(let i=0;i<24;i++) {
      const a=i*TAU/24;
      band(floor,4.88,5.12,.05,color,a,a+.18,6);
    }
    glow(group,floor);
    const projection = new T.Group();
    group.add(projection);
    site.animate = site.build(projection,color);
    site.group = group;
    site.projection = projection;
    site.animate(0,site.value);
    city.scene.add(group);
  }
  return sites;
}
