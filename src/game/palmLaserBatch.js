import * as T from 'three';

import { boltShader } from './boltShader.js';

// Keep the swept contact point and trim only the visible tail.
const beamVertex = `
  attribute vec3 startPoint, endPoint, energy;
  attribute vec2 params;
  varying vec3 lightColor;
  varying vec2 coord;
  varying vec3 profile;
  void main(){
    vec3 axis=endPoint-startPoint;
    vec3 tail=endPoint-axis*min(1.,3.8/max(.001,length(axis)));
    vec3 a=(modelViewMatrix*vec4(tail,1.)).xyz;
    vec3 b=(modelViewMatrix*vec4(endPoint,1.)).xyz;
    vec2 delta=b.xy-a.xy;
    float span=length(delta);
    vec2 along=span>.0001?delta/span:vec2(1.,0.);
    float width=clamp(.26-b.z*.003,.26,.5);
    vec3 p=mix(a,b,uv.x);
    coord=uv*2.-1.;
    p.xy+=(along*coord.x+vec2(-along.y,along.x)*coord.y)*width;
    gl_Position=projectionMatrix*vec4(p,1.);
    profile=vec3(span/width,params.y*70.,params.x*smoothstep(.5,2.2,-p.z));
    lightColor=energy;
  }`;
const beamFragment = `
  ${boltShader}
  varying vec3 lightColor;
  varying vec2 coord;
  varying vec3 profile;
  void main(){
    gl_FragColor=vec4(boltLight(coord,profile.x,lightColor,profile.y)*profile.z,1.);
  }`;

const sparkVertex = `
  attribute vec3 centerPoint, tail, energy;
  attribute float size;
  varying vec2 coord;
  varying vec3 lightColor;
  void main(){
    vec4 p=modelViewMatrix*vec4(centerPoint,1.);
    vec2 axis=(mat3(modelViewMatrix)*tail).xy;
    float span=length(axis);
    vec2 along=span>.0001?axis/span:vec2(1.,0.);
    coord=uv*2.-1.;
    p.xy+=along*(coord.x*(size+.5*span)-.5*span)+vec2(-along.y,along.x)*coord.y*size;
    lightColor=energy;
    gl_Position=projectionMatrix*p;
  }`;
const sparkFragment = `
  varying vec2 coord;
  varying vec3 lightColor;
  void main(){
    float r=dot(coord,coord);
    float glow=max(0.,1.-r);
    gl_FragColor=vec4(lightColor*glow*glow*(.25+1.75*exp(-r*14.)),1.);
  }`;

// Two draw calls for all shots and sparks. Preserve the scene mask in alpha.
function batch(parent, capacity, attributes, vertexShader, fragmentShader) {
  const geo = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry();
  geo.setIndex(quad.index);
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  for (const [key, size] of Object.entries(attributes)) {
    geo.setAttribute(
      key,
      new T.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(
        T.DynamicDrawUsage,
      ),
    );
  }
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.dynamic = true;
  parent.add(mesh);
  const buffers = Object.keys(attributes).map((key) => geo.attributes[key]);
  return {
    mesh,
    geo,
    data: geo.attributes,
    finish(count) {
      geo.instanceCount = count;
      mesh.visible = count > 0;
      if (count) for (const buffer of buffers) buffer.needsUpdate = true;
    },
  };
}

export class PalmLaserBatch {
  constructor(parent, capacity) {
    this.beams = batch(
      parent,
      capacity,
      { startPoint: 3, endPoint: 3, energy: 3, params: 2 },
      beamVertex,
      beamFragment,
    );
    this.sparks = batch(
      parent,
      capacity * 24,
      { centerPoint: 3, tail: 3, energy: 3, size: 1 },
      sparkVertex,
      sparkFragment,
    );
    this.reset();
  }
  reset() {
    this.lines = 0;
    this.dots = 0;
  }
  beam(a, b, tint, life, time) {
    const i = this.lines++,
      data = this.beams.data;
    data.startPoint.setXYZ(i, a.x, a.y, a.z);
    data.endPoint.setXYZ(i, b.x, b.y, b.z);
    data.energy.setXYZ(i, tint.r, tint.g, tint.b);
    data.params.setXY(i, life, time);
  }
  spark(p, tint, radius, power, velocity = null) {
    const i = this.dots++,
      data = this.sparks.data;
    data.centerPoint.setXYZ(i, p.x, p.y, p.z);
    if (velocity) data.tail.setXYZ(i, velocity.x * 0.016, velocity.y * 0.016, velocity.z * 0.016);
    else data.tail.setXYZ(i, 0, 0, 0);
    data.energy.setXYZ(i, tint.r * power, tint.g * power, tint.b * power);
    data.size.setX(i, radius);
  }
  finish() {
    this.beams.finish(this.lines);
    this.sparks.finish(this.dots);
  }
}
