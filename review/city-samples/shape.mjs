import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const sides = [-1,1], tau = 2*Math.PI;
export function joint(parent, name, x=0, y=0, z=0) {
  const part = new T.Group();
  part.position.set(x,y,z);
  part.name = name;
  parent?.add(part);
  return part;
}

// Each rigid joint has one mesh per surface finish. Colour variation is baked.
export function workshop() {
  const bins = new Map(), paints = new Map();
  function finish(name, roughness, metalness=0, glow=0) {
    const m = new T.MeshStandardMaterial({ vertexColors:true, roughness, metalness,
      side:T.DoubleSide, emissive:glow, emissiveIntensity:1.8 });
    m.name = name;
    paints.set(name,m);
  }
  finish('Fabric',.78);
  finish('Finish',.44,.06);
  finish('BodyPaint',.27,.48);
  finish('TintedGlass',.15,.42);
  finish('Alloy',.26,.75);
  finish('BrakeLamps',.24,.08,0xfa1025);
  finish('Headlights',.24,.1,0xffe4be);
  function add(parent,g,color,m='Finish') {
    if (!paints.has(m)) throw Error('Unknown material '+m);
    if (!bins.has(parent)) bins.set(parent,new Map());
    const map=bins.get(parent);
    if (!map.has(m)) map.set(m,[]);
    g.deleteAttribute('uv');
    const rgb=new T.Color(color);
    const data=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3) rgb.toArray(data,i);
    g.setAttribute('color',new T.BufferAttribute(data,3));
    map.get(m).push(g);
    return g;
  }
  function build() {
    for (const [p,groups] of bins) for (const [name,geos] of groups) {
      const geo=mergeGeometries(geos);
      const obj=new T.Mesh(geo,paints.get(name));
      obj.name=p.name+'_'+name;
      p.add(obj);
      for (const g of geos) g.dispose();
    }
  }
  function ball(p,color,center,radius,m,rot=0,n=10,k=6) {
    const g=new T.SphereGeometry(1,n,k);
    g.scale(...radius).rotateZ(rot).translate(...center);
    return add(p,g,color,m);
  }
  function line(p,color,path,r,m,n=6,steps=path.length-1,loop=false) {
    const curve=new T.CatmullRomCurve3(path.map(v=>new T.Vector3(...v)),loop);
    return add(p,new T.TubeGeometry(curve,steps,r,n,loop),color,m);
  }
  function surface(p,color,rows,m,close=false,cap=false) {
    const count=rows[0].length, indices=[];
    for(let i=1;i<rows.length;i++) for(let j=0;j<count-(close?0:1);j++) {
      const a=(i-1)*count+j, b=(i-1)*count+(j+1)%count;
      indices.push(a,a+count,b,b,a+count,b+count);
    }
    if(cap) {
      const k=(rows.length-1)*count;
      for(let i=1;i<count-1;i++) indices.push(0,i,i+1,k,k+i+1,k+i);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(rows.flat(2),3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return add(p,g,color,m);
  }
  // Sections run bottom to top. Local X is forward, Y up, Z across.
  function loft(p,color,sections,m='Fabric',n=12,power=1) {
    const round=v=>Math.sign(v)*Math.abs(v)**power;
    return surface(p,color,sections.map(([y,x,z,a,b])=>Array.from({length:n},(_,i)=>
      [x+a*round(Math.cos(tau*i/n)),y,z+b*round(Math.sin(tau*i/n))])),m,true,true);
  }
  return {add,ball,line,surface,loft,build};
}
