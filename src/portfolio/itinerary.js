import { exhibits, PROJECTS, frameExhibit } from './exhibits.js';
import { districts } from './districts.js';

export const duration = 90;
export const stops = [
  {
    at:0, name:'Introduction', title:'Tanmay Sandhu', tag:'Developer · Noida, India',
    text:'I study computer applications at Jaypee Institute of Information Technology. I build interactive 3D worlds and work with data.',
  },
  {
    at:8, name:'Skyline', title:'Arc City', tag:'Three.js · Rapier',
    text:'I built this city for a flight game. The towers, traffic and rooftop exhibits all run in your browser.',
  },
  {
    at:20, name:'Skills', title:'Skills', tag:'C / C++ · SQL · Python', bay:2,
    text:'I built undo and redo with a doubly linked list, designed a hospital database and wrote a Python app that plots spending from CSV files.',
  },
  ...[
    ['Three.js · JavaScript · Rapier','I built the flight controls, collisions and combat in Iron Men. Here, two reactor rings spin independently as power rises.'],
    ['Python · Flask · Three.js','I’m building a floor plan editor for the Meta Global AI Hackathon. Users can correct an AI draft before raising the walls in 3D.'],
    ['Pandas · NumPy · Scikit-learn','I compared IPL prediction models using recent form, venue and opponents. The gold line shows the average of the highlighted sample innings.'],
  ].map(([tag,text],i) => ({
    at:[35,43,52][i], name:exhibits[PROJECTS].items[i].label, title:exhibits[PROJECTS].items[i].title,
    tag,text,site:i,
  })),
  {
    at:60, name:'Experience', title:'Cybrancee', tag:'Server administration · Technical writing', bay:0,
    text:'Since January 2026, I’ve been troubleshooting game servers, tuning configurations and writing setup guides that server owners can follow on their own.',
  },
  {
    at:75, name:'Contact', title:'Get in touch', tag:'Tanmay Sandhu · BCA 2028',
    text:'Have a project or role in mind? Email me or take a look at my work on GitHub.',
  },
];

export function playhead(time) {
  const seconds = Math.max(0,Math.min(duration,time));
  const index = stops.findLastIndex(s => s.at <= seconds);
  const stop = stops[index];
  const progress = (seconds-stop.at)/((stops[index+1]?.at ?? duration)-stop.at);
  return { seconds, index, stop, progress, ended:seconds===duration };
}

// Drive only the preview meshes. A visitor's interactive values belong to free flight.
export function sampleValue(index,t) {
  const { min,max } = districts[index];
  const fraction = Math.min(1,Math.max(0,(t-.1)/.72));
  return Math.round(min+(max-min)*fraction);
}

// Place the subject in the clear area beside (or above) the captions.
export function frameStop(camera,stop,t,width,height,view,playerPos,site) {
  if (stop.bay !== undefined) {
    const shot = frameExhibit(exhibits[stop.bay],width,height,view);
    camera.position.set(shot.x,shot.y,shot.z);
    camera.rotation.set(0,0,0);
    camera.fov = shot.fov;
    camera.setViewOffset(width,height,shot.offsetX,shot.offsetY,width,height);
    return;
  }
  let span, distance;
  if (site) {
    const {x,y,z} = site.pad;
    const plan = stop.site === 1;
    const angle = plan ? .15+.38*t : (t-.5)*.32;
    const radius = plan ? 9.5 : 11;
    camera.position.set(x+radius*Math.sin(angle),y+(plan ? 9.8 : 6.1),z+radius*Math.cos(angle));
    camera.lookAt(x,y+2,z);
    distance = Math.hypot(radius,plan ? 7.8 : 4.1);
    span = Math.max(12.2/view.width,10.5/view.height);
  } else if (stop.at === 0) {
    const {x,y,z} = playerPos;
    const angle = .44-.64*t;
    camera.position.set(x+5.8*Math.sin(angle),y+1.95,z+5.8*Math.cos(angle));
    camera.lookAt(x,y+1.6,z);
    distance = Math.hypot(5.8,.35);
    span = Math.max(3.9/view.width,4.1/view.height);
  } else {
    const skyline = stop.at === 8;
    const angle = skyline ? -.94+1.32*t : .72-.24*t;
    const radius = skyline ? 224-94*t : 172;
    camera.position.set(radius*Math.sin(angle),skyline ? 176-68*t : 126,radius*Math.cos(angle)-28);
    camera.lookAt(0,skyline ? 46 : 55,-32);
    camera.fov = 53;
  }
  if (span) {
    camera.fov = 360/Math.PI*Math.atan(height*span/(2*distance));
  }
  camera.setViewOffset(width,height,(width-view.width)/2-view.left,(height-view.height)/2-view.top,width,height);
}
