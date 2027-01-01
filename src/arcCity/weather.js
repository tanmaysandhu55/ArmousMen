import * as T from 'three';
import { createAmbience } from './ambience.js';
import { makeRng } from './palette.js';
import { MULTIVERSE_THEMES } from '../game/multiverse.js';

// Sunset warmth, night, rain and storm strength. Times are simulated seconds.
export const conditions = {
  day:[0,0,0,0], sunset:[1,.12,0,0], night:[0,1,0,0],
  rain:[.08,.54,.82,0], storm:[0,.84,1,1],
};
const cycle = [[0,'sunset'],[25,'sunset'],[73,'night'],[90,'night'],[112,'rain'],
  [137,'storm'],[158,'rain'],[184,'day'],[216,'day'],[240,'sunset']];
export function climateAt(t,mode='auto') {
  if (Object.hasOwn(conditions,mode)) return [...conditions[mode]];
  const time=((t%240)+240)%240;
  const i=cycle.findIndex(([end])=>end>time);
  const [start,a]=cycle[i-1], [end,b]=cycle[i];
  const u=T.MathUtils.smoothstep(time,start,end);
  return conditions[a].map((v,k)=>T.MathUtils.lerp(v,conditions[b][k],u));
}

// World-space drops wrap around the camera. Rotation and forward motion both
// produce parallax, while the GPU moves the entire shower in one draw.
function shower(stage) {
  const random=makeRng(702);
  const lines=new Float32Array(4200*6);
  for(let i=0;i<lines.length;i+=6) {
    const x=random()*40, y=random()*28, z=random()*40;
    lines.set([x,y,z,x,y,z],i);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(lines,3));
  const rain=new T.LineSegments(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{clock:stage.u.time,weather:stage.u.weather},
    vertexShader: String.raw`
      uniform float clock;
      uniform vec4 weather;
      varying float opacity;
      void main(){
        vec3 size=vec3(40.,28.,40.);
        vec3 drift=vec3(2.7+weather.y*3.,-23.,1.35);
        vec3 offset=mod(position+drift*clock-cameraPosition,size)-size*.5;
        vec3 p=cameraPosition+offset;
        float d=length(offset);
        opacity=weather.y*.46*(1.-smoothstep(7.,19.,d))*smoothstep(1.,3.,d)*smoothstep(.1,.65,p.y);
        p+=drift*float(gl_VertexID%2)*.022;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:'varying float opacity; void main(){ gl_FragColor=vec4(.68,.82,1.,opacity); }',
  }));
  rain.name='Arc City rain';
  rain.frustumCulled=false;
  rain.visible=false;
  stage.scene.add(rain);
  return rain;
}

const themes=MULTIVERSE_THEMES.map(theme=>({
  sun:new T.Color(theme.sunColor), fill:new T.Color(theme.skyColor),
  ground:new T.Color(theme.groundColor), avenue:new T.Color(theme.avenueColor),
  bounce:new T.Color(theme.bounceColor),
}));
export function createWeather(stage,lights,reduced=matchMedia('(prefers-reduced-motion: reduce)')) {
  const {u,scene,camera}=stage;
  const rain=shower(stage);
  const {sunLight,fillLight,avenueFill,warmBounce}=lights;
  const sunset=new T.Color(0xff9550), blue=new T.Color(0x93c1ff), stormMist=new T.Color(0x344961);
  const dayMist=new T.Color(0xb1bcd4), eveningMist=new T.Color(0xd69e96);
  const nightMist=new T.Color(0x232c52), canyonMist=new T.Color(0xd57953);
  let audio,enabled=false;
  let mode='auto', time=0, current=climateAt(0), thunder=0;
  const presets=['auto',...Object.keys(conditions)];
  function select(choice,snap=false) {
    if (!presets.includes(choice)) return;
    mode=choice;
    if(snap || reduced.matches) current=climateAt(time,mode);
  }
  const requested=new URLSearchParams(globalThis.location?.search).get('weather');
  select(requested,true);
  function tint(color,key,neon,desert) {
    color.copy(themes[0][key]).lerp(themes[1][key],neon/Math.max(.00001,1-desert)).lerp(themes[2][key],desert);
  }
  function update(dt,world) {
    const still=reduced.matches;
    const before=time;
    if(!still) time+=dt;
    const goal=climateAt(time,mode);
    const rate=still ? 1 : 1-Math.exp(-dt*1.35);
    for(let i=0;i<4;i++) current[i]+=(goal[i]-current[i])*rate;
    const base=world?.currWeights;
    const daylight=base?.x ?? 1, neon=base?.y ?? 0, desert=base?.z ?? 0;
    const warm=current[0]*daylight, night=current[1]*daylight;
    const wet=current[2]*(1-desert), storm=current[3]*(1-desert);
    const phase=time%14;
    // One diffuse pulse per storm interval, followed by delayed thunder.
    const flash=still ? 0 : storm*Math.exp(-(((phase-5)/.28)**2));
    if(storm>.28 && before%14<6.4 && phase>=6.4) thunder++;
    const altitude=camera.position.y;
    const cloudBase=117-32*wet+6*Math.sin(camera.position.x*.034+time*.1)+4*Math.cos(camera.position.z*.07);
    const cloud=T.MathUtils.smoothstep(altitude,cloudBase-12,cloudBase+3)*
      (1-T.MathUtils.smoothstep(altitude,cloudBase+7,cloudBase+20));
    u.weather.value.set(warm,wet,flash,cloud);
    u.skyTime.value=time;
    u.themeWeights.value.set(daylight-night,neon+night,desert);
    u.night.value=.09+.82*(neon+night)+.045*desert;
    tint(sunLight.color,'sun',neon,desert);
    sunLight.color.lerp(sunset,warm).lerp(blue,night);
    sunLight.intensity=(3.55-1.1*neon+.1*desert-2.84*night)*(1-.71*wet)+flash*1.65;
    tint(fillLight.color,'fill',neon,desert);
    tint(fillLight.groundColor,'ground',neon,desert);
    fillLight.color.lerp(blue,night);
    fillLight.intensity=1.95-.9*night+.15*neon+flash*1.8;
    tint(avenueFill.color,'avenue',neon,desert);
    avenueFill.intensity=1.65+.7*neon+.6*desert-.97*night;
    tint(warmBounce.color,'bounce',neon,desert);
    warmBounce.color.lerp(sunset,warm).lerp(blue,night);
    warmBounce.intensity=1.1+.65*neon+.6*desert-.56*night;
    scene.fog.color.copy(dayMist).lerp(eveningMist,warm*.72).lerp(nightMist,night+neon)
      .lerp(canyonMist,desert).lerp(stormMist,wet*.62).lerp(dayMist,cloud*.68).addScalar(flash*.15);
    scene.fog.density=.00235+wet*.0028+cloud*.017;
    u.mist.value.copy(scene.fog.color);
    scene.environmentIntensity=1.14+.38*neon-.18*desert-.57*night;
    rain.visible=!still && wet>.035 && altitude<cloudBase+16;
    rain.geometry.setDrawRange(0,stage.quality.key==='low'?2600:stage.quality.key==='medium'?5200:8400);
  }
  return {update,select,
    toggleAudio(sound) {
      if(!enabled) {
        sound.ensureContext();
        if(!sound.ctx?.createStereoPanner) return false;
        audio ??= createAmbience(sound);
      }
      enabled=!enabled;
      if(!enabled) audio.mute();
      return enabled;
    },
    get audible(){return enabled;},
    listen(transit,paused=false,train) {
      if(enabled) {
        if(paused) audio.mute();
        else audio.update(stage,transit,thunder,train);
      }
    },
    get mode(){return mode;},get thunder(){return thunder;},
    next(){select(presets[(presets.indexOf(mode)+1)%presets.length]);return mode;}};
}
