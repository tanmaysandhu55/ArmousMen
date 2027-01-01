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

// Batch the stage into each model so it disappears with the exhibit at distance.
function plinth(frame,lights,color) {
  frame.rod([0,.025,0],[0,.22,0],4.69,0x1e242f,80,4.48);
  band(frame,4.31,4.48,.225,steel);
  for(let i=0;i<24;i++) {
    const angle=i*TAU/24;
    band(lights,4.14,4.29,.23,color,angle-.009,angle+.009,1);
  }
}

function servers(group,color) {
  const chassis = new Batch(), rails = new Batch(), lights = [];
  plinth(chassis,rails,color);
  for (let i=0;i<3;i++) {
    const x = (i-1)*2.12;
    const z = i===1 ? -.65 : 0;
    const fill = new Batch();
    chassis.box(x,2.46,z,1.82,4.36,1.42,navy);
    chassis.box(x,.27,z,1.94,.1,1.65,steel);
    chassis.box(x,4.68,z,1.9,.08,1.55,steel);
    for(let port=0;port<=i;port++) rails.box(x-.68+port*.15,4.45,z+.73,.09,.08,.05,color);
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
  const stone=new Batch(), light=new Batch(), limestone=0xeadcc3, brick=0xa45538;
  plinth(stone,light,color);
  // Recess the two reading rooms either side of the glazed clock tower.
  for(const side of [-1,1]) {
    const x=side*2.44;
    stone.box(x,1.63,-.65,2.34,2.86,2.36,brick);
    for(const y of [.48,1.7,2.93]) {
      stone.box(x,y,-.6,2.52,.14,2.62,limestone);
    }
    stone.box(x,3.1,-.65,2.42,.14,2.47,navy);
    for(let row=0;row<2;row++) {
      for(let i=-1;i<=1;i++) {
        const wx=x+.72*i, y=1.09+row*1.23;
        stone.box(wx,y,.56,.54,.94,.1,navy);
        const panes=(i+row*side)%3===0 ? stone : light;
        panes.box(wx,y,.62,.42,.77,.02,panes===stone ? steel : color);
        stone.box(wx,y,.65,.034,.83,.04,navy);
        stone.box(wx,y+.16,.65,.46,.048,.04,navy);
        stone.box(wx,y-.47,.67,.61,.07,.21,limestone);
      }
    }
    // Trees, planters and bollards frame the entrance stairs.
    stone.box(x,.39,1.35,1.96,.33,.85,limestone);
    stone.box(x,.57,1.35,1.89,.04,.78,0x243933);
    for(const dx of [-.45,.45]) {
      const tx=x+dx;
      stone.rod([tx,.58,1.35],[tx,1.35,1.35],.061,0x643d27);
      stone.sphere(tx,1.43,1.35,.35,.63,.34,0x236655,9,6);
      stone.sphere(tx,1.84,1.35,.26,.42,.25,0x498161,9,5);
    }
    for(const z of [2.1,2.95]) {
      const a=side*1.65;
      stone.box(a,.5,z,.1,.54,.1,navy);
      light.box(a,.81,z,.14,.12,.14,color);
    }
  }
  for(let i=0;i<5;i++) stone.box(0,.28+i*.105,1.75-i*.15,2.85,.115,2.96-i*.3,limestone);
  stone.box(0,2.52,-.34,2.55,4.6,2.85,limestone);
  stone.box(0,1.99,1.1,2.06,2.37,.1,navy);
  for(let i=-2;i<=2;i++) {
    const x=i*.39;
    light.box(x,2.65,1.16,.32,.84,.03,color);
    stone.box(x,1.46,1.16,.33,1.24,.04,steel);
  }
  for(const x of [-1.12,1.12]) stone.box(x,1.52,1.82,.19,1.55,.19,brick);
  stone.box(0,2.16,1.59,2.76,.12,1.06,navy);
  light.box(0,2.1,2.12,2.58,.036,.05,color);
  stone.box(0,3.88,1.12,2.06,1.45,.1,brick);
  stone.box(0,4.84,-.34,2.84,.18,3.04,navy);
  stone.box(0,4.99,-.34,2.48,.13,2.77,brass);
  const center=[0,3.89,1.28];
  stone.rod([0,3.89,1.16],[0,3.89,1.24],.63,navy,48);
  light.rod([0,3.89,1.24],[0,3.89,1.26],.54,0xffedc5,48);
  for(let i=0;i<12;i++) {
    const a=i*TAU/12;
    stone.box(.45*Math.cos(a),3.89+.45*Math.sin(a),1.28,.05,.05,.04,navy);
  }
  stone.beam(center,[-.23,4.02,1.28],.065,.04,navy);
  stone.beam(center,[.28,4.15,1.28],.05,.04,navy);
  group.add(metal(stone),luminous(light));
  return ()=>{};
}

// A shallow parabolic reflector, with ribs and a suspended feed.
function dish(frame,beacon,x,y,z,side,color) {
  const rim=(a,r)=>[x+Math.cos(a)*r,y+Math.sin(a)*r,z+.48*r*r-side*.44*Math.cos(a)*r-.35*Math.sin(a)*r];
  const feed=[x+side*.23,y+.18,z+.57];
  for(let i=0;i<24;i++) {
    const a=i*TAU/24, b=(i+1)*TAU/24;
    for(let j=0;j<4;j++) {
      const r=j*.17;
      frame.quad(rim(a,r),rim(a,r+.17),rim(b,r+.17),rim(b,r),0xcad1cf);
    }
    frame.beam(rim(a,.68),rim(b,.68),.045,.045,steel);
    if(i%8===0) frame.beam(rim(a,.68),feed,.027,.027,navy);
  }
  beacon.sphere(...feed,.083,.083,.083,color);
  frame.beam([x-side*.8,y-.35,z-.5],[x,y,z],.15,.15,steel);
}

function tower(group,color) {
  const frame=new Batch(), beacon=new Batch(), wave=new Batch();
  plinth(frame,beacon,color);
  dish(frame,beacon,-1.24,2.32,.96,-1,color);
  dish(frame,beacon,1.15,3.47,.72,1,color);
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
  for(const y of [1.45,2.4,3.36,4.32]) {
    const r=2.24-y*.385;
    frame.rod([0,y-.07,0],[0,y+.06,0],r,navy,16);
    band(beacon,r-.08,r,y+.066,color);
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
