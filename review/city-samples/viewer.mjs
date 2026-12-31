import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createArcWorld } from '../../src/game/arcWorld.js';
import { boatGeometry } from '../../src/arcCity/boatModels.js';
import { river } from '../../src/arcCity/water.js';
import { appearance, makeCrowd } from '../../src/arcCity/crowd.js';
import { previousWalker } from './legacy.mjs';

export async function show(files) {
  const city=await createArcWorld(document.querySelector('canvas'));
  city.applyQuality('high');
  const {camera,scene,renderer}=city;
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const samples=new T.Group();
  scene.add(samples);
  const [courier,estate,launch,prior,wardrobe]=await Promise.all(files.map(async data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const gltf=await loader.parseAsync(bytes.buffer,'');
    const group=new T.Group();
    group.add(gltf.scene);
    samples.add(group);
    const mixer=new T.AnimationMixer(gltf.scene);
    const clips=gltf.animations.map(clip=>mixer.clipAction(clip));
    return {group,mixer,clips,model:gltf.scene,gltf};
  }));
  wardrobe.group.visible=false;
  const line=new T.Group(), priorLine=new T.Group();
  samples.add(line,priorLine);
  for(const group of [line,priorLine]){
    group.rotation.y=-Math.PI/2;
    group.position.set(26,0,136.55);
  }
  const people=Array.from({length:160},(_,id)=>({
    look:appearance(id),dir:1,x:(id%3)*.14,z:(3.5-id%8)*.91,deck:.22,
  }));
  const crowd=makeCrowd(line,people,{courier:courier.gltf,wardrobe:wardrobe.gltf});
  const original=Array.from({length:8},()=>{
    const group=new T.Group();
    priorLine.add(group);
    return previousWalker(group);
  });
  let first=0;
  const nextGroup=document.querySelector('#next');
  function populate(){
    nextGroup.textContent='Next 8  ·  '+(first+1)+'–'+(first+8)+' / '+people.length;
    original.forEach((actor,i)=>{
      Object.assign(actor.people[0],people[first+i],{phase:0,walk:0,index:first+i});
      actor.update(0);
    });
  }
  nextGroup.onclick=()=>{first=(first+8)%people.length;populate();};
  populate();
  const oldBoat=new T.Mesh(boatGeometry('runabout',true),
    new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
  samples.add(oldBoat);
  // Isolate one existing walker for the before view without spawning traffic.
  const pedestrian=new T.Group();
  const old=previousWalker(pedestrian);
  samples.add(pedestrian);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enablePan=false;
  controls.minDistance=1.2;
  controls.maxDistance=23;
  controls.maxPolarAngle=Math.PI*.52;
  const focus=new T.Vector3();
  let before=false,paused=false,view='Street',motion=1,t=0;
  function select(next) {
    view=next;
    nextGroup.hidden=view!=='Crowd';
    t=0;
    for(const a of courier.clips) a.stop();
    courier.clips[motion].reset().play();
    launch.clips[0].play();
    const boat=view==='Harbour', close=view==='Walker', car=view==='Drive';
    focus.set(26,boat?.84:1.14,boat?168:close||view==='Crowd'?136.55:car?129.4:134.4);
    controls.target.copy(focus);
    camera.position.copy(focus).add(new T.Vector3(...(boat?[6,3.3,12]:
      view==='Crowd'?[.35,.68,8.36]:car?[4,1.36,6.5]:close?[1.83,.45,3.14]:[3,1.13,7.55])));
    camera.fov=(close?36:35)*Math.max(1,Math.min(2,1.42/camera.aspect));
    camera.updateProjectionMatrix();
    controls.update();
    for (const b of document.querySelectorAll('button[data-view]'))
      b.setAttribute('aria-pressed',String(b.dataset.view===view));
  }
  for(const b of document.querySelectorAll('button[data-view]')) b.onclick=()=>select(b.dataset.view);
  document.querySelector('#motion').onchange=e=>{motion=+e.target.value;select('Walker');};
  document.querySelector('#compare').onclick=e=>{
    before=!before; e.target.textContent=before?'Showing before':'Showing after';
    e.target.setAttribute('aria-pressed',String(!before));
  };
  document.querySelector('#pause').onclick=e=>{paused=!paused;e.target.textContent=paused?'Play':'Pause';};
  function resize() {city.resize(innerWidth,innerHeight);camera.fov=(view==='Walker'?36:35)*Math.max(1,Math.min(2,1.42/camera.aspect));camera.updateProjectionMatrix();}
  window.addEventListener('resize',resize);resize();
  // The tyre turns by distance travelled. Both versions follow the same path.
  function roll(model,dx,turn) {
    model.traverse(o=>{
      if(o.name.startsWith('Steer')) o.rotation.y=turn;
      if(/^Wheel[FB][RL]$/.test(o.name)) o.rotation.z=-dx/.395;
    });
  }
  const shadowMap=new T.DataTexture(new Uint8Array(64*64*4),64,64);
  const pixels=shadowMap.image.data;
  for(let i=0;i<4096;i++) pixels[4*i+3]=Math.round(185*Math.max(0,1-((i%64-32)/32)**4-((Math.floor(i/64)-32)/32)**4)**2);
  shadowMap.magFilter=T.LinearFilter;shadowMap.needsUpdate=true;
  function shadow(w,d) {
    const o=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
      map:shadowMap,transparent:true,depthWrite:false}));
    o.rotation.x=-Math.PI/2;
    scene.add(o);
    return o;
  }
  const under=shadow(6.2,2.72), feet=shadow(1.1,.6);
  const wakes=[];
  for (const s of [-1,1]) {
    const points=[], colors=[], indices=[];
    for(let j=0;j<=32;j++) {
      const z=s*(1.13+j*.099);
      for(const k of [-1,0,1]){
        points.push(-3.85-j*.45,.032,z+k*(.21+j*.019));
        colors.push(.65,.88,1,k===0?.77*(1-j/32):0);
      }
      const i=j*3;
      if(j) for(const a of [i-3,i-2])indices.push(a,a+1,a+3,a+1,a+4,a+3);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,4));geo.setIndex(indices);
    const wake=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,
      depthWrite:false,side:T.DoubleSide}));
    scene.add(wake);wakes.push(wake);
  }
  select('Crowd');
  document.querySelector('output').remove();
  let last=performance.now();
  function frame(now) {
    const dt=paused?0:Math.min(.06,(now-last)/1000); last=now;t+=dt;
    const boat=view==='Harbour',drive=view==='Drive',walk=view==='Walker';
    const person=walk||view==='Street',car=drive||view==='Street'||view==='Crowd';
    line.visible=view==='Crowd'&&!before;
    priorLine.visible=view==='Crowd'&&before;
    if(line.visible){
      crowd.begin();
      for(let i=first;i<first+8;i++){
        people[i].idle=(t/3+i*.731)%1;
        crowd.draw(people[i],64,26);
      }
      crowd.finish();
    }
    const speed=[0,1.32,4.4][motion];
    const step=walk?(t*speed+8)%16-8:0;
    const x=walk?26+step:25.19;
    const dx=drive?(t*4+17)%34-17:0;
    const boatX=26+(t*5+32)%64-32;
    const target=boat?boatX:walk?x:26-dx;
    camera.position.x+=target-controls.target.x;
    controls.target.x=target;
    controls.update();
    courier.group.visible=person&&!before;
    pedestrian.visible=person&&before;
    courier.group.position.set(x,.22,136.55);
    pedestrian.position.copy(courier.group.position);
    Object.assign(old.people[0],{x:0,z:0,deck:0,left:-1,right:1,dir:1,phase:walk?step*4.75:0,
      panic:motion===2?1:0,walk:walk&&speed?1:0});
    if(pedestrian.visible)old.update(t,0);
    if(person) courier.mixer.setTime(walk?t:.04);
    feet.visible=person;feet.position.set(x,.236,136.55);
    under.visible=car;
    for(const obj of [estate,prior]) {
      obj.group.visible=car&&before===(obj===prior);
      obj.group.position.set(drive?26-dx:26.79,.034,drive?129.4:132.28);
      obj.group.rotation.y=Math.PI;
      if(obj.group.visible)roll(obj.model,dx,drive?.13*Math.sin(t*2):0);
      under.position.copy(obj.group.position);
    }
    launch.group.visible=boat&&!before;oldBoat.visible=boat&&before;
    launch.group.position.set(boatX,river.level,168);
    oldBoat.position.copy(launch.group.position);
    oldBoat.position.y+=.055*Math.sin(t*Math.PI/2);
    for(const wake of wakes){
      wake.visible=boat;
      wake.position.copy(launch.group.position);
      wake.scale.x=1+Math.sin(t*4)*.044;
    }
    if(boat) launch.mixer.setTime(t);
    city.update(dt,t,1);
    city.render(t,dt,controls.target,samples);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
