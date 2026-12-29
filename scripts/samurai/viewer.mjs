import {portable} from './portable.mjs';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createPreview,step} from './poses.mjs';
const el=id=>document.getElementById(id);
const stage=el('stage');
const models=JSON.parse(el('collection').textContent);
const keys=Object.keys(models);
const buttons=attr=>[...document.querySelectorAll('[data-'+attr+']')];
function pressed(attr,key){
  for(const b of buttons(attr)) b.setAttribute('aria-pressed',String(b.dataset[attr]===key));
}
function bytes(id){return Uint8Array.from(atob(models[id].data),c=>c.charCodeAt(0));}
let current=keys[0];
function describe(id){
  current=id;
  const {colors}=models[id];
  el('name').textContent=id;
  document.documentElement.style.setProperty('--color',colors.glow);
  el('index').textContent='0'+(keys.indexOf(id)+1)+'   /   04';
  pressed('suit',id);
}
el('save').onclick=async()=>{
  const id=current;
  const data=await portable(bytes(id),id,JSON.parse(el('maps').textContent));
  const url=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}));
  const a=document.createElement('a');
  a.href=url;a.download=id+'.glb';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
};
async function setup(){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.85;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  stage.prepend(renderer.domElement);
  const camera=new T.PerspectiveCamera(32,1,.025,65);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true;controls.autoRotateSpeed=1.1;
  controls.minDistance=.53;controls.maxDistance=14;
  const pmrem=new T.PMREMGenerator(renderer);
  const room=new RoomEnvironment();
  // Tall reflected light cards describe bevels on lacquer and bare metal.
  for(const [x,y,z,w,h,k] of [[-4,2,3,1.1,6,6],[4,1,-2,.65,5,8],[1,4,3,4,.6,4]]){
    const card=new T.Mesh(new T.PlaneGeometry(w,h),
      new T.MeshBasicMaterial({color:new T.Color(k,k,k),side:T.DoubleSide}));
    card.position.set(x,y,z);
    card.lookAt(0,0,0);
    room.add(card);
  }
  const environment=pmrem.fromScene(room,.025).texture;
  room.dispose();pmrem.dispose();
  const suits={};
  for(const id of keys){
    const entry=await createPreview(id,models[id].colors,bytes(id).buffer);
    const {scene}=entry;
    scene.environment=environment;scene.environmentIntensity=.70;
    // The game carries two local suit lights. Studio lighting replaces
    // those unoccluded point sources for the rotating inspection view.
    entry.player.coreLight.visible=entry.player.backLight.visible=false;
    scene.add(new T.HemisphereLight(0xd4e6ff,0x55465d,.42));
    for(const [x,y,z,c,k] of [[-3,5,4,0xffe6c9,3.9],[4,1,2,0xbadfff,.73],[2,4,-4,0x8ebfff,4.7],[-3,1,-4,0xffc08a,2.1]]){
      const light=new T.DirectionalLight(c,k);
      light.position.set(x,y,z);scene.add(light);
      if(z===4){
        entry.key=light;
        light.target.position.set(0,1,.45);
        scene.add(light.target);
        light.shadow.mapSize.set(1536,1536);
        Object.assign(light.shadow.camera,{left:-1.94,right:1.94,top:1.94,bottom:-1.94,near:.1,far:12});
        light.shadow.camera.updateProjectionMatrix();
        light.shadow.normalBias=.003;
        light.shadow.bias=-.00013;
      }
    }
    suits[id]=entry;
  }
  let mode='idle',view='front',detail='high',active,paused=false;
  function spin(on){
    controls.autoRotate=on;
    el('spin').setAttribute('aria-pressed',String(on));
  }
  controls.addEventListener('start',()=>spin(false));
  el('spin').onclick=()=>spin(!controls.autoRotate);
  function frame(){
    const flight=mode==='flight',close=view==='helmet';
    const target=controls.target;
    if(close){
      active.player.parts.head.getWorldPosition(target);
      target.y+=flight ? 0 : .055;
    }else target.set(0,flight ? .52 : 1.19,flight ? .83 : 0);
    const r=close?Math.max(1.86,1.64/camera.aspect):Math.max(5.22,3.4/camera.aspect);
    const yaw=view==='back'?Math.PI-.28:-.32;
    const tilt=flight ? .73 : .064;
    camera.position.set(Math.sin(yaw)*Math.cos(tilt)*r,Math.sin(tilt)*r,Math.cos(yaw)*Math.cos(tilt)*r).add(target);
    controls.update();
    pressed('view',view);
  }
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;
    quality();
    renderer.setSize(w,h);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    frame();
  }
  function quality(){
    active.asset.setQuality(detail);
    active.key.castShadow=detail==='high';
    renderer.shadowMap.enabled=active.key.castShadow;
    const targetRatio=Math.min(2,Math.max(1.4,devicePixelRatio||1));
    const limit=Math.sqrt(3300000/Math.max(1,stage.clientWidth*stage.clientHeight));
    renderer.setPixelRatio(detail==='low'?Math.min(1,limit):Math.min(targetRatio,limit));
    el('quality').textContent=detail==='high'?'High detail':'Low detail';
  }
  function pause(value){
    paused=value;
    el('pause').textContent=value?'Play':'Pause';
  }
  function select(id){
    describe(id);
    active=suits[id];
    active.pose(mode);
    pause(false);quality();
    for(const [key,value] of Object.entries(active.armor.colors)){
      el(key).value=value;
      el(key).oninput=()=>{
        active.armor.colors[key]=el(key).value;
        active.player.applyArmor(active.armor);
      };
    }
  }
  for(const b of buttons('suit')) b.onclick=()=>select(b.dataset.suit);
  for(const b of buttons('view')) b.onclick=()=>{view=b.dataset.view;spin(false);frame()};
  for(const b of buttons('mode')) b.onclick=()=>{
    mode=b.dataset.mode;pause(false);
    active.pose(mode);pressed('mode',mode);
    view=mode==='flight'?'back':mode==='visor'?'helmet':'front';
    spin(false);frame();
  };
  el('pause').onclick=()=>pause(!paused);
  el('quality').onclick=()=>{detail=detail==='high'?'low':'high';quality()};
  el('reset').onclick=()=>{
    active.armor.colors={...models[current].colors};active.player.applyArmor(active.armor);
    select(current);
  };
  select(current);resize();spin(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  pressed('mode',mode);
  window.addEventListener('resize',resize);
  el('loading').hidden=true;
  el('tools').disabled=false;
  let last=performance.now(),acc=0,n=0,start=last;
  function update(time){
    const dt=Math.min(.075,(time-last)/1000);
    last=time;acc+=dt;
    while(acc>=step){
      if(!paused) active.animate();
      acc-=step;
    }
    controls.update(dt);renderer.render(active.scene,camera);
    n++;
    if(time-start>800){
      el('metrics').textContent=Math.round(1000*n/(time-start))+' FPS   /   '+renderer.info.render.triangles.toLocaleString()+' triangles   /   '+renderer.info.render.calls+' draws';
      n=0;start=time;
    }
    requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}
describe(current);
setup().catch(error=>{
  console.error(error);
  el('loading').hidden=false;
  el('loading').textContent='3D preview unavailable. '+error.message+' You can still save each GLB.';
  for(const b of buttons('suit'))b.onclick=()=>describe(b.dataset.suit);
});
