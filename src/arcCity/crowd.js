import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { batch } from './fleet.js';

const coats = [
  0x15728a, 0x7d3545, 0x344361, 0xc28334, 0x45705a, 0x71476a, 0xa74836, 0x89796a,
  0x344043, 0x4267a3, 0xb29a79, 0x655577, 0x266657, 0x493747, 0xac5941, 0x5e6986,
  0x3b6550, 0x912f55, 0x283358, 0x4b8385,
];
const faces = [0xb16547, 0xe4a67d, 0x794535, 0xcd8964, 0x633a32, 0xf3c39c, 0x985637, 0xc17c53];
const hair = [0x211627, 0x3a251f, 0x191927, 0x6e392c, 0x514038, 0x9d7647, 0x27252e, 0x746764];
const trousers = [0x293a58, 0x2c2937, 0x38516b, 0x433e3e, 0x253838, 0x57483d, 0x202539];
const trims = [0xf7845d, 0xe4b360, 0x6abbaf, 0xe8d8bf, 0xc05965, 0x759dcf, 0x8c81b5];
const shoes = [0xd37648, 0x332a34, 0x436581, 0xb3a287, 0x784232, 0x31413c];
const styleCount = 8;
const shade = (color, factor) => new T.Color(color).multiplyScalar(factor).getHex();

// A permutation of each group of eight keeps adjacent walkers distinct.
// Each cut cycles through the entire coat palette before repeating.
export function appearance(id) {
  const row = Math.floor(id / styleCount);
  const style = (id * 5 + row) % styleCount;
  const coat = coats[(row * 7 + style * 9) % coats.length];
  const accent = trims[(id * 5 + row) % trims.length];
  const skin = faces[(row + 3 * style + Math.floor(id / 3)) % faces.length];
  const locks = hair[(row * 3 + style * 5 + Math.floor(id / 5)) % hair.length];
  const jeans = trousers[(id * 3 + row) % trousers.length];
  return {
    id, style, height: .923 + ((id * 31 + row * 7) % 17) * .008,
    breadth: .893 + ((id * 11 + row) % 19) * .014,
    jaw: .91 + ((id * 7 + row) % 11) * .019,
    colors: [coat, shade(coat,.38), skin, locks, shade(locks,1.45), jeans,
      shade(jeans,1.63), accent, shade(accent,.45), shoes[(id + row) % shoes.length]],
  };
}

// These are the authored swatches in courier.mjs and outfits.mjs.
// Other vertex colours (eyes, soles, seams and hardware) stay unchanged.
const swatches = new Map([0x15728a,0x103c56,0xb16547,0x211627,0x332034,
  0x293a58,0x51617b,0xf7845d,0xc44149,0xd37648].map((c,i) => [c,i]));
const joints = ['Hips','Jacket','Head','LeftShoulder','LeftElbow','RightShoulder','RightElbow',
  'LeftHip','LeftKnee','LeftAnkle','RightHip','RightKnee','RightAnkle'];
const frames = 100, stride = frames+1, width = joints.length*4;
const clips = { idle:0, walk:1, run:2, wave:3 };

function texture(data,w,h) {
  const tex = new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);
  tex.needsUpdate = true;
  return tex;
}

// Sample the GLB once, not once per person per frame. Store an extra
// wraparound pose for stable interpolation at the end of each loop.
function motionAtlas({scene,animations}) {
  const data = new Float32Array(width*stride*4*4);
  const mixer = new T.AnimationMixer(scene);
  const bones = joints.map(name => scene.getObjectByName(name));
  for (const [id,name] of ['Idle','Walk','Run','Idle'].entries()) {
    const clip = T.AnimationClip.findByName(animations,name);
    mixer.clipAction(clip).play();
    for(let frame=0;frame<=frames;frame++) {
      mixer.setTime((frame%frames)*clip.duration/frames);
      if(id===clips.wave) {
        const cycle = frame * 2*Math.PI / frames;
        const arm = scene.getObjectByName('RightShoulder');
        arm.rotation.set(-.68,0,1.9);
        scene.getObjectByName('RightElbow').rotation.set(.37*Math.sin(cycle*4),0,1.1);
      }
      scene.updateMatrixWorld(true);
      const start = (id*stride+frame)*width*4;
      for(let i=0;i<bones.length;i++) bones[i].matrixWorld.toArray(data,start+i*16);
    }
    mixer.stopAllAction();
  }
  return texture(data,width,4*stride);
}

function crowdFinish(courier,people) {
  const motion = motionAtlas(courier);
  const rgb = new T.Color(), data = new Float32Array(people.length*swatches.size*4);
  for (const {look} of people) look.colors.forEach((color,j) => {
    rgb.setHex(color).toArray(data,(look.id*swatches.size+j)*4);
  });
  const wardrobe = texture(data,swatches.size,people.length);
  const m = new T.MeshStandardMaterial({vertexColors:true,roughness:.76,side:T.DoubleSide});
  m.userData.crowd = {motion,wardrobe};
  m.addEventListener('dispose',()=>{motion.dispose();wardrobe.dispose();});
  m.onBeforeCompile = shader => {
    shader.uniforms.crowdPose = {value:motion};
    shader.uniforms.crowdPalette = {value:wardrobe};
    shader.vertexShader = `
      uniform highp sampler2D crowdPose;
      uniform highp sampler2D crowdPalette;
      attribute vec2 garment;
      attribute vec3 pedestrian;
      vec4 poseColumn(int i, int frame, float blend) {
        return mix(texelFetch(crowdPose,ivec2(i,frame),0),
                   texelFetch(crowdPose,ivec2(i,frame+1),0),blend);
      }
    ` + shader.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (garment.y >= 0.) vColor.rgb = texelFetch(crowdPalette,ivec2(int(garment.y),int(pedestrian.y)),0).rgb;`)
      .replace('#include <beginnormal_vertex>', `
        int offset = int(garment.x)*4;
        int frame = int(pedestrian.x);
        float blend = fract(pedestrian.x);
        mat4 joint = mat4(poseColumn(offset,frame,blend),poseColumn(offset+1,frame,blend),
                          poseColumn(offset+2,frame,blend),poseColumn(offset+3,frame,blend));
        vec3 objectNormal = mat3(joint)*normal;`)
      .replace('#include <begin_vertex>', `
        vec3 localPoint = position;
        if (garment.x == 2.) localPoint.z *= pedestrian.z;
        vec3 transformed = (joint*vec4(localPoint,1.)).xyz;`);
  };
  return m;
}

function rigidPart(mesh,anchor) {
  const joint = joints.indexOf(anchor);
  if (joint < 0) throw Error('Unknown crowd joint '+anchor);
  const geo = mesh.geometry.clone(), color = geo.getAttribute('color');
  const attr = new T.BufferAttribute(new Float32Array(color.count*2),2);
  const rgb = new T.Color();
  for(let i=0;i<color.count;i++) {
    const hex = rgb.fromBufferAttribute(color,i).getHex();
    attr.setXY(i,joint,swatches.get(hex) ?? -1);
  }
  geo.setAttribute('garment',attr);
  return geo;
}

function pool(scene,parts,material,name,capacity) {
  const geo = mergeGeometries(parts);
  parts.forEach(g=>g.dispose());
  const poses = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('pedestrian',poses);
  const stream = batch(scene,geo,material,capacity);
  stream.mesh.name = name;
  return {...stream,poses};
}

function footShadows(scene,count) {
  const texels = new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++) {
    const falloff = 1-((i%32-16)/16)**2-((Math.floor(i/32)-16)/16)**2;
    texels[i*4+3]=Math.max(0,falloff)**2*157;
  }
  const map=new T.DataTexture(texels,32,32);
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const m=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  m.addEventListener('dispose', () => map.dispose());
  const geo=new T.PlaneGeometry(1.1,.69).rotateX(-Math.PI/2);
  return batch(scene,geo,m,count);
}

export function makeCrowd(scene,people,{courier,wardrobe}) {
  const parts = Array.from({length:styleCount*2},()=>[]);
  courier.scene.traverse(o=>{if(o.isMesh)parts[0].push(rigidPart(o,o.parent.name));});
  wardrobe.scene.traverse(o=>{
    if (!o.isMesh) return;
    const {anchor,style,distant} = o.userData;
    parts[style+(distant?styleCount:0)].push(rigidPart(o,anchor));
  });
  const material = crowdFinish(courier,people);
  const counts = new Uint16Array(styleCount);
  for (const {look} of people) counts[look.style]++;
  const groups = parts.map((set,i)=>pool(scene,set,material,'Resident '+i,counts[i % styleCount]));
  const shadow = footShadows(scene,people.length);
  const pose=new T.Object3D();
  return {
    begin() {
      for(const b of groups) b.mesh.count=0;
      shadow.mesh.count=0;
    },
    draw(p,d2,range) {
      const {look}=p;
      p.detailed = d2 < (range+(p.detailed?4:0))**2;
      const b=groups[look.style+(p.detailed?0:styleCount)];
      const action=p.panic?clips.run:p.walking?clips.walk:p.wave>.45?clips.wave:clips.idle;
      const phase=action===clips.idle || action===clips.wave ? p.idle : p.stride;
      const row=action*stride+Math.min(phase*frames,frames-.001);
      b.poses.setXYZ(b.mesh.count,row,look.id,look.jaw);
      pose.position.set(p.x,p.deck??.22,p.z);
      pose.rotation.y=p.dir<0?Math.PI:0;
      pose.scale.set(look.height,look.height,look.breadth);
      pose.updateMatrix();
      b.put(pose.matrix);
      if(d2<65*65) {
        pose.position.y+=.012;
        pose.updateMatrix();
        shadow.put(pose.matrix);
      }
    },
    finish() {
      for(const b of groups) {
        if(b.mesh.count) {
          b.poses.clearUpdateRanges();
          b.poses.addUpdateRange(0,b.mesh.count*3);
          b.poses.needsUpdate=true;
        }
        b.finish();
      }
      shadow.finish();
    },
  };
}
