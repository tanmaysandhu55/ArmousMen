import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// All stations are in millimetres, +Z forward. Each shell has a single
// rigid weight so hard panels cannot stretch when the joints bend.
export function forge(joints, channels) {
  const buffers = new Map(channels.map((name) => [name, { base: [], detail: [] }]));
  let joint, side = 1, detail = false;
  function bind(name, mirror = 1) {
    joint = joints.indexOf(name);
    if (joint < 0) throw new Error('Unknown joint ' + name);
    side = mirror;
  }
  function tri(mat, a, b, c) {
    const output = buffers.get(mat)[detail ? 'detail' : 'base'];
    for (const [x,y,z] of side < 0 ? [a,c,b] : [a,b,c]) output.push(x*side,y,z,joint);
  }
  function join(mat, a, b) {
    for (let i=0; i<a.length; i++) {
      const j=(i+1)%a.length;
      tri(mat,a[i],a[j],b[j]);
      tri(mat,a[i],b[j],b[i]);
    }
  }
  function cap(mat, ring, center, flip=false) {
    for (let i=0; i<ring.length; i++) {
      const a=ring[i], b=ring[(i+1)%ring.length];
      if (flip) tri(mat,b,a,center);
      else tri(mat,a,b,center);
    }
  }
  // Individually profiled shells. Each station is [height, half spans, center, rake].
  function shell(mat, stations, n=12) {
    let last;
    for (const [y,w,d,x=0,z=0,rake=0] of stations) {
      const ring=Array.from({length:n},(_,i)=>{
        const t=2*Math.PI*i/n;
        return [x+w*Math.sin(t),y+rake*Math.cos(t),z+d*Math.cos(t)];
      });
      if (last) join(mat,last,ring);
      else cap(mat,ring,[x,y,z],true);
      last=ring;
    }
    const [y,,,x=0,z=0]=stations.at(-1);
    cap(mat,last,[x,y,z]);
  }
  // Bevel and crown a hand-drawn outline. A third coordinate sets local relief.
  function panel(mat, outline, z, depth=14, crown=6, bevel=.86) {
    const dir=Math.sign(z);
    const outer=outline.map(([x,y,h=0])=>[x,y,z+h*dir]);
    const n=outer.length;
    const mean=(k)=>outer.reduce((sum,v)=>sum+v[k],0)/n;
    const x=mean(0), y=mean(1), h=mean(2);
    const area=outer.reduce((s,[a,b],i)=>s+a*outer[(i+1)%n][1]-b*outer[(i+1)%n][0],0);
    if (area*dir<0) outer.reverse();
    const back=outer.map(([a,b,c])=>[a,b,c-dir*depth]);
    const rim=outer.map(([a,b,c])=>[x+(a-x)*bevel,y+(b-y)*bevel,c+dir*Math.min(depth*.48,6)]);
    join(mat,back,outer);
    join(mat,outer,rim);
    cap(mat,rim,[x,y,h+dir*(Math.min(depth*.48,6)+crown)]);
    cap(mat,back,[x,y,h-dir*depth],true);
  }
  // A machined profile follows the local axis. The last ring is the aperture.
  function hub(mat, center, axis, profile, n=12) {
    const normal=new T.Vector3(...axis).normalize();
    const u=new T.Vector3(0,1,0);
    if (Math.abs(normal.y)>.9) u.set(1,0,0);
    const v=new T.Vector3().crossVectors(normal,u).normalize();
    const point=(x,y,z)=>center.map((c,i)=>c+x*u.getComponent(i)+y*v.getComponent(i)+z*normal.getComponent(i));
    let last;
    for (const [r,z] of profile) {
      const ring=Array.from({length:n},(_,i)=>{
        const t=2*Math.PI*i/n;
        return point(r*Math.cos(t),r*Math.sin(t),z);
      });
      if (last) join(mat,last,ring);
      else cap(mat,ring,point(0,0,z),true);
      last=ring;
    }
    cap(mat,last,point(0,0,profile.at(-1)[1]));
  }
  // A curved blade follows a set of horizontal section lines. Each line
  // contains the centre (x,y,z), half width, camber and optional cross slope.
  // Rounded leading edges and recessed undersides keep the metal thin.
  function blade(mat, sections, thickness = 9, rear = false) {
    const direction = rear ? -1 : 1;
    const profile = [[-1,-.65],[-.93,0],[-.51,.76],[0,1],[.51,.76],[.93,0],[1,-.65],[.79,-1],[-.79,-1]];
    let previous;
    for (const [x,y,z,w,h,slope=0,skew=0] of sections) {
      const ring=profile.map(([u,v])=>[
        x+u*w, y+u*skew, z+u*slope+direction*v*(v<0?thickness:h)
      ]);
      if (rear) ring.reverse();
      if (previous) join(mat,previous,ring);
      else cap(mat,ring,[x,y,z],true);
      previous=ring;
    }
    cap(mat,previous,sections.at(-1),false);
  }

  // A continuous, wraparound shield. The crown of each arch can slope
  // toward the chin independently of its wrap around the temples.
  function shield(mat, sections, steps=18) {
    let prev;
    for (const [y,w,d,z,lift=0] of sections) {
      const arc = [];
      for(let i=0;i<=steps;i++){
        const a=Math.PI*(i/steps-.5);
        arc.push([w*Math.sin(a), y+lift*(1-Math.cos(a)), z+d*Math.cos(a)]);
      }
      if(prev) for(let i=0;i<steps;i++){
        tri(mat,prev[i],prev[i+1],arc[i+1]);
        tri(mat,prev[i],arc[i+1],arc[i]);
      }
      prev=arc;
    }
  }


  // Interpolate directly on the visor sections. The running lights follow
  // the compound curvature all the way around to the temple.
  function strip(mat, sections, path) {
    function sample(angle, row) {
      const i=Math.floor(row);
      const [y,w,d,z,lift]=sections[i].map((a,j)=>T.MathUtils.lerp(a,sections[i+1][j],row-i));
      const t=T.MathUtils.degToRad(angle);
      return [(w+1.8)*Math.sin(t),y+lift*(1-Math.cos(t)),z+(d+1.8)*Math.cos(t)];
    }
    let a,b;
    for(const [angle,center,width] of path){
      const c=sample(angle,center-width), d=sample(angle,center+width);
      if(a) {
        tri(mat,a,c,d);
        tri(mat,a,d,b);
      }
      a=c;
      b=d;
    }
  }

  function fine(fn) {
    detail=true;
    fn();
    detail=false;
  }
  function geometry(mat) {
    const {base,detail}=buffers.get(mat);
    const vertices=base.concat(detail), count=vertices.length/4;
    const pos=[], uv=[], indices=new Uint8Array(count*4), weights=new Uint8Array(count*4);
    for (let i=0; i<count; i++) {
      const j=i*4,x=vertices[j],y=vertices[j+1],z=vertices[j+2];
      pos.push(x/1000,y/1000,z/1000);
      uv.push((x+.37*z)/345,(y+.19*x-.22*z)/345);
      indices[j]=vertices[j+3];
      weights[j]=255;
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('skinIndex',new T.Uint8BufferAttribute(indices,4));
    g.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true));
    g.computeVertexNormals();
    // Smooth the longitudinal seams of the formed plates without rounding
    // brake folds or averaging normals across different articulated pieces.
    const normals=g.attributes.normal;
    const groups=new Map();
    for (let i=0; i<count; i++) {
      const key=vertices.slice(i*4,i*4+4).map(Math.round).join(',');
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push([i,new T.Vector3().fromBufferAttribute(normals,i)]);
    }
    const sum=new T.Vector3();
    for (const items of groups.values()) {
      for (const [i,n] of items) {
        sum.set(0,0,0);
        for (const [,other] of items) if (n.dot(other)>.66) sum.add(other);
        sum.normalize();
        normals.setXYZ(i,sum.x,sum.y,sum.z);
      }
    }
    return {geometry:mergeVertices(g, 1e-5),baseCount:base.length/4};
  }
  return {bind,shell,panel,hub,blade,shield,strip,fine,geometry,join,cap,tri};
}
