import * as T from 'three';
import { Batch } from '../arcCity/geometry.js';
import { band, brass, luminous, metal, navy, steel, TAU } from '../arcCity/metalwork.js';

export const landmarks = [
  {
    name:'Server Operations Centre', project:'Operations', category:'Experience',
    x:-81,z:46,color:'#74ebd5',build:servers,
    label:'Simulated players',min:0,max:96,initial:48,
    read:n=>n+' online · '+Math.ceil(n/32)+' of 3 racks active',
    pages:[{
      label:'Server lab',title:'Inside the server room',
      text:'At Cybrancee I help game server owners tune settings and troubleshoot live servers. Try this simplified example. Each rack has 32 slots. Add players and watch the next rack come online.',
      tools:['Simulation · 96 slots','Cybrancee · Since January 2026'],
      link:'https://cybrancee.com/learn/knowledge-base/how-to-adjust-pal-egg-hatching-time-on-your-palworld-server/',
      action:'Read the Cybrancee Palworld guide',
    }],
  },
  {
    name:'University Campus',project:'Campus',category:'Education',
    x:81,z:46,color:'#ffcf78',build:campus,
    pages:[
      {
        label:'Degree',title:'Computer applications',
        text:'I’m pursuing a Bachelor of Computer Applications at Jaypee Institute of Information Technology in Noida. I expect to graduate in 2028.',
        tools:['JIIT · Noida','BCA · Class of 2028'],
      },
      {
        label:'Coursework',title:'From class to code',
        text:'I applied data structures to parking allocation, used relational databases to design CarePulse and explored machine learning with historical IPL results.',
        tools:['Data structures','DBMS','Systems programming','AI and machine learning'],
      },
    ],
  },
  {
    name:'Communication Tower',project:'Contact',category:'Contact',
    x:-21,z:46,color:'#9ad9ff',build:tower,
    pages:[{
      label:'Contact',title:'Get in touch',
      text:'Have a project or role in mind? Write a note and open it in your email app to review and send.',
      tools:['Tanmay Sandhu · Greater Noida, India'],contact:true,
    }],
  },
];

function servers(group,color) {
  const chassis = new Batch(), rails = new Batch(), lights = [];
  for (let i=0;i<3;i++) {
    const x = (i-1)*2.12;
    const z = i===1 ? -.65 : 0;
    const fill = new Batch();
    chassis.box(x,2.46,z,1.82,4.36,1.42,navy);
    for(const side of [-1,1]) {
      chassis.box(x+.87*side,2.46,z+.74,.08,4.3,.08,steel);
      rails.box(x+.87*side,2.46,z+.8,.026,4.28,.032,color);
    }
    for(let j=0;j<8;j++) {
      const y=.72+j*.465;
      chassis.box(x,y,z+.74,1.59,.382,.1,steel);
      chassis.box(x-.17,y,z+.802,1.03,.25,.03,navy);
      for(let k=0;k<8;k++) chassis.box(x-.6+k*.124,y,z+.83,.035,.17,.02,steel);
      rails.box(x+.58,y,z+.83,.21,.053,.025,brass);
      fill.box(0,.21+j*.465,0,.09,.38,.045,color);
      fill.box(-.96,.21+j*.465,0,.99,.075,.04,color);
    }
    const meter = luminous(fill);
    meter.name = 'Rack '+(i+1)+' load';
    meter.position.set(x+.79,.51,z+.86);
    group.add(meter);
    lights.push(meter);
    rails.beam([x,.29,z+.8],[x,.29,2],.044,.044,color);
    rails.beam([x,.29,2],[0,.29,2.68],.044,.044,color);
  }
  chassis.rod([0,.06,2.68],[0,.35,2.68],.52,steel,24);
  rails.rod([0,.36,2.68],[0,.4,2.68],.32,color,24);
  group.add(metal(chassis),luminous(rails));
  const pulse = new Batch();
  pulse.sphere(0,0,0,.105,.105,.105,0xffffff);
  const packet = luminous(pulse);
  const packets = lights.map(()=>packet.clone());
  group.add(...packets);
  let phase=0;
  return (dt,n)=>{
    phase=(phase+dt*.65)%1;
    lights.forEach((light,i)=>{
      const fraction=T.MathUtils.clamp((n-i*32)/32,0,1);
      light.scale.y=Math.max(.001,fraction);
      const dot=packets[i], t=(phase+i/3)%1;
      dot.visible=light.visible=fraction>0;
      dot.position.set((i-1)*2.12*Math.min(1,t*2),.34,2.68-1.36*Math.min(.5,t)-Math.max(0,t-.5)*(i===1?3.7:2.4));
    });
  };
}

function campus(group,color) {
  const stone = new Batch(), line = new Batch(), ivory = 0xe3cfad;
  for(let n=0;n<3;n++) stone.box(0,.16+.24*n,0,7.6-n*.46,.24,4.85-n*.55,ivory);
  stone.box(0,1.98,-.78,6.15,2.7,1.82,navy);
  for(const x of [-2.65,-1.61,-.57,.57,1.61,2.65]) {
    stone.rod([x,.7,1.21],[x,3.12,1.21],.17,ivory,12,.135);
    for(const y of [.8,3.04]) stone.box(x,y,1.21,.48,.19,.49,brass);
    line.box(x,1.98,.16,.39,1.65,.05,color);
  }
  stone.box(0,3.26,0,6.8,.32,3.68,ivory);
  stone.tri([-3.45,3.42,1.81],[3.45,3.42,1.81],[0,4.67,1.81],navy);
  for(const s of [-1,1]) {
    const a=[s*3.47,3.41,1.86], b=[0,4.7,1.86];
    stone.quad(a,b,[0,4.7,-1.86],[s*3.47,3.41,-1.86],steel);
    line.beam(a,b,.075,.075,color);
  }
  line.box(0,3.45,1.87,6.96,.055,.07,color);
  line.rod([0,3.88,1.84],[0,3.88,1.9],.24,color,32);
  group.add(metal(stone),luminous(line));
  return ()=>{};
}

function tower(group,color) {
  const frame=new Batch(), beacon=new Batch(), wave=new Batch();
  frame.rod([0,.08,0],[0,.5,0],2.23,navy,32,1.94);
  for(let i=0;i<4;i++) {
    const angle = i*TAU/4+Math.PI/4;
    const corner = (a,k)=>[(1.8-.38*k)*Math.cos(a),.5+k*.96,(1.8-.38*k)*Math.sin(a)];
    frame.beam(corner(angle,0),corner(angle,4),.16,.16,steel);
    for(let k=0;k<4;k++) {
      frame.beam(corner(angle,k),corner(angle+TAU/4,k+1),.07,.07,brass);
      beacon.beam(corner(angle,k),corner(angle+TAU/4,k),.05,.05,color);
    }
  }
  frame.rod([0,4.25,0],[0,5.25,0],.12,brass);
  beacon.sphere(0,5.25,0,.29,.29,.29,0xfff0d6,20,12);
  band(beacon,1.98,2.08,.52,color);
  group.add(metal(frame),luminous(beacon));
  band(wave,.94,1,0,color);
  const rings = [0,1,2].map(()=>{
    const mesh = luminous(wave);
    mesh.material.transparent=true;
    mesh.material.depthWrite=false;
    mesh.position.y=5.25;
    mesh.rotation.x=.26;
    group.add(mesh);
    return mesh;
  });
  let phase=0;
  return dt=>{
    phase=(phase+dt*.36)%1;
    rings.forEach((ring,i)=>{
      const t=(phase+i/3)%1;
      ring.scale.setScalar(.53+3.2*t);
      ring.material.opacity=1-t;
    });
  };
}
