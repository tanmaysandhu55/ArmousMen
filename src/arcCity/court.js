import { glassStyle, glowStyle, makeRng, matStyle } from './palette.js';

const bronze = matStyle(0xc39760, 'iron');
const blue = matStyle(0x233247, 'iron');
const warm = glowStyle(0xffdba0, 1.09);
const ink = matStyle(0x273748);
const seam = matStyle(0x545969);
const slate = [0x515e71, 0x4b586b, 0x536073].map(c => matStyle(c));
const stone = [0xadb0ae, 0xaaaeb0, 0xb6b5ad, 0xadb2b6, 0xb1b3b1].map(c => matStyle(c));

// Flush paving in the structural batch. The joints and inlays share edges
// with the slabs, including under the compass, so no stacked coplanar faces.
export function paveCourt(batch, y) {
  const rng = makeRng(377);
  const corners = [[-36,-48],[-36,28],[36,28],[36,-48]];
  for (let i = 0; i < 4; i++) {
    const [x,z] = corners[i], [u,v] = corners[(i+1)%4];
    batch.quad([x,y,z],[x,y-.7,z],[u,y-.7,v],[u,y,v],slate[0]);
  }
  const panel = (x, u, z, v, m) =>
    batch.quad([x,y,z],[x,y,v],[u,y,v],[u,y,z],m);
  // Dark borders bracket the two shopping walks. A matching axial carpet
  // connects the tower doors to the back of the core.
  for (let row = 0; row < 48; row++) {
    const z = -48 + row * 1.6, v = Math.min(z+1.6,28);
    const end = v - 0.018;
    panel(-36,36,end,v,seam);
    const cross = row === 17 || row === 30 || row === 45;
    for (const side of [-1,1]) {
      const strip = (a,b,m) => side > 0 ? panel(a,b,z,end,m) : panel(-b,-a,z,end,m);
      for (let lane = 0; lane < 6; lane++) {
        const start = 6*lane, finish = start+6;
        const border = lane === 2 || lane === 5 || (lane === 0 && z < -16);
        const limit = border ? finish-0.48 : finish;
        // Stagger alternate courses, retaining full-width stones at the edges.
        let x = start;
        while (x < limit) {
          const u = Math.min(limit, x + (x === start && row%2 ? 1 : 2));
          const colors = cross || (lane === 0 && z < -16) ? slate : stone;
          strip(x,x+0.018,seam);
          strip(x+0.018,u,colors[Math.floor(rng()*colors.length)]);
          x = u;
        }
        if (border) {
          strip(limit,limit+0.08,slate[1]);
          strip(limit+0.08,limit+0.138,bronze);
          strip(limit+0.138,finish,ink);
        }
      }
    }
  }
}

// Single-stroke brass lettering, used on both the building and its maps.
// Each string of digits encodes x/y pairs on a 4 by 6 grid.
const glyphs = {
  A:['002640','1131'], F:['000646','0333'], H:['0006','0343','4640'], R:['00063645443303','2340'], C:['46060040'],
  S:['460603434000'], P:['00063645443303'], I:['0646','2620','0040'],
  E:['46060040','0333'], L:['060040'], Z:['06460040'],
};
export function lettering(batch, text, x, y, z, height, style, face = 1) {
  const scale = height/6, advance = scale*6.25;
  const left = -(text.length-1)*advance/2 - 2*scale;
  for (let i = 0; i < text.length; i++) {
    for (const path of glyphs[text[i]] ?? []) {
      const p = k => [x + face*(left+i*advance+Number(path[k])*scale),y+Number(path[k+1])*scale,z];
      for (let j=2; j<path.length; j+=2) {
        const a = p(j-2), b = p(j);
        const angle = Math.atan2(b[1]-a[1],b[0]-a[0]);
        const dx = Math.sin(angle)*height*0.055, dy = -Math.cos(angle)*height*0.055;
        // Extend the strokes slightly so neighbouring ends meet at corners.
        a[0] += dy*0.67;
        a[1] -= dx*0.67;
        b[0] -= dy*0.67;
        b[1] += dx*0.67;
        batch.quad([a[0]+dx,a[1]+dy,z],[b[0]+dx,b[1]+dy,z],
          [b[0]-dx,b[1]-dy,z],[a[0]-dx,a[1]-dy,z],style);
      }
    }
  }
}

// Paired fan palms frame the doors outside the main approach.
function palm(ctx, b, x, z, models) {
  const ring = (y,h,r,top,m) => b.rod([x,y,z],[x,y+h,z],r,m,12,top);
  ring(0.35,0.13,0.51,0.51,bronze);
  ring(0.48,0.78,0.43,0.627,blue);
  ring(1.26,0.08,0.64,0.64,bronze);
  ring(1.34,0.017,0.584,0.584,ink);
  ctx.contact(x,0.366,z,1.22,1.14,0.51);
  ctx.solid(x,0.85,z,1.13,1,1.13,{tag:'prop',grip:true,roof:true});
  const first = b.indexCount;
  const leaves = [0x387263,0x7eab6a,0x326052,0x54885a];
  for (let i=0;i<30;i++) {
    const a = i*2.4, c = Math.cos(a), s = Math.sin(a);
    const point = (r,h,w=0) => [x+r*c-w*s,h,z+r*s+w*c];
    const f = i/30, r = 0.99-f*0.78, h = 1.87+f*1.32;
    const root=point(0.17,1.34), ridge=point(r*0.57,h);
    const tip=point(r,h+f*0.74-0.32);
    for (const d of [-1,1]) {
      // Split across the fold so the halves meet only along the midrib.
      const edge = point(r*0.59,h-0.126,d*0.126);
      if (d < 0) b.quad(ridge,root,edge,tip,leaves[(i+3)%4]);
      else b.quad(ridge,tip,edge,root,leaves[(i+1)%4]);
    }
  }
  models?.trim(b,first,x,2,z,3,0.66);
}

export function spireEntry(ctx, {structure: b, neon, models}, z) {
  // A shallow curtain wall laid directly against the existing solid podium.
  b.box(0,2.5,z+0.045,13.2,4.3,0.09,blue);
  for (const s of [-1,1]) {
    for (let i=0; i<4; i++) {
      const x=s*(i+0.5)*1.6;
      b.box(x,1.95,z+0.105,1.52,3.12,0.06,glassStyle(i<2 ? 0x25405a : 0x38576d,0.14));
      b.box(x,4.05,z+0.105,1.52,0.91,0.065,glassStyle(0x625247,0.24));
      if (i || s > 0) b.box(s*i*1.6,2.48,z+0.15,0.067,4.22,0.09,bronze);
      b.box(x,0.49,z+0.15,1.54,0.19,0.065,bronze);
      b.box(x,1.66,z+0.15,1.52,0.054,0.025,bronze);
      if (i<2) {
        const handle = s*(1.6+(i?0.15:-0.15));
        b.rod([handle,1.12,z+0.245],[handle,2.18,z+0.245],0.039,bronze,8);
        for (const h of [1.22,2.08]) b.box(handle,h,z+0.19,0.054,0.055,0.14,bronze);
      }
    }
    for (const x of [3.23,6.44]) {
      b.box(s*x,2.47,z+0.18,0.18,4.24,0.19,blue);
      neon.box(s*x,2.55,z+0.28,0.047,3.72,0.022,warm);
    }
    b.box(s*7.4,2.46,z+1.04,1.56,4.22,0.078,blue);
    for (let i=0; i<8; i++) b.box(s*(6.83+i*0.16),2.45,z+1.06,0.084,4.2,0.15,bronze);
    for (let i=0; i<5; i++) {
      const x=s*(0.8+i*1.52);
      b.box(x,4.61,z+2.4,0.11,0.09,3.72,bronze);
      neon.box(x,4.555,z+2.4,0.058,0.028,2.95,warm);
    }
    // Silvered chevrons and a warm transom pick up the gallery's silhouette.
    for (let i=0;i<3;i++) {
      const u = s*4.82, h = 2.08+i*0.24;
      for (const sign of [-1,1]) {
        b.beam([u,h,z+0.215],[u+sign*0.74,h+0.38,z+0.215],0.042,0.038,bronze);
      }
    }
    neon.box(s*3.24,4.46,z+0.195,6.3,0.038,0.025,warm);
    palm(ctx,b,s*6.46,z+3.54,models);
    ctx.light(s*3.25,3.9,z+2,8,0xffc887,0.56,0.366);
  }
  b.box(0,3.55,z+0.16,12.94,0.13,0.105,bronze);
  b.box(0,5.2,z+2.3,16,1.2,5.2,blue);
  for (const y of [4.67,5.73]) b.box(0,y,z+2.3,16.08,0.09,5.27,bronze);
  for (const s of [-1,1]) {
    neon.box(s*5.66,5.2,z+4.91,3.76,0.048,0.025,warm);
    for (let k=0;k<3;k++) {
      const x=s*(3.07+k*0.2);
      b.beam([x,4.99,z+4.93],[x+s*0.2,5.4,z+4.93],0.075,0.08,bronze);
    }
  }
  lettering(neon,'ARC SPIRE',0,4.93,z+4.934,0.56,warm);
}
