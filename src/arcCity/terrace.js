import { lettering } from './court.js';
import { tileUV } from './atlas.js';
import { matStyle, glowStyle, makeRng } from './palette.js';
import { TAU } from './metalwork.js';

const bronze = matStyle(0xce995c, 'iron'), iron = matStyle(0x233247, 'iron');
const oak = matStyle(0xbb7751, 'wood'), walnut = matStyle(0x85442c, 'wood');
const porcelain = matStyle(0xf2dfc0), amber = glowStyle(0xffc488, 1.18);
const paving = matStyle(0x78838e), soil = matStyle(0x332630);

// Two sheltered espresso bars at the original market footprints.
export function cafe(ctx, { structure:b, neon, signs, models }, side) {
  const x = side*21, z = -4, y = 0.35;
  const enamel = matStyle(side > 0 ? 0x226264 : 0x743544, 'iron');
  const box = (u,h,v,w,height,d,m) => b.box(x+u,y+h,z+v,w,height,d,m);
  box(0,0.1,0,4.28,0.2,2.07,iron);
  box(0,0.6,0,4.4,0.8,2.15,enamel);
  box(0,1.03,0,4.54,0.09,2.31,bronze);
  box(0,1.115,0,4.56,0.08,2.32,porcelain);
  box(0,1.98,-1,4.39,1.91,0.18,iron);
  for (const s of [-1,1]) {
    box(s*2.095,1.97,0.96,0.127,1.89,0.126,bronze);
    box(s*2.095,2.31,-0.01,0.095,0.094,1.93,bronze);
    box(s*2.095,1.32,-0.01,0.095,0.094,1.93,bronze);
    box(s*2.095,2.66,-0.76,0.15,0.45,0.15,bronze);
  }
  box(0,2.875,0,4.72,0.15,2.56,enamel);
  box(0,2.965,0,4.75,0.04,2.59,bronze);
  box(0,2.99,0,4.58,0.024,2.41,iron);
  for (let i=-6;i<=6;i++) box(i*0.347,3.011,0,0.028,0.019,2.39,enamel);
  for (const s of [-1,1]) {
    box(0,2.886,s*1.29,1.62,0.375,0.067,iron);
    lettering(neon,'CAFE',x,y+2.80,z+s*1.332,0.228,amber,s);
    for (const dx of [-1.52,1.52]) box(dx,2.91,s*1.29,1.21,0.025,0.028,bronze);
  }
  box(0,2.78,0,4.57,0.061,2.38,oak);
  neon.box(x,y+2.738,z+0.57,4.14,0.035,0.08,amber);
  neon.box(x,y+0.226,z+1.08,4.28,0.035,0.022,amber);
  signs.quad([x-1.21,y+1.53,z-0.88],[x+1.21,y+1.53,z-0.88],
    [x+1.21,y+2.59,z-0.88],[x-1.21,y+2.59,z-0.88],
    glowStyle(0xffffff,1.1),tileUV(2,0,4,2));
  const first = b.indexCount;
  for (let i=-16;i<=16;i++) {
    box(i*0.13,0.61,1.082,0.096,0.67,0.035,i%3 ? oak : walnut);
    box(i*0.13,1.97,-1.103,0.082,1.55,0.037,walnut);
  }
  for (const s of [-1,1]) {
    for (let i=-7;i<=7;i++) box(s*2.21,0.6,i*0.134,0.035,0.68,0.098,oak);
    for (let i=0;i<3;i++) {
      box(s*1.67,1.46+i*0.47,-0.69,0.72,0.046,0.44,oak);
      for (const k of [-1,0,1]) {
        const u=x+s*1.67+k*0.21, h=y+1.49+i*0.47;
        b.rod([u,h,z-0.64],[u,h+0.203,z-0.64],0.08,k ? enamel : porcelain,7);
        b.rod([u,h+0.203,z-0.64],[u,h+0.235,z-0.64],0.085,bronze,7);
      }
    }
    b.beam([x+s*2.1,y+2.36,z+0.94],[x+s*1.7,y+2.78,z+0.94],0.073,0.073,bronze);
  }
  // Brass coffee machine, two group heads, porcelain cups and a pastry stand.
  box(-1.19,1.42,0.12,1.13,0.53,0.47,iron);
  box(-1.19,1.335,0.38,1.03,0.287,0.055,enamel);
  box(-1.19,1.69,0.22,1.17,0.23,0.66,bronze);
  box(-1.19,1.19,0.52,1.17,0.064,0.41,iron);
  for (const u of [-1.46,-0.94]) {
    box(u,1.52,0.462,0.17,0.12,0.14,iron);
    b.rod([x+u,y+1.225,z+0.482],[x+u,y+1.38,z+0.482],0.068,porcelain,9,0.103);
    b.rod([x+u,y+1.69,z+0.55],[x+u,y+1.69,z+0.57],0.078,iron,10);
  }
  // Small takeaway cups beside the register.
  for (let i=0; i<3; i++) {
    const u=x-0.34+i*0.212;
    b.rod([u,y+1.155,z+0.395],[u,y+1.415,z+0.395],0.072,porcelain,8,0.098);
    b.rod([u,y+1.24,z+0.395],[u,y+1.33,z+0.395],0.084,enamel,8,0.095);
    b.rod([u,y+1.415,z+0.395],[u,y+1.45,z+0.395],0.105,iron,8,0.099);
  }
  for (let i=0;i<3;i++) {
    const h=1.155+0.188*i, u=x+1.03;
    b.rod([u,y+h,z+0.4],[u,y+h+0.04,z+0.4],0.51-i*0.083,porcelain,14);
    for (let j=0;j<6;j++) {
      const a=j*TAU/6, r=0.37-i*0.075;
      b.sphere(u+r*Math.cos(a),y+h+0.105,z+0.4+r*Math.sin(a),0.112,0.071,0.108,
        (i+j)%2 ? oak : matStyle(0xdd9345),6,3);
    }
  }
  b.rod([x+1.03,y+1.16,z+0.4],[x+1.03,y+1.68,z+0.4],0.029,bronze,6);
  models?.trim(b,first,x,y+1.55,z,3,0.4);
  ctx.solid(x,y+1.51,z,4.46,3.02,2.28,{tag:'building',grip:true,roof:true});
  ctx.contact(x,y+0.014,z,3.32,1.88,0.63);
  ctx.light(x,y+2,z+1.22,6,0xffbb73,0.69,y+0.017);
}

export function planting(ctx, {structure:b,neon,models}, x, z) {
  b.box(x,0.445,z,3.53,0.19,1.16,iron);
  b.box(x,0.73,z,3.72,0.43,1.28,paving);
  b.box(x,0.955,z,3.76,0.065,1.3,bronze);
  b.box(x,0.99,z,3.59,0.036,1.15,soil);
  for (const s of [-1,1]) neon.box(x,0.532,z+s*0.646,3.52,0.026,0.019,amber);
  const first = b.indexCount;
  for (let i=-5; i<=5; i++) b.box(x+i*0.334,0.736,z,0.019,0.362,1.289,iron);
  const seed = makeRng(147+x*13+z*31);
  const greens = [0x326255,0x608d58,0x87a861,0x346450,0x214e45];
  for (let i=0;i<18;i++) {
    const u=x+(i%9-4)*0.38, v=z+(i<9?-0.215:0.215);
    for (let k=0;k<10;k++) {
      const a=k*2.4+seed(), c=Math.cos(a), s=Math.sin(a);
      const h=0.21+seed()*0.29, r=0.13+seed()*0.22;
      const root=[u,1,v], tip=[u+c*r,1+h,v+s*r];
      const left=[u+c*r*0.42-s*0.089,1+h*0.7,v+s*r*0.42+c*0.089];
      const right=[u+c*r*0.42+s*0.089,1+h*0.7,v+s*r*0.42-c*0.089];
      const ridge=[u+c*r*0.48,1+h*0.84,v+s*r*0.48];
      b.quad(ridge,root,left,tip,greens[k%5]);
      b.quad(ridge,tip,right,root,greens[(k+1)%5]);
    }
    if (i%3 === 0) {
      const h=1.48+seed()*0.14;
      b.rod([u,1,v],[u,h,v],0.012,greens[2],4);
      for (let k=0;k<5;k++) {
        const a=k*TAU/5, c=Math.cos(a), s=Math.sin(a);
        b.tri([u,h-0.055,v],[u+0.09*c,h+0.034,v+0.09*s],
          [u+0.082*c-0.08*s,h+0.085,v+0.082*s+0.08*c],i%2 ? 0xff8667 : 0xffc84e);
      }
    }
  }
  models?.trim(b,first,x,1,z,3,0.52);
  ctx.contact(x,0.364,z,2.7,1.18,0.64);
  ctx.solid(x,0.86,z,3.76,1.02,1.3,{tag:'building',grip:true,roof:true});
}

export function bench(ctx, b, x, z) {
  const back = Math.sign(x);
  for (const s of [-1,1]) {
    const v = z+s*0.86;
    b.box(x,0.389,v,0.56,0.078,0.14,iron);
    b.box(x,0.596,v,0.13,0.36,0.11,iron);
    b.box(x,0.731,v,0.62,0.077,0.114,bronze);
    b.beam([x+back*0.28,0.72,v],[x+back*0.395,1.24,v],0.067,0.098,iron);
    b.box(x,0.988,v,0.64,0.055,0.082,bronze);
    b.box(x-back*0.26,0.877,v,0.052,0.21,0.07,iron);
  }
  for (let i=-2;i<=2;i++) b.box(x+i*0.12,0.8,z,0.104,0.068,2.26,i%2 ? walnut : oak);
  for (let i=0;i<3;i++) b.box(x+back*(0.262+i*0.027),0.946+i*0.132,z,0.075,0.113,2.26,oak);
  ctx.contact(x,0.364,z,0.98,1.78,0.49);
  ctx.solid(x,0.592,z,0.59,0.484,2.26,{tag:'prop',grip:true,roof:true});
  ctx.solid(x+back*0.308,1.037,z,0.15,0.406,2.26,{tag:'prop',grip:true,roof:true});
}

export function treeGrate(b,x,y,z) {
  const point = (r,a,h) => [x+r*Math.cos(a), y+h, z+r*Math.sin(a)];
  for (let i=0; i<32; i++) {
    const a=i*TAU/32, q=(i+1)*TAU/32;
    const segment=(inner,outer,m,h=0.012,end=q) =>
      b.quad(point(inner,a,h),point(inner,end,h),point(outer,end,h),point(outer,a,h),m);
    segment(0.2,0.97,iron);
    segment(0.97,1.015,bronze);
    segment(0.38,0.9,paving,0.019,a+0.055);
  }
}
