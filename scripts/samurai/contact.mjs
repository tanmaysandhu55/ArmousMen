import { Uint8BufferAttribute } from 'three';

// Bake contact shading into the GLB, without an extra runtime pass. Project
// the whole rest pose along a Fibonacci sphere of directions. The distance
// limit keeps a raised arm from leaving a large shadow on the body in flight.
export function bakeContact(meshes) {
  const size=896, scale=size/3.2;
  const p=[],n=[],index=[];
  for(const {geometry:g} of meshes){
    const base=p.length/3;
    for(const v of g.index.array)index.push(base+v);
    for(const v of g.attributes.position.array)p.push(v);
    for(const v of g.attributes.normal.array)n.push(v);
  }
  const count=p.length/3;
  const zeros=()=>new Float32Array(count);
  const x=zeros(),y=zeros(),z=zeros(),total=zeros(),hidden=zeros();
  const depth=new Float32Array(size*size);
  const samples=64;
  for(let k=0;k<samples;k++){
    const angle=k*Math.PI*(3-Math.sqrt(5)),a=Math.sin(angle),b=Math.cos(angle);
    const c=(2*k+1)/samples-1,s=Math.sqrt(1-c*c);
    for(let i=0;i<count;i++){
      const u=p[i*3],v=p[i*3+1]-1.25,w=p[i*3+2];
      x[i]=size/2+scale*(u*b-w*a);
      y[i]=size/2+scale*(v*s-(u*a+w*b)*c);
      z[i]=(u*a+w*b)*s+v*c;
    }
    depth.fill(-10);
    for(let j=0;j<index.length;j+=3){
      const i=index[j],l=index[j+1],m=index[j+2];
      const x0=x[i],y0=y[i],dx=x[l]-x0,dy=y[l]-y0,ex=x[m]-x0,ey=y[m]-y0;
      const det=dx*ey-dy*ex;
      if(Math.abs(det)<.005)continue;
      const left=Math.ceil(Math.min(x0,x[l],x[m])),right=Math.floor(Math.max(x0,x[l],x[m]));
      const top=Math.ceil(Math.min(y0,y[l],y[m])),bottom=Math.floor(Math.max(y0,y[l],y[m]));
      for(let row=top;row<=bottom;row++){
        for(let col=left;col<=right;col++){
          const u=((col-x0)*ey-(row-y0)*ex)/det;
          if(u<0||u>1)continue;
          const v=((row-y0)*dx-(col-x0)*dy)/det;
          if(v<0||u+v>1)continue;
          const d=z[i]+u*(z[l]-z[i])+v*(z[m]-z[i]);
          const off=row*size+col;
          if(d>depth[off])depth[off]=d;
        }
      }
    }
    for(let i=0;i<count;i++){
      const cosine=(n[i*3]*a+n[i*3+2]*b)*s+n[i*3+1]*c;
      if(cosine<=.05)continue;
      const gap=depth[Math.round(y[i])*size+Math.round(x[i])]-z[i];
      total[i]+=cosine;
      if(gap>.0028/cosine)hidden[i]+=cosine/(1+gap*gap*42);
    }
  }
  let cursor=0;
  for(const mesh of meshes){
    const g=mesh.geometry,colors=[];
    for(let j=0;j<g.attributes.position.count;j++,cursor++){
      const exposure=1-hidden[cursor]/Math.max(total[cursor],1);
      const value=Math.round(255*(.16+.84*exposure**2.2));
      colors.push(value,value,value,255);
    }
    if(mesh.material.name!=='glow'){
      g.setAttribute('color',new Uint8BufferAttribute(colors,4,true));
      mesh.material.vertexColors=true;
    }
  }
}
