import * as T from 'three';
import { Batch } from './geometry.js';
import { matStyle, glowStyle } from './palette.js';
import { lettering } from './court.js';
import { coach, service, trainStep } from './mobility.js';

const level=-17, axis=-68;
const steel=matStyle(0x364357,'iron'), tile=matStyle(0x98a1ae), black=matStyle(0x141b2d);
const cream=matStyle(0xffefcb);
const gold=glowStyle(0xffb957,1.15), white=glowStyle(0xc0f3ff,1.6);

// A second service below the viaduct, rendered only from the platform camera.
export function platformGeometry() {
  const b=new Batch();
  b.box(0,-.26,2,348,.5,14,black);
  b.box(0,6.6,2,348,.3,14,steel);
  for(const s of [-1,1]){
    b.box(0,3.2,2+s*6.85,348,6.6,.3,black);
    b.box(s*173,3.2,2,.4,6.6,14,black);
    b.box(0,.05,s*.87,348,.09,.12,tile);
  }
  for(let x=-172;x<=172;x+=2) b.box(x,.025,0,.26,.05,2.7,steel);
  for(const x of [-131,131]) {
    const accent=matStyle(x<0?0x167771:0x994352);
    b.box(x,.5,5.18,58,1,6.78,steel);
    b.box(x,1.015,2.16,58,.03,.48,gold);
    b.box(x,3.2,-4.36,58,6,.26,tile);
    b.box(x,3.2,-4.17,58,1.35,.16,accent);
    for(let k=-28;k<=28;k+=2) {
      b.box(x+k,1.014,5.36,1.98,.032,5.8,tile);
      b.box(x+k,2.98,-4.05,.025,5.6,.03,steel);
      for(let i=0;i<6;i++) b.box(x+k+i*.32-.81,1.042,2.16,.14,.026,.34,cream);
      if(k%8!==0)continue;
      b.box(x+k,3.76,6.32,.65,5.49,.65,steel);
      b.box(x+k,3.78,6.32,.7,.47,.7,accent);
      b.box(x+k,6.12,2.04,.36,.65,12.92,steel);
      for(const z of [-2.4,3.9,7.2]) b.box(x+k,5.72,z,7.94,.09,.23,white);
      for(const z of [2.77,6.08]) b.box(x+k,5.21,z,.047,1.35,.047,steel);
      b.box(x+k,4.46,4.42,.14,1,3.84,black);
      b.box(x+k,4.06,4.42,.15,.08,3.84,gold);
      const label=new Batch();
      lettering(label,x<0?'PIER':'SPIRE',0,4.26,0,.42,white);
      // Face the incoming platform camera along the track.
      const positions=label.data.position;
      for(let j=0;j<label.indexCount;j+=3) {
        const point=i=>{
          const p=label.indices[i]*3;
          return [x+k-.076,positions[p+1],4.45+positions[p]];
        };
        b.tri(point(j),point(j+1),point(j+2),white);
      }
      b.box(x+k-.076,4.48,3.02,.025,.49,.49,accent);
      b.box(x+k-.092,4.48,3.02,.02,.055,.32,gold);
      for(const s of [-1,1]) b.beam([x+k-.092,4.48,3.19],[x+k-.092,4.48+s*.12,3.07],.036,.039,gold);
      lettering(b,x<0?'PIER':'SPIRE',x+k,2.89,-4,.59,white);
      b.box(x+k+3,1.28,7.13,3.4,.48,.74,accent);
      b.box(x+k+3,1.74,7.46,3.4,.62,.14,steel);
    }
  }
  return b.geometry();
}

export function createSubway(city,suspendFlight,guide) {
  const {camera,scene,stage}=city;
  const dialog=document.createElement('dialog');
  dialog.id='underground';
  dialog.setAttribute('aria-label','Underground metro');
  dialog.innerHTML='<strong></strong><button class="station">Change platform</button><form method="dialog"><button>Back to flight &#8599;</button></form>';
  document.body.append(dialog);
  const enter=document.createElement('button');
  enter.id='metro-view';
  enter.textContent='Metro';
  enter.title='Visit the underground platforms';
  guide.append(enter);
  const saved=camera.clone(false);
  let line,mesh,clock=0;
  function station(side) {
    line=service();
    line.x=side*131;
    line.dir=-side;
    dialog.querySelector('strong').textContent=side<0?'Pier Station':'Spire Station';
    camera.clearViewOffset();
    camera.fov=67;
    camera.position.set(line.x-12,level+2.68,axis+5.45);
    camera.lookAt(line.x-2,level+2.48,axis+.95);
    camera.updateProjectionMatrix();
    stage.cut();
  }
  enter.onclick=()=>{
    suspendFlight();
    if(!mesh){
      mesh=new T.Mesh(platformGeometry(),stage.material({name:'Metro platform'}));
      mesh.position.set(0,level,axis);
      scene.add(mesh);
    }
    saved.copy(camera,false);
    guide.hidden=true;
    dialog.showModal();
    mesh.visible=true;
    station(-1);
  };
  dialog.querySelector('.station').onclick=()=>station(camera.position.x<0?1:-1);
  dialog.addEventListener('close',()=>{
    mesh.visible=false;
    saved.aspect=camera.aspect;
    camera.copy(saved,false);
    camera.updateProjectionMatrix();
    stage.cut();
    guide.hidden=false;
  });
  const coaches=Array.from({length:4},()=>({kind:coach.kind,z:axis,railHeight:level,heading:0}));
  return {
    get active(){return dialog.open;},
    render(dt,t){
      const step=Math.min(dt,.08);
      clock+=step;
      trainStep(line,step);
      for(const [i,car] of coaches.entries()) {
        car.x=line.x+(i-1.5)*coach.spacing;
        car.door=line.door;
      }
      city.transit.platform(coaches,line,clock,step);
      stage.render(t+clock,step,camera.position,null);
      city.weather.listen(city.transit,false,line);
    },
  };
}
