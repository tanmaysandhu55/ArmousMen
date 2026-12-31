import * as T from 'three';

// Write directly to growable buffers. Each facade is flat shaded, so the UV
// and surface finish can change at a corner without splitting another pass.
const types = { brick: 1, glass: 2, iron: 3, zinc: 3, steel: 3, metal: 3, asphalt: 4, road: 4, tar: 4 };
const unit = [[0,0],[1,0],[1,1],[0,1]];
const color = new T.Color(), normal = new T.Vector3(), side = new T.Vector3();
const point = new T.Vector3(), axis = new T.Vector3(), up = new T.Vector3(0,1,0);
const transform = new T.Matrix4(), rotation = new T.Quaternion(), scale = new T.Vector3();
const normalMatrix = new T.Matrix3();
const primitives = new Map();
const cube = new T.BoxGeometry();

export class Batch {
  constructor() {
    this.count = this.indexCount = 0;
    this.data = {};
    this.reserve(128,256);
  }
  reserve(vertices, indices) {
    if (vertices > (this.capacity ?? 0)) {
      this.capacity = Math.max(vertices, (this.capacity ?? 0) * 2);
      for (const key of ['position','normal','color','surface','uv']) {
        const array = new Float32Array(this.capacity * (key === 'uv' ? 2 : 3));
        if (this.data[key]) array.set(this.data[key]);
        this.data[key] = array;
      }
    }
    if (indices > (this.indices?.length ?? 0)) {
      const next = new Uint32Array(Math.max(indices, (this.indices?.length ?? 0) * 2));
      if (this.indices) next.set(this.indices);
      this.indices = next;
    }
  }
  style(m) {
    const tint = m?.color ?? m;
    if (Array.isArray(tint)) color.fromArray(tint);
    else color.set(tint);
    this.type = types[m?.kind] ?? 0;
    this.glow = m?.glow ?? 0;
    this.shade = m?.ao ?? 1;
  }
  vertex(x,y,z,u,v) {
    const i = this.count++;
    const {position, normal: normals, color: rgb, surface, uv} = this.data;
    position[3*i]=x; position[3*i+1]=y; position[3*i+2]=z;
    normal.toArray(normals,3*i);
    color.toArray(rgb,3*i);
    surface[3*i]=this.type; surface[3*i+1]=this.glow; surface[3*i+2]=this.shade;
    uv[2*i]=u; uv[2*i+1]=v;
  }
  tri(a,b,c,m,uv) {
    this.quad(a,b,c,null,m,uv);
  }
  quad(a,b,c,d,m,uv=unit) {
    this.reserve(this.count+4,this.indexCount+6);
    this.style(m);
    point.fromArray(a);
    normal.fromArray(b).sub(point).cross(side.fromArray(c).sub(point)).normalize();
    const first = this.count;
    let i = 0;
    for (const v of [a,b,c,d]) {
      if (v) this.vertex(v[0],v[1],v[2],uv[i][0],uv[i][1]);
      i++;
    }
    for (const j of d ? [0,1,2,0,2,3] : [0,1,2]) this.indices[this.indexCount++]=first+j;
  }
  append(geo,m) {
    const {position,normal: normals,uv} = geo.attributes;
    const first = this.count;
    this.reserve(first+position.count,this.indexCount+geo.index.count);
    this.style(m);
    normalMatrix.getNormalMatrix(transform);
    for (let i=0; i<position.count; i++) {
      point.fromBufferAttribute(position,i).applyMatrix4(transform);
      normal.fromBufferAttribute(normals,i).applyNormalMatrix(normalMatrix);
      this.vertex(point.x,point.y,point.z,uv.getX(i),uv.getY(i));
    }
    for (const k of geo.index.array) this.indices[this.indexCount++]=first+k;
  }
  box(x,y,z,w,h,d,m,yaw=0) {
    transform.makeRotationY(yaw).scale(scale.set(w,h,d)).setPosition(x,y,z);
    this.append(cube,m);
  }
  span(a,b,w,d) {
    point.fromArray(a);
    axis.fromArray(b).sub(point);
    point.addScaledVector(axis,0.5);
    scale.set(w,axis.length(),d);
    rotation.setFromUnitVectors(up,axis.normalize());
    transform.compose(point,rotation,scale);
  }
  beam(a,b,w,d,m) {
    this.span(a,b,w,d);
    this.append(cube,m);
  }
  rod(a,b,r,m,n=8,end=r,capped=true) {
    const ratio=end/r;
    const key='c'+n+'/'+ratio+'/'+capped;
    if (!primitives.has(key)) primitives.set(key,new T.CylinderGeometry(ratio,1,1,n,1,!capped));
    this.span(a,b,r,r);
    this.append(primitives.get(key),m);
  }
  sphere(x,y,z,w,h,d,m,n=8,k=5) {
    const key='s'+n+'/'+k;
    if (!primitives.has(key)) primitives.set(key,new T.SphereGeometry(1,n,k));
    transform.makeScale(w,h,d).setPosition(x,y,z);
    this.append(primitives.get(key),m);
  }
  // Capture a single convex part at build time. Keep its bounds for city
  // queries and use the same vertices for the camera and suit in Rapier.
  solidPart(ctx, draw, tag = 'building') {
    const start = this.count;
    draw();
    const hull = this.data.position.slice(start * 3, this.count * 3);
    const bounds = new T.Box3().setFromArray(hull);
    const center = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    for (let i = 0; i < hull.length; i += 3) {
      hull[i] -= center.x;
      hull[i+1] -= center.y;
      hull[i+2] -= center.z;
    }
    ctx.solid(center.x, center.y, center.z, size.x, size.y, size.z,
      { tag, grip: true, roof: true, hull });
  }
  geometry() {
    const geo = new T.BufferGeometry();
    for (const [name,data] of Object.entries(this.data)) {
      const size = name === 'uv' ? 2 : 3;
      geo.setAttribute(name,new T.BufferAttribute(data.slice(0,this.count*size),size));
    }
    const Index = this.count < 65535 ? Uint16Array : Uint32Array;
    geo.setIndex(new T.BufferAttribute(new Index(this.indices.subarray(0,this.indexCount)),1));
    return geo;
  }
  build(ctx, options) {
    const mesh = new T.Mesh(this.geometry(),ctx.material(options));
    mesh.name = options.name;
    mesh.castShadow = !!options.shadow;
    mesh.receiveShadow = true;
    ctx.scene.add(mesh);
    return mesh;
  }
}
