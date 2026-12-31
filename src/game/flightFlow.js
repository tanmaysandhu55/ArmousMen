import { Vector3, MathUtils, Color } from 'three';
import { PLUME, STREAK } from './combatBatch.js';
import { river } from '../arcCity/water.js';

const {smoothstep, clamp} = MathUtils;
const turnAxis = new Vector3();

// Rotate a fraction of the existing momentum into a forward turn. Keep all
// thrust, braking, coast drag, boost cost and speed caps in the controller.
export function carve(velocity, direction, boosted, dt) {
  const speed = velocity.length();
  if (speed < 16 || dt <= 0) return;
  const cosine = clamp(velocity.dot(direction) / speed, -1, 1);
  if (cosine < -.35 || cosine > .99999) return;
  turnAxis.crossVectors(velocity, direction).normalize();
  const response = smoothstep(speed,16,57) * smoothstep(cosine,-.35,.15);
  const rate = boosted ? 1.48 : 2.2;
  const angle = Math.acos(cosine) * (1 - Math.exp(-rate * response * dt));
  velocity.applyAxisAngle(turnAxis,Math.min(angle,dt * 1.6));
}

export function boostPulse(age) {
  return smoothstep(age,0,.09) * (1-smoothstep(age,.09,.54));
}

export function aboveChannel(x,z) {
  if (z <= river.north + 1 || (z >= river.south - 1 && x <= river.mouth + 1)) return false;
  return Math.abs(x - river.bridgeX) > 12;
}

// Draw the suction cone, wingtip vortices and twin spray fans in the existing
// combat batch. No projectiles, persistent emitters or extra draws.
export class FlightFlow {
  constructor(){
    this.origin = new Vector3();
    this.forward = new Vector3();
    this.right = new Vector3();
    this.up = new Vector3();
    this.a = new Vector3();
    this.b = new Vector3();
    this.color = new Color();
    this.foam = new Color(1.32,1.81,2.2);
  }
  draw(p,fx) {
    if (!p.jetFlight || p.grounded || p.powers?.cloak || p.isDying || p.meteor?.phase) return;
    const speed = p.velocity.length();
    if (speed < 20) return;
    const {origin,forward,right,up,a,b,color,foam} = this;
    forward.copy(p.velocity).normalize();
    right.set(Math.cos(p.yaw),0,-Math.sin(p.yaw));
    if (Math.abs(forward.dot(right))>.95) right.set(-Math.sin(p.yaw),0,-Math.cos(p.yaw));
    up.crossVectors(right,forward).normalize();
    right.crossVectors(forward,up).normalize();
    origin.copy(p.position);
    origin.y += 1.04;
    color.set(p.vfxProfile?.ribbonColor ?? p.armor.colors.glow).lerp(foam,.58);

    const pulse = boostPulse(p.boostAge ?? 1);
    if (pulse > 0) {
      const n = fx.low ? 12 : 24;
      const radius = .4 + p.boostAge*3.2;
      const back = .4 + p.boostAge*4;
      for (let i=0; i<n; i++) {
        const angle = i*2*Math.PI/n, x=Math.cos(angle), y=Math.sin(angle);
        a.copy(origin).addScaledVector(right,x*.29).addScaledVector(up,y*.29);
        b.copy(origin).addScaledVector(forward,-back).addScaledVector(right,radius*x).addScaledVector(up,radius*y);
        fx.batch.add(PLUME,a,b,.11,color,1-.46*pulse,angle);
      }
    }
    const turn = clamp(p.turnRate || 0,-2.6,2.6);
    const pressure = smoothstep(speed,28,90)*Math.min(1,Math.abs(turn)*.65 + (p.boosting ? .36 : 0));
    if (pressure>0) {
      const n=fx.low ? 4 : 8;
      for(let side=-1;side<=1;side+=2){
        const arm = side===1 ? p.parts.armR : p.parts.armL;
        arm.shoulder.getWorldPosition(a);
        a.addScaledVector(right,.19*side);
        for(let i=1;i<=n;i++){
          const k=i/n;
          b.copy(a).addScaledVector(forward,-speed*.097/n)
            .addScaledVector(right,(side*.53 + turn*k*1.52)/n)
            .addScaledVector(up,Math.sin(5*k+fx.clock*8)*.13/n);
          fx.batch.add(STREAK,a,b,.051*(1-.7*k),color,1-.68*pressure*(1-k),0);
          a.copy(b);
        }
      }
    }

    const altitude = p.position.y-river.level;
    const horizontal = Math.hypot(p.velocity.x,p.velocity.z);
    if (altitude<0 || altitude>=7 || horizontal<=20 || !aboveChannel(origin.x,origin.z)) return;
    const spray = (1-smoothstep(altitude,1,7))*smoothstep(horizontal,20,65);
    forward.y=0;
    forward.normalize();
    right.set(-forward.z,0,forward.x);
    const n=fx.low ? 5 : 11;
    for(let side=-1;side<=1;side+=2){
      for(let j=0;j<n;j++){
        const k=(j/n+fx.clock*1.8)%1;
        a.copy(origin).addScaledVector(forward,-k*horizontal*.13).addScaledVector(right,side*(.38+3.4*k));
        if (!aboveChannel(a.x,a.z)) continue;
        a.y=river.level+.06;
        b.copy(a).addScaledVector(right,side*(.33+.38*k)).addScaledVector(forward,-.62);
        b.y+=spray*(1-k)*(.44+.22*Math.sin(j*13+fx.clock*19));
        fx.batch.add(PLUME,a,b,.28+.48*k,foam,1-.75*spray*(1-k),j);
      }
    }
  }
}
