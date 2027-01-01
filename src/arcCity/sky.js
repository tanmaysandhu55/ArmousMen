import * as T from 'three';
import { makeRng } from './palette.js';

const skies = [
  // Zenith, horizon, sun, cloud light
  [0x3759a2, 0xffaf84, 0xffdb9c, 0xffb5a5],
  [0x081438, 0x8c498d, 0x66e6ff, 0x505cb3],
  [0x4994be, 0xff9d60, 0xffc878, 0xffdea1],
];

function cloudField() {
  const rng = makeRng(19071);
  const grid = Float32Array.from({length: 65536},rng);
  const at = (x,y) => grid[(x & 255) + 256 * (y & 255)];
  const {lerp, smoothstep} = T.MathUtils;
  return (x,y) => {
    const i = Math.floor(x), j = Math.floor(y);
    const a = smoothstep(x-i,0,1), b = smoothstep(y-j,0,1);
    return lerp(lerp(at(i,j),at(i+1,j),a),lerp(at(i,j+1),at(i+1,j+1),a),b);
  };
}

// Compute one periodic HDR panorama per world. The same radiance reaches
// the water, visible sky and the roughness-filtered metal reflections.
export function panorama(index, sun, hdr, width = 512) {
  const height = width/2, data = hdr ? new Uint16Array(width*height*4) : new Uint8Array(width*height*4);
  const [top, horizon, disk, cloud] = skies[index].map(h => new T.Color(h));
  const field = cloudField(), random = makeRng(6109);
  const ray = new T.Vector3(), color = new T.Color();
  const encode = hdr ? T.DataUtils.toHalfFloat : x => Math.min(255,x*255);
  for (let j=0; j<height; j++) {
    const lat = ((j+0.5)/height - 0.5)*Math.PI, y = Math.sin(lat);
    for (let i=0; i<width; i++) {
      const lon = ((i+0.5)/width - 0.5)*Math.PI*2;
      ray.set(Math.cos(lon)*Math.cos(lat), y, Math.sin(lon)*Math.cos(lat));
      const facing = Math.max(0,ray.dot(sun));
      color.lerpColors(horizon,top,1-Math.exp(-Math.abs(y)*3.8));
      if (y<0) color.multiplyScalar(0.12+0.88*Math.exp(y*11));
      else {
        const x = ray.x*8 + 71+index*39, z = ray.z*8 + y*34;
        const mist = field(x,z)*0.54+field(x*2,z*2)*0.27+field(x*4,z*4)*0.13+field(x*8,z*8)*0.06;
        const density = T.MathUtils.smoothstep(mist,0.49,0.76)*T.MathUtils.smoothstep(y,0.015,0.17);
        color.lerp(cloud,density*0.72);
        const glow = (0.6*facing**11+1.6*facing**220+13*facing**3400)*(1-density*0.86);
        color.r += disk.r*glow; color.g += disk.g*glow; color.b += disk.b*glow;
        if (index===1 && random()<0.004) color.addScalar(y*1.6);
      }
      const offset = 4*(j*width+i);
      data[offset]=encode(color.r); data[offset+1]=encode(color.g);
      data[offset+2]=encode(color.b); data[offset+3]=encode(1);
    }
  }
  const texture = new T.DataTexture(data,width,height,T.RGBAFormat,hdr ? T.HalfFloatType : T.UnsignedByteType);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.wrapS = T.RepeatWrapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const skyGLSL = `
  uniform sampler2D daySky, neonSky, desertSky;
  uniform vec3 themeWeights;
  uniform float skyTime;
  uniform vec4 weather;
  vec3 radiance(vec3 d) {
    vec2 st=vec2(atan(d.z,d.x)*.15915494,asin(clamp(d.y,-1.,1.))*.31830989)+.5;
    float elevation=smoothstep(.04,.34,d.y);
    // Keep the sun fixed against the shadow direction while the cloud deck drifts.
    float drift=elevation*(1.-smoothstep(.85,.98,dot(d,normalize(vec3(.26,.36,-.94)))));
    vec2 moving=st+vec2(.035*sin(.021*skyTime),.008*sin(.016*skyTime))*drift;
    vec3 day=texture2D(daySky,moving).rgb;
    vec3 colour=day*themeWeights.x+texture2D(neonSky,moving).rgb*themeWeights.y+
      texture2D(desertSky,moving).rgb*themeWeights.z;
    float horizon=exp(-abs(d.y)*3.8);
    colour+=vec3(.63,.13,.018)*weather.x*horizon;
    colour+=vec3(-.17,.14,.36)*horizon*max(0.,themeWeights.x-weather.x);
    float sunFacing=max(0.,dot(d,normalize(vec3(.26,.36,-.94))));
    colour+=vec3(1.,.61,.27)*weather.x*(pow(sunFacing,48.)*.7+smoothstep(.99979,.99987,sunFacing)*3.);
    vec3 cloud=vec3(.068,.107,.175)*(.6+min(1.,day.r))+weather.z*.42;
    return mix(mix(colour,cloud,weather.y*.84),vec3(.49,.6,.73),weather.w*.75);
  }`;

export function addSky(stage,hdr) {
  const {renderer,scene,u} = stage;
  const maps = skies.map((_,i)=>panorama(i,u.sun.value,hdr));
  const uniforms = {weather:u.weather,skyTime:u.skyTime,themeWeights:u.themeWeights,daySky:{value:maps[0]},neonSky:{value:maps[1]},desertSky:{value:maps[2]}};
  const sky = new T.Mesh(new T.SphereGeometry(1,48,24),new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false, uniforms,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww;}`,
    fragmentShader: skyGLSL+`
      varying vec3 dir;
      void main(){gl_FragColor=vec4(radiance(normalize(dir)),1.);}`,
  }));
  sky.frustumCulled=false;
  sky.renderOrder=1000;
  scene.add(sky);
  if (hdr) {
    const filter = new T.PMREMGenerator(renderer);
    const environments = maps.map(map=>filter.fromEquirectangular(map));
    filter.dispose();
    scene.environment=environments[0].texture;
    stage.tick(()=>{
      const w=u.themeWeights.value;
      scene.environment=environments[w.x>=w.y && w.x>=w.z ? 0 : w.y>w.z ? 1 : 2].texture;
    });
    sky.geometry.addEventListener('dispose',()=>environments.forEach(env=>env.dispose()));
  }
  sky.material.addEventListener('dispose',()=>maps.forEach(tex=>tex.dispose()));
  return uniforms;
}
