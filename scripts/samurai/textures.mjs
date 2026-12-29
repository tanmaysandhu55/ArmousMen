import {crc32,deflateSync} from 'node:zlib';
import {surfaces} from './finish.mjs';

// Encode the two seamless studio finishes once at build time. The green
// roughness channel and the normals are linear, with no sRGB transfer.
function png(size,pixel){
  const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
  function chunk(tag,data){
    const body=Buffer.concat([Buffer.from(tag),data]);
    return Buffer.concat([word(data.length),body,word(crc32(body))]);
  }
  const header=Buffer.concat([word(size),word(size),Buffer.from([8,2,0,0,0])]);
  const row=1+size*3;
  const raw=Buffer.alloc(size*row);
  for(let y=0;y<size;y++){
    for(let x=0;x<size;x++)raw.set(pixel(x,y),y*row+1+x*3);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))
  ]).toString('base64');
}

export function texturePack(){
  const maps={};
  for(const [name,map] of Object.entries(surfaces)){
    const {width:n,data}=map.image;
    const height=(x,y)=>data[2*(((y+n)%n)*n+(x+n)%n)]/255;
    maps[name+'Roughness']=png(n,(x,y)=>[255,data[2*(y*n+x)+1],255]);
    maps[name+'Normal']=png(n,(x,y)=>{
      const dx=height(x-1,y)-height(x+1,y);
      const dy=height(x,y-1)-height(x,y+1);
      const k=127/Math.hypot(dx,dy,1);
      return [Math.round(128+dx*k),Math.round(128+dy*k),Math.round(128+k)];
    });
  }
  return maps;
}
