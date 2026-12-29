import * as T from 'three';
import {dress} from './finish.mjs';
import {loadVanguard} from '../../src/game/vanguard.js';
import {ARMOR_PRESETS,cloneArmor} from '../../src/game/armors.js';
import {IronManPlayer} from '../../src/game/player.js';

const silent=new Proxy({}, {get:()=>()=>{}});
const origin=new T.Vector3();
const camera=new T.PerspectiveCamera();
export const step=1/60;

export async function createPreview(id,colors,bytes) {
  const asset=await loadVanguard(bytes);
  const scene=new T.Scene();
  const armor=cloneArmor(ARMOR_PRESETS.find(s=>s.id==='mk4-vanguard'));
  armor.colors={...colors};
  const player=new IronManPlayer(scene,silent,silent,null,asset);
  player.applyArmor(armor);
  dress(player,id);
  let mode='idle';
  function animate() {
    const flight=mode==='flight';
    if(mode==='idle') player.animator.updateIdle(step,player.parts,player.rig,player.materials);
    else {
      player.grounded=player.wasGrounded=!flight;
      player.fixedStep(step,{forward:flight,boost:flight,firing:mode==='aim'},camera,[]);
      player.position.copy(origin);
      player.currPhysicsPos.copy(origin);
      player.prevPhysicsPos.copy(origin);
      player.consumeCombatEvents();
    }
    if(mode==='idle'||mode==='visor'){
      // The inspection stance clears the skirt and exposes the bracers.
      const {armL,armR,legL,legR}=player.parts;
      armL.shoulder.rotation.z=-.151;
      armR.shoulder.rotation.z=.158;
      legL.leg.rotation.z=-.086;
      legR.leg.rotation.z=.071;
      armL.elbow.rotation.x=-.16;
      armR.elbow.rotation.x=-.125;
    }
    player.rig.rotation.y=0;
  }
  function pose(next){
    mode=next;
    player.reset(origin);
    player.respawnAnimTimer=0;
    player.visorDropTimer=0;
    player.jetFlight=mode==='flight';
    player.grounded=player.wasGrounded=!player.jetFlight;
    player.velocity.set(0,0,player.jetFlight?-50:0);
    for(let i=0;i<32;i++) animate();
    if(mode==='visor') player.triggerVisorDrop();
  }
  pose('idle');
  return {id,asset,player,scene,armor,animate,pose};
}
