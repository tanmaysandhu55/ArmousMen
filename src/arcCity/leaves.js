import * as T from 'three';
import { makeRng } from './palette.js';

export function nearTrees(spots,p) {
  return spots.some(([x,y,z])=>Math.abs(p.y-y)<1.2 && (p.x-x)**2+(p.z-z)**2 < 12**2);
}

// One recycled pocket of leaves. The boot wash lifts the near edge first,
// then air drag slows the outward travel while each blade tumbles down.
export function landingLeaves(stage) {
  const blade=new T.BufferGeometry();
  blade.setAttribute('position',new T.Float32BufferAttribute([
    -.09,0,0, -.02,.047,.014, .105,0,0, -.018,-.042,.01,
  ],3));
  blade.setIndex([0,1,2,0,2,3]);
  const leaves=new T.InstancedMesh(blade,new T.MeshBasicMaterial({side:T.DoubleSide}),36);
  const pose=new T.Object3D(),rng=makeRng(927);
  const seeds=Array.from({length:36},(_,i)=>{
    leaves.setColorAt(i,new T.Color([0xe38526,0xffbf58,0xc04d21,0xf1a842][i%4]));
    return {angle:rng()*Math.PI*2,delay:rng()*.16,life:.71+.6*rng(),force:.6+rng()*.7};
  });
  leaves.name='Landing leaves';
  leaves.visible=false;
  leaves.frustumCulled=false;
  stage.scene.add(leaves);
  let age=0,strength=0;
  stage.tick((t,dt)=>{
    if(!leaves.visible)return;
    age+=dt;
    if(age>1.5){leaves.visible=false;return;}
    leaves.count=0;
    for(const {angle,delay,life,force} of seeds) {
      const u=(age-delay)/life;
      if(u<0 || u>=1)continue;
      const radius=.55+strength*force*u*(2-u)*3.3;
      pose.position.set(radius*Math.cos(angle)+u*u, .06+strength*force*u*(1-u)*4.8,
        radius*Math.sin(angle)+.19*Math.sin(12*u));
      pose.rotation.set(9*u+angle,angle-6*u,14*u);
      pose.scale.setScalar(force*(1-T.MathUtils.smoothstep(u,.78,1)));
      pose.updateMatrix();
      leaves.setMatrixAt(leaves.count++,pose.matrix);
    }
    leaves.instanceMatrix.needsUpdate=true;
  });
  return (point,speed)=>{
    if(speed<4 || !nearTrees(stage.treeSpots,point) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    age=0;
    strength=T.MathUtils.clamp(speed/21,.45,1.45);
    leaves.position.copy(point);
    leaves.visible=true;
  };
}
