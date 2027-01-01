import * as T from 'three';
import { cityMaterial } from './finish.js';
import { screenPipeline } from './screen.js';
import { addSky } from './sky.js';
import { Batch } from './geometry.js';

// Local sun shadows follow the player in small increments. Never rebuild the
// depth atlas when switching tiers, and skip the entire pass on Low.
export function localSun(renderer, sun, scene) {
  scene.add(sun.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias = 0.072;
  sun.shadow.bias = -0.00025;
  sun.shadow.autoUpdate = false;
  const direction=sun.position.clone().normalize();
  let frame=0, previous, rig;
  return (focus,actor,preset)=>{
    const enabled=preset.key!=='low';
    if(actor && actor!==rig){
      rig=actor;
      rig.traverse(o=>{ if(o.isMesh && !o.material.transparent) o.castShadow=true; });
    }
    sun.castShadow=enabled;
    if(enabled && (preset!==previous || sun.target.position.distanceToSquared(focus)>144 || frame++ % preset.shadowInterval===0)){
      const span=preset.key==='high'?92:60;
      const eye=sun.shadow.camera;
      Object.assign(eye,{left:-span,right:span,bottom:-span,top:span,near:1,far:660});
      eye.updateProjectionMatrix();
      const step=2*span/sun.shadow.mapSize.x;
      sun.target.position.copy(focus).divideScalar(step).round().multiplyScalar(step);
      sun.position.copy(sun.target.position).addScaledVector(direction,320);
      sun.shadow.needsUpdate=true;
    }
    previous=preset;
  };
}

// Bake soft pools of light and contact shade into two inexpensive ground layers.
function groundLayer(scene, additive) {
  const batch=new Batch();
  function spot(x,y,z,w,d,strength,color){
    const shade=new T.Color(color).multiplyScalar(strength);
    batch.quad([x-w,y,z+d],[x+w,y,z+d],[x+w,y,z-d],[x-w,y,z-d],shade);
  }
  function finish(){
    if(!batch.count) return;
    const mat=new T.ShaderMaterial({
      vertexColors:true,transparent:true,depthWrite:false,
      blending:additive?T.AdditiveBlending:T.NormalBlending,
      vertexShader:`varying vec3 rgb; varying vec2 p;
        void main(){rgb=color;p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 rgb; varying vec2 p;
        void main(){
          float falloff=pow(max(0.,1.-length(p)),2.);
          gl_FragColor=${additive?'vec4(rgb,.32*falloff)':'vec4(0.,0.,0.,rgb.r*falloff)'};
        }`,
    });
    scene.add(new T.Mesh(batch.geometry(),mat));
  }
  return {spot,finish};
}

export function createStage(renderer,quality){
  // Count the city, shadow atlas and every screen pass as a single frame.
  renderer.info.autoReset=false;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(58,1,.09,4200);
  const u={
    time:{value:0}, weather:{value:new T.Vector4()}, skyTime:{value:0}, sun:{value:new T.Vector3(.26,.36,-.94).normalize()},
    themeWeights:{value:new T.Vector3(1,0,0)}, night:{value:.1},
    curtainFx:{value:new T.Vector4(0,0,0,0)}, wind:{value:0},
    mist:{value:new T.Color(0xcca2a7)},
  };
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const screen=screenPipeline(renderer,hdr,u);
  const shade=groundLayer(scene,false), lights=groundLayer(scene,true);
  const ticks=[];
  let held=false;
  const stage={
    renderer,scene,camera,u,quality,shapes:[],screen,
    solid(x,y,z,w,h,d,options){ stage.shapes.push({x,y,z,w,h,d,...options}); },
    contact(x,y,z,w,d,strength){shade.spot(x,y,z,w,d,strength,0xffffff);},
    light(x,y,z,r,color,power,floorY=.052){if(y<10) lights.spot(x,floorY,z,r*.45,r*.45,power,color);},
    material(options){return cityMaterial(stage,options);},
    finish(){shade.finish();lights.finish();},
    tick(callback){ ticks.push(callback); },
    cut(){held=false;},
    resize(width,height){
      const w=Math.max(1,Math.round(width)), h=Math.max(1,Math.round(height));
      renderer.setSize(w,h,false);
      screen.resize(w,h);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      held=false;
    },
    render(t,dt,focus,actor){
      renderer.info.reset();
      u.time.value=t;
      for(const tick of ticks) tick(t,dt,camera);
      stage.shadows(focus,actor);
      screen.render(scene,camera,held && stage.holdImpact);
      held=true;
    },
  };
  stage.skies=addSky(stage,hdr);
  return stage;
}
