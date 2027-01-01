import * as T from 'three';
import { Batch } from './geometry.js';
import { lettering } from './court.js';
import { metal, luminous, navy, brass, ice } from './metalwork.js';

// The entire fixture belongs to one destructible, including both map faces.
// Pairs share their two geometries and materials even while orbiting separately.
export function directory() {
  const frame = new Batch(), display = new Batch();
  frame.box(0,0.1,0,3.24,0.2,1.12,navy);
  frame.box(0,0.47,0,3.4,0.54,1.176,0x48586d);
  frame.box(0,0.75,0,3.4,0.045,1.2,brass);
  frame.box(0,0.8,0,3.38,0.068,1.18,navy);
  frame.box(0,1.98,0,3.24,2.34,0.35,navy);
  frame.box(0,3.14,0,3.4,0.12,0.55,brass);
  for (const s of [-1,1]) {
    frame.box(s*1.61,1.93,0,0.11,2.32,0.44,brass);
    display.box(0,0.225,s*0.593,3.2,0.035,0.014,0xffcf91);
    const rect = (x,y,w,h,color,depth = 0) => {
      const a = s*(x-w/2), b = s*(x+w/2), z = s*(0.183+depth*0.004);
      display.quad([a,y-h/2,z],[b,y-h/2,z],[b,y+h/2,z],[a,y+h/2,z],color);
    };
    rect(0,1.95,2.96,2.08,0x10233b);
    lettering(display,'ARC PLAZA',0,2.57,s*0.205,0.235,0xffdc97,s);
    rect(0,2.43,2.67,0.018,0xb39260,1);
    // Street grid and a highlighted walking route with three stops.
    for (let j=0;j<5;j++) {
      for (let i=0;i<4;i++) {
        const x = -1.18+j*0.332, y = 1.17+i*0.306;
        rect(x,y,0.269,0.233,(i+j)%3 ? 0x264565 : 0x345576,1);
      }
    }
    rect(-0.85,1.49,0.042,0.65,ice,2);
    rect(-0.51,1.8,0.72,0.042,ice,2);
    rect(-0.18,1.96,0.042,0.32,ice,2);
    for (const [i,c] of [ice,0xffbd64,0xb5ecbd].entries()) {
      const x = i===2 ? -0.18 : -0.85, y = [1.18,1.8,2.12][i];
      rect(x,y,0.154,0.154,0x14243b,3);
      rect(x,y,0.107,0.107,c,4);
      rect(0.51,2.13-i*0.39,0.09,0.09,c,1);
      lettering(display,['HALL','CAFE','SPIRE'][i],s*0.976,2.064-i*0.39,s*0.205,0.136,0xe4edeb,s);
    }
  }
  const group = new T.Group();
  group.add(metal(frame),luminous(display));
  return group;
}

export function plazaBeacon() {
  const frame = new Batch(), lens = new Batch();
  const drum = (b,y,h,r,R,m) => b.rod([0,y,0],[0,y+h,0],r,m,10,R);
  drum(frame,0,0.15,0.8,0.8,navy);
  drum(frame,0.15,0.7,0.74,0.63,0x546178);
  drum(frame,0.85,0.12,0.66,0.66,brass);
  drum(frame,0.97,0.29,0.59,0.25,navy);
  drum(frame,1.26,2.22,0.25,0.15,navy);
  drum(frame,3.48,0.17,0.21,0.47,brass);
  drum(lens,3.65,0.78,0.26,0.32,0xffd699);
  drum(frame,4.43,0.17,0.52,0.19,navy);
  for (let i=0; i<6; i++) {
    const a = i*Math.PI/3;
    const point = (r,y) => [r*Math.sin(a),y,r*Math.cos(a)];
    frame.rod(point(0.34,3.64),point(0.43,4.44),0.034,brass,5);
    frame.rod(point(0.735,0.15),point(0.63,0.85),0.034,brass,5);
  }
  const group = new T.Group();
  group.add(metal(frame),luminous(lens));
  return group;
}
