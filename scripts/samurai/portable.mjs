import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {response} from './finish.mjs';

const align=n=>Math.ceil(n/4)*4;

// Keep the live preview compact. Expand the geometry only on download,
// so a DCC tool needs neither Meshopt nor our runtime material setup.
export async function portable(bytes,id,maps){
  await MeshoptDecoder.ready;
  const src=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const end=20+src.getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,end)));
  const bin=bytes.subarray(end+8);
  let length=0;
  const pieces=[];
  function append(view,data){
    view.buffer=0;
    view.byteOffset=length;
    pieces.push([length,data]);
    length+=align(data.length);
  }
  for(const view of doc.bufferViews){
    const ext=view.extensions?.EXT_meshopt_compression;
    if(ext){
      const data=new Uint8Array(view.byteLength);
      const start=ext.byteOffset||0;
      MeshoptDecoder.decodeGltfBuffer(data,ext.count,ext.byteStride,
        bin.subarray(start,start+ext.byteLength),ext.mode,ext.filter);
      append(view,data);
      delete view.extensions.EXT_meshopt_compression;
      if(!Object.keys(view.extensions).length)delete view.extensions;
    }else{
      const start=view.byteOffset||0;
      append(view,bin.subarray(start,start+view.byteLength));
    }
  }
  for(const key of ['extensionsRequired','extensionsUsed']){
    if(doc[key]){
      doc[key]=doc[key].filter(e=>e!=='EXT_meshopt_compression');
      if(!doc[key].length) delete doc[key];
    }
  }
  doc.images=[];
  doc.textures=[];
  doc.samplers=[{wrapS:10497,wrapT:10497,magFilter:9729,minFilter:9987}];
  const ids={};
  for(const [name,encoded] of Object.entries(maps)){
    const data=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const view={byteLength:data.length};
    append(view,data);
    const bufferView=doc.bufferViews.push(view)-1;
    const source=doc.images.push({name,bufferView,mimeType:'image/png'})-1;
    ids[name]=doc.textures.push({source,sampler:0})-1;
  }
  for(const mat of doc.materials){
    if(mat.name==='glow')continue;
    const family=mat.name==='accent'?'weave':'metal';
    const {roughness,metalness}=response(id,mat.name);
    Object.assign(mat.pbrMetallicRoughness,{
      roughnessFactor:roughness,metallicFactor:metalness,
      metallicRoughnessTexture:{index:ids[family+'Roughness']}
    });
    mat.normalTexture={index:ids[family+'Normal'],scale:family==='weave'?.65:.52};
  }
  doc.buffers=[{byteLength:length}];
  const json=new TextEncoder().encode(JSON.stringify(doc));
  const offset=20+align(json.length);
  const out=new Uint8Array(offset+8+length);
  const dst=new DataView(out.buffer);
  out.set(bytes.subarray(0,20));
  dst.setUint32(8,out.length,true);
  dst.setUint32(12,align(json.length),true);
  out.fill(32,20,offset);
  out.set(json,20);
  dst.setUint32(offset,length,true);
  dst.setUint32(offset+4,0x004e4942,true);
  for(const [start,data] of pieces)out.set(data,offset+8+start);
  return out;
}
