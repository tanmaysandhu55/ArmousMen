import * as T from 'three';

// Share two seamless linear maps between all four rigs. Red is relief,
// green is roughness. No extra draw calls and no image downloads.
function finishMap(fabric){
  const size=512, mask=size-1;
  const data=new Uint8Array(size*size*2);
  let seed=0x71f0;
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  }
  const clamp=v=>Math.min(255,Math.max(0,Math.round(v)));
  for(let y=0;y<size;y++){
    const streak=random()-.5;
    for(let x=0;x<size;x++){
      const k=2*(y*size+x);
      const grain=random()-.5;
      const u=(x+y)*Math.PI/8,v=(x-y)*Math.PI/8;
      const weave=Math.cos(u)*Math.cos(2*v)+Math.sin(v)*Math.sin(2*u);
      const brushed=streak*(.6+.4*Math.cos(x*Math.PI/32));
      const polish=Math.cos(u/8)*Math.sin(v/4)*Math.sin(u/2);
      data[k]=clamp(128+grain*20+(fabric?52*weave:brushed*11));
      data[k+1]=clamp(199+grain*33+(fabric?28*weave:38*brushed+24*polish));
    }
  }
  if(!fabric){
    for(let i=0;i<440;i++){
      const x=random()*size,y=random()*size,a=(random()-.5)*(i%4?1.4:6);
      const length=3+random()**4*71;
      for(let j=0;j<length;j++){
        const ix=Math.floor(x+j*Math.cos(a))&mask,iy=Math.floor(y+j*Math.sin(a))&mask;
        const k=(iy*size+ix)*2;
        const depth=Math.sin(j*Math.PI/length);
        data[k]=clamp(data[k]-60*depth);
        data[k+1]=clamp(data[k+1]+(i%3?-105:64)*depth);
      }
    }
  }
  const map=new T.DataTexture(data,size,size,T.RGFormat);
  map.name=fabric?'Woven joints':'Brushed armour';
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

const metal=finishMap(false),weave=finishMap(true);

export function dress(player,id){
  const {primary,secondary,accent,glow}=player.materials;
  for(const mesh of player.vanguard.model.children){
    const m=mesh.material;
    m.vertexColors=Boolean(mesh.geometry.attributes.color);
    if(m===glow) continue;
    const cloth=m===accent;
    // These five materials belong to the viewer. Use the physical lighting
    // response directly, without the player's additive outline.
    m.onBeforeCompile=T.Material.prototype.onBeforeCompile;
    m.roughnessMap=m.bumpMap=cloth?weave:metal;
    m.bumpScale=cloth ? .0014 : .00062;
    m.roughness=cloth ? .76:m===secondary ? .335:m===primary ? .47 : .39;
    m.metalness=cloth ? .31:m===primary?(id==='Tsuru' ? .56 : .74) : .91;
    m.envMapIntensity=cloth ? .8:1.04;
    m.needsUpdate=true;
  }
}
