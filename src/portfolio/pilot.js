import { MathUtils, Vector3 } from 'three';
import { exhibits, WALL } from './exhibits.js';
import { flightProgress } from './itinerary.js';

const ease = MathUtils.smoothstep;
const angleTo = (a,b) => Math.atan2(Math.sin(b-a),Math.cos(b-a));

// The tour owns only the render pose. Rapier resumes at the exact handoff point.
export function createPilot(player,camera,sites) {
  const velocity = new Vector3(), tangent = new Vector3(), focus = new Vector3();
  const anchor = new Vector3(), eye = new Vector3(), aim = new Vector3();
  const up = new Vector3(0,1,0);
  let yaw = Math.PI, orbit = 0;
  return function pose(dt,stop,destination,leg,viewport,still) {
    const p = player.position;
    const t = leg ? leg.time/leg.seconds : 1;
    const u = flightProgress(t);
    const depart = ease(t,0,.26), arrive = ease(t,.69,1);
    const cruising = leg ? depart*(1-arrive) : 0;
    const framing = leg && t<.5 ? leg.from : stop;
    velocity.set(0,0,0);
    if (leg) {
      leg.curve.getPointAt(u,p);
      leg.curve.getTangentAt(u,tangent);
      const speed = leg.curve.getLength()/leg.seconds*Math.min(1,t*5,(1-t)*5)/.8;
      velocity.copy(tangent).multiplyScalar(speed);
    } else p.copy(destination);

    const plaza = framing.bay===undefined && framing.site===undefined;
    const grounded = plaza && !leg;
    const speed = velocity.length(), horizontal = Math.hypot(velocity.x,velocity.z);
    const direction = horizontal>.2 ? Math.atan2(-velocity.x,-velocity.z) : yaw;
    const facing = plaza ? Math.PI : -.23;
    const target = facing+angleTo(facing,direction)*cruising;
    const turn = angleTo(yaw,target);
    const snap = still || !dt && !leg;
    yaw += snap ? turn : turn*(1-Math.exp(-9*dt));
    const desiredOrbit = angleTo(0,direction)*cruising;
    orbit += snap ? angleTo(orbit,0) : angleTo(orbit,desiredOrbit)*(1-Math.exp(-5*dt));
    player.rig.rotation.y = yaw+Math.PI;
    const state = {
      grounded,jetFlight:!grounded,speed,horizSpeed:horizontal,velocityY:velocity.y,
      turnRate:MathUtils.clamp(turn*5,-3,3),vfxProfile:player.vfxProfile,
      flightHorizontalSpeed:34,maxFlightSpeed:48,
    };
    // The joint springs need small timesteps on slower devices and after a cut.
    const steps = snap ? 24 : Math.max(1,Math.ceil(dt*60));
    for (let i=0;i<steps;i++) {
      player.animator.update(snap ? 1/60 : dt/steps,state,player.parts,player.rig,player.materials);
    }

    const {width,height,left,top,fullWidth:w,fullHeight:h} = viewport;
    const bay = exhibits[framing.bay], site = sites[framing.site];
    // Frame the pilot in the foreground, with a sightline to the entire exhibit.
    eye.set(0,1.95,5.8);
    aim.set(0,1.6,0);
    let span = Math.max(4.6/width,4.4/height);
    if (bay) {
      eye.set(bay.x,10.55,-20.5).sub(anchor.copy(framing.position));
      aim.set(bay.x,WALL.y-.8,WALL.z).sub(anchor);
      span = Math.max((bay.width+2)/width,12.2/height);
    } else if (site) {
      const plan = framing.site===1;
      eye.set(1.85,plan ? 7.6 : 4.4,6.4);
      aim.set(1.85,.6,-6.2);
      span = Math.max(13/width,12.5/height);
    }
    const fov = 360/Math.PI*Math.atan(h*span/(2*eye.distanceTo(aim)));
    // Rotate both ends of the sightline together so the pilot stays framed
    // throughout a turn, even when a portrait viewport crops the sides.
    eye.lerp(anchor.set(0,2.95,5.6),cruising).applyAxisAngle(up,orbit);
    aim.lerp(anchor.set(0,1.7,0),cruising).applyAxisAngle(up,orbit);
    camera.position.copy(eye).add(p);
    focus.copy(p);
    focus.y+=1.35;
    if (leg && player.physics) camera.position.copy(player.physics.castCameraSphere(focus,camera.position));
    camera.lookAt(aim.add(p));
    camera.fov = MathUtils.lerp(fov,59,cruising);
    camera.setViewOffset(w,h,((w-width)/2-left)*(1-cruising),((h-height)/2-top)*(1-cruising),w,h);
    return {yaw,grounded,speed};
  };
}
