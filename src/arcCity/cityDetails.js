import * as T from 'three';
import { Batch } from './geometry.js';
import { glowStyle, matStyle, glassStyle } from './palette.js';
import { lettering } from './court.js';

const brass=matStyle(0xd89a55,'iron'), iron=matStyle(0x293042,'iron');
const cream=matStyle(0xffebc3), teak=matStyle(0x985839), sage=matStyle(0x286051);
const amber=glowStyle(0xffca84,1.65), ice=glowStyle(0x80edfd,1.48);

// A recessed display, plinths and hanging fixtures on the boulevard side
// of each boutique. Leave the original entrance and pedestrian path clear.
export function boutique({structure:b,neon},cx,face,w,side) {
  const x=cx-side*w*.235;
  const z=offset=>face+side*offset;
  const colour=x<0 ? sage : matStyle(0x602840);
  b.box(x,2.29,z(.075),6.7,4.14,.15,colour);
  b.box(x,1.96,z(.17),6.2,2.88,.06,iron);
  for (const i of [-1,0,1]) {
    const u=x+i*2.07;
    const h=i===0?.94:.67;
    b.box(u,.52+h/2,z(.43),1.24,h,.47,cream);
    b.box(u,.54+h,z(.44),1.27,.05,.5,brass);
    // An illuminated gold jewellery display under a pendant.
    b.rod([u,.58+h,z(.45)],[u,1.22+h,z(.45)],.14,colour,8,.31);
    b.rod([u,1.01+h,z(.45)],[u,1.08+h,z(.45)],.28,brass,10,.3);
    b.box(u,3.19,z(.47),.024,.5,.024,brass);
    neon.sphere(u,2.93,z(.47),.105,.105,.105,amber,7,5);
  }
  for (const i of [-1.5,-.5,.5,1.5]) b.box(x+i*2.1,1.95,z(.7),.06,3,.065,brass);
  for (const y of [.46,3.47]) b.box(x,y,z(.42),6.55,.14,.72,brass);
  b.box(x,4.2,z(.76),6.6,.98,.17,colour);
  lettering(neon,x<0?'IRIS':'ARIA',x,3.95,z(.86),.52,amber,side);
}

// Lift tracks are static. All cabins share a single instanced draw.
export function liftShaft(ctx,batches,x,z,height) {
  const {structure:b,neon,lifts}=batches;
  b.box(x,height/2+2.5,z,2.45,height-5,.24,iron);
  for(const side of [-1,1]) {
    b.box(x+side*1.16,height/2+2.5,z+.36,.14,height-5,.81,brass);
    neon.box(x+side*1.16,height/2+2.5,z+.78,.042,height-5,.04,ice);
  }
  ctx.solid(x,height/2+2.5,z+.34,2.46,height-5,.94,{tag:'prop'});
  lifts.push({x,z:z+.46,height});
}

export function liftY(t,h,index) {
  const travel=.5-.5*Math.cos(t*.34+index*2.4);
  return 7+(h-9)*T.MathUtils.smoothstep(travel,.04,.96);
}

export function movingLifts(ctx,lifts) {
  if (!lifts.length) return;
  const b=new Batch();
  b.box(0,0,0,2.03,2.86,.66,glassStyle(0x62c9dc,.6));
  for(const s of [-1,1]) {
    b.box(0,s*1.48,0,2.13,.16,.7,amber);
    b.box(s*.95,0,.34,.078,2.84,.085,iron);
  }
  b.box(0,.21,.345,1.78,1.42,.034,amber);
  b.box(0,.21,.38,.062,1.45,.068,iron);
  const cars=new T.InstancedMesh(b.geometry(),ctx.material({name:'GlassLifts'}),lifts.length);
  cars.frustumCulled=false;
  cars.name='Express lifts';
  const matrix=new T.Matrix4();
  ctx.scene.add(cars);
  ctx.tick(t=>{
    lifts.forEach(({x,z,height},i)=>cars.setMatrixAt(i,matrix.makeTranslation(x,liftY(t,height,i),z)));
    cars.instanceMatrix.needsUpdate=true;
  });
}

export function roofDining(ctx,{structure:b,neon},x,y,z) {
  b.box(x,y+.042,z,12,.084,4.6,teak);
  for(let i=-5;i<=5;i++) b.box(x+i,y+.085,z,.026,.006,4.59,iron);
  for(const i of [-1,0,1]) {
    const u=x+i*3.8;
    b.rod([u,y+.07,z],[u,y+2.8,z],.053,brass,6);
    b.rod([u,y+.89,z],[u,y+.98,z],.86,cream,12);
    b.rod([u,y+2.59,z],[u,y+3.12,z],1.76,i?sage:cream,10,.2);
    neon.rod([u,y+2.55,z],[u,y+2.59,z],1.75,amber,10);
    for(const s of [-1,1]) {
      b.box(u+s*1.06,y+.34,z,.56,.52,.65,iron);
      b.box(u+s*1.33,y+.75,z,.1,.65,.65,teak);
      b.rod([u+s*.55,y+.98,z],[u+s*.55,y+1.01,z],.2,cream,8);
    }
    ctx.solid(u,y+.49,z,2.7,.98,1.25,{tag:'prop',roof:true});
    ctx.solid(u,y+2.81,z,3.4,.52,3.4,{tag:'prop',roof:true,r:1.7});
  }
  for(const s of [-1,1]) {
    b.box(x+s*5.79,y+.47,z,.52,.78,4.5,cream);
    b.box(x+s*5.79,y+.96,z,.54,.46,4.4,sage);
  }
  ctx.light(x,y+2,z,9,0xffc574,.72,y+.1);
}

export function crane(ctx,{structure:b,neon},x,y,z) {
  const yellow=matStyle(0xf29426,'iron');
  const h=y+48;
  // Four mast chords, alternating diagonal braces and a stayed jib.
  for(const a of [-1,1]) for(const side of [-1,1]) {
    b.box(x+a,y+24,z+side,.21,48,.21,yellow);
    for(let i=0;i<16;i++) {
      const j=i%2 ? 1 : -1;
      const p=(u,v)=>[x+(a>0?side:u),v,z+(a>0?u:side)];
      b.beam(p(j,y+3*i),p(-j,y+3*i+3),.15,.15,yellow);
    }
  }
  ctx.solid(x,y+24,z,2.1,48,2.1,{tag:'prop',grip:true});
  b.box(x,h-3,z,4.2,1,4.2,yellow);
  b.box(x+1.92,h-1.6,z,1.94,2,2.74,glassStyle(0x276587,.4));
  b.box(x-10,h,z,5,2.65,3,iron);
  for(const side of [-1,1]){
    b.box(x+12,h,z+side,.21,1,.21,yellow);
    for(const dy of [0,1.85]) b.box(x+12,h+dy,z+side,48,.2,.21,yellow);
    for(let i=-12;i<36;i+=2) b.beam([x+i,h+(i%4?1.85:0),z+side],
      [x+i+2,h+(i%4?0:1.85),z+side],.14,.14,yellow);
    b.beam([x+side*2,h+1,z],[x,h+9,z],.42,.42,yellow);
    b.beam([x,h+9,z],[x+(side===1?30:-11),h+2,z],.13,.13,iron);
    b.rod([x+23+side*.42,h,z],[x+23,h-17,z],.046,iron,5);
  }
  ctx.solid(x+12,h+.93,z,48,2,2.15,{tag:'prop',roof:true,grip:true});
  b.box(x+23,h-17,z,1.24,1.16,.81,yellow);
  for(const [u,v] of [[0,9],[36,2],[-12,2]]) neon.sphere(x+u,h+v,z,.23,.23,.23,glowStyle(0xff4732,4),7,5);
  for(let i=0;i<4;i++) b.box(x-3,y+.24+i*.44,z+2,3.5,.39,1.16,i%2?yellow:iron);
}

// Pocket parks between the promenade and the quay. The bridge and the
// riverside footpath stay clear. Preserve the original tree positions.
export function riversideGardens(ctx,{structure:b,neon}) {
  const turf=matStyle(0x526f49), trim=matStyle(0xa99c89);
  for (const [x,y,z] of ctx.treeSpots) {
    if(z<244 || z>250 || x < -165 || x>165) continue;
    b.box(x,.34,z,16,.08,7.5,turf);
    for(const s of [-1,1]){
      b.box(x+s*8,.43,z,.18,.24,7.75,trim);
      b.box(x,.43,z+s*3.79,16,.24,.18,trim);
      b.box(x+s*5,.59,z-2.93,3.72,.4,.65,trim);
      for(let i=-1;i<=1;i++) b.box(x+s*5,.84,z-2.93+i*.22,3.84,.1,.2,teak);
      ctx.solid(x+s*5,.59,z-2.93,3.84,.61,.7,{tag:'prop',roof:true});
      for(let j=0;j<5;j++){
        const u=x+s*(2.5+j);
        b.sphere(u,.56,z+2.6,.79,.67+.16*Math.sin(u),.77,j%2?sage:turf,6,4);
        neon.sphere(u,.96,z+2.16,.078,.065,.079,amber,5,3);
      }
      b.box(x+s*7.43,.92,z-3.21,.18,1.13,.18,iron);
      neon.box(x+s*7.43,1.55,z-3.21,.21,.25,.21,amber);
    }
    for(let j=-2;j<=2;j++) b.box(x+j*.98,.39,z-2.3,.87,.036,1.15,trim);
  }
}

export function fountains(ctx,{structure:b,neon}) {
  const jets=new Batch();
  for(const x of [-22,22]){
    const z=14.85;
    b.rod([x,.35,z],[x,.95,z],2.46,iron,32);
    b.rod([x,.95,z],[x,1.02,z],2.52,brass,32);
    b.rod([x,1.02,z],[x,1.04,z],2.28,glassStyle(0x125369,.35),32);
    jets.rod([x,1.044,z],[x,1.048,z],2.25,ice,32);
    b.rod([x,1.05,z],[x,1.22,z],.24,brass,12,.17);
    neon.rod([x,.83,z],[x,.875,z],2.475,amber,32);
    ctx.solid(x,.685,z,5,.67,5,{tag:'prop',r:2.5,roof:true});
    for(let i=0;i<10;i++) {
      const theta=i*Math.PI*.2;
      const point=u=>[x+Math.cos(theta)*(.15+u*1.88),1.04+5.9*u*(1-u),z+Math.sin(theta)*(.15+u*1.88)];
      for(let j=0;j<9;j++) jets.rod(point(j/9),point((j+1)/9),.029,ice,4,.024,false);
    }
    ctx.light(x,1.4,z,6,0x5dcee9,.85,.37);
  }
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:ctx.u.skyTime},
    vertexShader:`
      uniform float clock;
      varying float wave;
      varying float pool;
      void main(){
        vec3 p=position;
        float r=length(vec2(abs(p.x)-22.,p.z-14.85));
        pool=1.-step(1.05,p.y);
        wave=sin(29.*r-clock*12.);
        p.y+=(p.y-1.04)*.18*sin(clock*2.+abs(p.x)*.55);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float wave;
      varying float pool;
      void main(){
        float foam=pow(wave*.5+.5,5.);
        gl_FragColor=mix(vec4(.31,1.1,1.45,.43+.4*wave),
          vec4(.16,.73,1.,.12+.32*foam),pool);
      }`,
  });
  const water=new T.Mesh(jets.geometry(),mat);
  water.name='Plaza fountains';
  ctx.scene.add(water);
}
