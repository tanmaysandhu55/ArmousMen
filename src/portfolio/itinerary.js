import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { exhibits, PROJECTS, WALL } from './exhibits.js';
import { districts } from './districts.js';

const gallery = bay => exhibits[bay].items.map((item,tab) => ({
  group:exhibits[bay].name, bay, tab, ...item, accent:exhibits[bay].accent,
  location:exhibits[bay].title,
}));

// Use the same labels, copy, links and order as the interactive gallery.
export const stops = [
  {
    group:'Plaza', location:'Arc Plaza', title:'Tanmay Sandhu', label:'Launch',
    text:'I study computer applications at Jaypee Institute of Information Technology in Noida. Follow me to Arc Spire and the rooftops to see what I build.',
    tools:['BCA · Class of 2028'],
  },
  ...gallery(0), ...gallery(PROJECTS),
  ...districts.map((site,i) => ({
    group:'Rooftops', site:i, label:exhibits[PROJECTS].items[i].label,
    location:site.name, title:site.title, accent:site.color, text:site.description,
  })),
  ...gallery(2),
  {
    group:'Contact', location:'Arc Plaza', label:'Contact', title:'Get in touch',
    text:'Have a project or role in mind? Email me or take a look at my work on GitHub.',
    tools:['Tanmay Sandhu · BCA 2028'],
  },
];
export const groups = [...new Set(stops.map(s=>s.group))];

export function readingTime(stop) {
  return Math.max(8,3 + stop.text.split(/\s+/).length / 3);
}

export function sampleValue(index,t) {
  const {min,max} = districts[index];
  return Math.round(min+(max-min)*MathUtils.smoothstep(t,.05,.85));
}

export function makeRoute(launch,sites) {
  return stops.map(stop=>{
    if (stop.bay!==undefined) {
      const bay = exhibits[stop.bay];
      return new Vector3(bay.x-1.85,WALL.y-2.7,-27);
    }
    if (stop.site!==undefined) return sites[stop.site].pad.clone().add(new Vector3(-1.85,1.25,6.2));
    return launch.clone();
  });
}

// Bank past the plaza reactor, cross the central boulevard, then follow the
// east avenue to the harbour. The tall waterfront tower sits east of the IPL pad.
const corridors = {
  'Plaza/Experience': [[0,6,13],[-8,12,4],[-14,13,-11],[-14,10,-22]],
  'Experience/Projects': [[-7,8.7,-26]],
  'Projects/West Foundry': [[-10,12,-26],[-26,25,-21],[-46,40,-10],[-69,45,-7],[-82,42,-7]],
  'West Foundry/East Design Lab': [[-82,44,0],[-58,48,15],[0,34,15],[53,43,13],[78,40,3]],
  'East Design Lab/South Pavilion': [[80,39,4],[60,43,19],[52,34,49],[43,38,68],[0,48,69],[-24,48,83]],
  'South Pavilion/Skills': [[-34,48,91],[-48,44,66],[-41,41,34],[-15,39,14],[13,31,2],[16,18,-15],[12,11,-24]],
  'Skills/Contact': [[12,11,-22],[13,14,-8],[8,10,5],[0,6,13]],
};

const key = stop => stop.site===undefined ? stop.group : stop.location;
export function flightPath(from,to,start,end) {
  const direct = corridors[key(from)+'/'+key(to)];
  const reverse = corridors[key(to)+'/'+key(from)];
  let waypoints = direct ?? reverse?.slice().reverse();
  if (!waypoints && from.bay!==undefined && to.bay!==undefined) {
    waypoints = [[(start.x+end.x)/2,8.5,-26.6]];
  }
  if (!waypoints) {
    // Chapter jumps climb above the central district before crossing it.
    const high = p => [p.x,60,p.z];
    waypoints = [[start.x,start.y+8,start.z],high(start),high(end),[end.x,end.y+8,end.z]];
  }
  const curve = new CatmullRomCurve3([start.clone(),...waypoints.map(p=>new Vector3(...p)),end.clone()]);
  const seconds = Math.min(10,1.6+curve.getLength()/26);
  return {curve,seconds};
}

export function flightProgress(t) {
  // Ease in and out without slowing down in the middle of a long crossing.
  const u = MathUtils.clamp(t,0,1);
  if (u<.2) return u*u/.32;
  if (u>.8) return 1-(1-u)**2/.32;
  return (u-.1)/.8;
}
