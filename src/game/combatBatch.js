import * as T from 'three';

import { boltShader } from './boltShader.js';

// Premultiplied smoke and additive plasma share a draw. Preserve the city's
// alpha channel, which the final pass reads as a silhouette mask.
export const STREAK = 0,
  PLUME = 1,
  SMOKE = 2,
  FIRE = 3,
  WAVE = 4,
  CHIP = 5,
  BOLT = 6,
  FLARE = 7,
  REACTOR = 8,
  PETAL = 9;
const vertexShader = `
attribute vec3 originPoint,tipPoint,tint;
attribute vec4 shape, motion;
attribute vec2 evolution;
varying vec2 coord;
varying vec3 ink;
varying vec4 style;
varying float visibility;
void main(){
  // Motion is analytical, independent of frame rate and integration steps.
  float age=shape.z*evolution.x;
  vec3 offset=motion.xyz*age;
  offset.y-=.5*motion.w*age*age;
  float radius=shape.x+evolution.y*shape.z*(2.-shape.z);
  vec3 a=(modelViewMatrix*vec4(originPoint+offset,1.)).xyz;
  vec3 b=(modelViewMatrix*vec4(tipPoint+offset,1.)).xyz;
  vec2 delta=b.xy-a.xy;
  float span=length(delta);
  vec2 along=span>.0001?delta/span:vec2(1.,0.);
  vec3 p=mix(a,b,uv.x);
  coord=uv*2.-1.;
  if(shape.y>8.5){
    p.xy+=coord*radius;
  }else if(shape.y>7.5){
    // Expand away from the chest. Keep the core visible when looking along it.
    float width=mix(min(radius,.36),radius,uv.x);
    p.xy+=vec2(-along.y,along.x)*coord.y*width;
  }else if(shape.y>6.5){
    // A screen-facing glint with a narrow footprint, including near the camera.
    p.xy+=coord*vec2(min(radius,max(0.,-p.z)*.28),.16);
  }else p.xy+=(along*coord.x+vec2(-along.y,along.x)*coord.y)*radius;
  gl_Position=projectionMatrix*vec4(p,1.);
  visibility=smoothstep(.5,2.2,-p.z);
  ink=tint;
  style=vec4(shape.yzw,span/max(.001,radius));
}`;
const fragmentShader = `
${boltShader}
varying vec2 coord;
varying vec3 ink;
varying vec4 style;
varying float visibility;
void main(){
  float kind=style.x, life=style.y, seed=style.z;
  vec2 q=coord;
  float fade=1.-life;
  float r=length(q);
  vec3 rgb=vec3(0.);
  float opacity=0.;
  if(kind<1.5){
    // Preserve round caps on short trails viewed end-on.
    float axial=max(0.,abs(q.x)*(1.+.5*style.w)-.5*style.w);
    float d=length(vec2(axial,q.y));
    float power=1.;
    if(kind>.5){
      float x=q.x*.5+.5;
      float taper=1.-.82*x;
      d=length(vec2(axial,(q.y+.075*x*sin(21.*x-seed))/taper));
      power=(1.-smoothstep(.08,1.,x))*(.86+.14*cos(26.*x-seed));
    }
    float hot=exp(-24.*d*d);
    rgb=(ink*exp(-3.8*d*d)+vec3(1.35,1.22,1.12)*hot)*fade*power*(1.-smoothstep(.72,1.,d));
  }else if(kind<3.5){
    float swirl=seed+life*4.;
    float rolls=sin(q.x*9.+swirl+sin(q.y*7.))*cos(q.y*8.-swirl)+.42*sin(q.x*21.+q.y*18.+swirl);
    r+=rolls*(.05+.075*life);
    if(kind<2.5){
      float density=ink.b>.64?.215:.56;
      opacity=density*(1.-smoothstep(.1,1.,r))*fade;
      rgb=ink*(.85+.23*rolls+.22*q.y)*opacity;
    }else{
      float heat=max(0.,1.-r)*fade;
      rgb=mix(ink,vec3(1.,.56,.085),smoothstep(.04,.48,heat))*heat*4.
          +vec3(2.7,2.45,1.85)*smoothstep(.32,.79,heat);
    }
  }else if(kind<4.5){
    float front=abs(r-.89);
    float ridge=exp(-front*90.)+.24*exp(-front*20.);
    rgb=ink*ridge*fade*fade*2.5;
  }else if(kind<5.5){
    float angle=seed+life*10.;
    vec2 chip=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q;
    float edge=max(abs(chip.x),abs(chip.y)*2.+.6*chip.x);
    opacity=(1.-smoothstep(.65,.9,edge))*(1.-smoothstep(.65,1.,life));
    rgb=(vec3(.042,.032,.043)+ink*exp(-6.*life)*(.6+step(.3,edge)*1.7))*opacity;
  }else if(kind<6.5){
    rgb=boltLight(q,style.w,ink,seed+life*15.)*(1.-smoothstep(.52,1.,life));
  }else if(kind<7.5){
    float edge=1.-smoothstep(.0,1.,abs(q.x));
    float line=exp(-6.*abs(q.y));
    rgb=(ink*line+vec3(.64)*line*line)*edge*fade;
  }else if(kind>8.5){
    float a=seed+life*7.;
    vec2 leaf=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
    leaf.x/=0.43+0.2*cos(a*2.);
    float notch=0.28*exp(-26.*leaf.x*leaf.x);
    float edge=length(vec2(leaf.x,leaf.y+notch));
    float mask=1.-smoothstep(.73,.92,edge);
    rgb=ink*mask*(1.5-.34*leaf.x)*smoothstep(0.,.36,fade);
  }else{
    float wave=sin(q.x*44.-life*31.);
    float d=abs(q.y+.035*wave);
    float core=exp(-49.*d*d);
    float halo=exp(-4.5*d*d)*(.72+.12*wave);
    rgb=(vec3(1.45,1.55,1.7)*core+ink*halo)*fade*fade;
  }
  gl_FragColor=vec4(rgb,opacity)*visibility;
}`;

export class CombatBatch {
  constructor(parent, capacity) {
    const geometry = new T.InstancedBufferGeometry(),
      quad = new T.PlaneGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('uv', quad.attributes.uv);
    const sizes = { originPoint: 3, tipPoint: 3, tint: 3, shape: 4, motion: 4, evolution: 2 };
    for (const [name, n] of Object.entries(sizes)) {
      geometry.setAttribute(
        name,
        new T.InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(T.DynamicDrawUsage),
      );
    }
    this.buffers = Object.values(geometry.attributes).filter((a) => a.isInstancedBufferAttribute);
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
    });
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.name = 'Combat effects';
    this.mesh.frustumCulled = false;
    this.mesh.userData.dynamic = true;
    this.mesh.visible = false;
    this.count = 0;
    parent.add(this.mesh);
  }
  add(kind, a, b, radius, tint, life, seed, particle = null) {
    const data = this.mesh.geometry.attributes;
    if (this.count >= data.shape.count) return;
    const i = this.count++;
    data.originPoint.setXYZ(i, a.x, a.y, a.z);
    data.tipPoint.setXYZ(i, b.x, b.y, b.z);
    data.tint.setXYZ(i, tint.r, tint.g, tint.b);
    data.shape.setXYZW(i, radius, kind, life, seed);
    if (particle) {
      const v = particle.velocity;
      data.motion.setXYZW(i, v.x, v.y, v.z, particle.gravity);
      data.evolution.setXY(i, particle.duration, particle.growth);
    } else {
      data.motion.setXYZW(i, 0, 0, 0, 0);
      data.evolution.setXY(i, 0, 0);
    }
  }
  flush() {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count)
      for (const buffer of this.buffers) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, this.count * buffer.itemSize);
        buffer.needsUpdate = true;
      }
    this.count = 0;
  }
}
