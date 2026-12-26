import * as T from 'three';

// One camera-facing strip per beam. Its end vertices are at the projectile
// position even when viewed at a grazing angle.
const beamVertex = `
  attribute vec3 startPoint, endPoint, energy;
  attribute vec2 params;
  varying vec3 lightColor;
  varying vec2 strip;
  varying float clock;
  void main(){
    vec3 a=(modelViewMatrix*vec4(startPoint,1.)).xyz;
    vec3 b=(modelViewMatrix*vec4(endPoint,1.)).xyz;
    vec3 axis=b-a;
    vec3 side=cross(axis,a);
    side=dot(side,side)<.000001?vec3(1.,0.,0.):normalize(side);
    vec3 p=mix(a,b,uv.y);
    float width=min(.52,.16+abs(p.z)*.0035);
    p+=side*(uv.x*2.-1.)*width;
    gl_Position=projectionMatrix*vec4(p,1.);
    strip=vec2(uv.x*2.-1.,uv.y*length(axis));
    lightColor=energy*params.x;
    clock=params.y;
  }`;
const beamFragment = `
  varying vec3 lightColor;
  varying vec2 strip;
  varying float clock;
  float hash(float x){return fract(sin(x*12.9898)*43758.5453);}
  float noise(float u){
    float x=floor(u), f=fract(u);
    return mix(hash(x),hash(x+1.),f*f*(3.-2.*f));
  }
  void main(){
    // Two sliding noise bands in world metres keep the texture moving
    // toward the impact as the beam grows.
    float n=noise(strip.y*2.1-clock*41.);
    float stream=noise(strip.y*.55-clock*15.);
    float d=abs(strip.x+.04*(n-.5));
    float core=1.-smoothstep(.035,.14+.045*n,d);
    float halo=exp(-d*(4.4-stream))*smoothstep(0.,.28,1.-d);
    float flicker=.94+.06*sin(clock*117.);
    vec3 hot=vec3(1.8,1.92,2.)*core*max(max(lightColor.r,lightColor.g),lightColor.b);
    gl_FragColor=vec4(flicker*(hot+lightColor*halo*(1.55+.7*n)),1.);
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
