// Shape the rigid armour around the existing skeleton. Work in bind space,
// before contact baking, so plating, trim and hinge pins move together.
export function tailor(g,names,id) {
  const oni=id==='Oni',bird=id==='Tsuru';
  const {position:p,normal:n,skinIndex:skin}=g.attributes;
  for(let i=0;i<p.count;i++){
    const joint=names[skin.getX(i)];
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const side=joint.endsWith('L')?-1:1;
    let sx=1,sy=1,sz=1,cx=0,cy=0,cz=0;
    if(/^(helmet|eye|visor)/.test(joint)){
      sx=oni ? .94:bird ? .85:.89; sy=.91;sz=.92;cy=1.93;cz=.1;
      y-=.026;
    }else if(/^(chest|spine|pelvis|lid|pod|nozzle|flap)/.test(joint)){
      sx=joint==='spine'?(oni?1.05:bird ? .86:.96):oni?1.11:bird ? .91:1;
      sz=oni?1.08:bird ? .94:1;
    }else if(/^(shoulder|elbow|hand)/.test(joint)){
      cx=side*.43;
      sx=sz=oni?1.11:bird ? .87:1;
      if(joint.startsWith('hand')){
        // A natural curl through the finger segments.
        const bend=Math.max(0,1.002-y);
        z+=.64*bend-9*bend*bend;
        sy=1.14;cy=1.09;
      }
      x+=side*(oni ? .033:bird?-.027:0);
    }else if(/^(thigh|knee|ankle|foot|hip)/.test(joint)){
      cx=side*.165;
      sx=sz=bird ? .90:oni?1.13:1.055;
    }
    p.setXYZ(i,cx+(x-cx)*sx,cy+(y-cy)*sy,cz+(z-cz)*sz);
    const a=n.getX(i)/sx,b=n.getY(i)/sy,c=n.getZ(i)/sz;
    const len=Math.hypot(a,b,c);
    n.setXYZ(i,a/len,b/len,c/len);
  }
}

// Ruled armour surfaces. Each row contains inner and outer corners plus
// crown height. Insets, engraving and rolled edges share the same surface.
export function fittings(id,tools,sweep,sides){
  const {fine,join,hub}=tools;
  const sh=id==='Shogun',oni=id==='Oni',bird=id==='Tsuru',storm=id==='Raijin';
  const red='primary',brass='secondary',black='visor',leather='accent',lit='glow';
  const mix=(a,b,t)=>a+(b-a)*t;
  function skin(rows,depth=13,mat=red,dir=1){
    function point(u,v,h=0){
      const f=v*(rows.length-1),i=Math.min(rows.length-2,Math.floor(f));
      const at=(j)=>mix(rows[i][j],rows[i+1][j],f-i);
      return [mix(at(0),at(3),u),mix(at(1),at(4),u),
        mix(at(2),at(5),u)+dir*(at(6)*4*u*(1-u)+h)];
    }
    // The profile rolls into a recessed return. Close ends using narrow
    // end strips rather than a fan through the concave underside.
    let last;
    const steps=8;
    for(let i=0;i<rows.length;i++){
      const v=i/(rows.length-1),rim=i===0||i===rows.length-1;
      const top=Array.from({length:steps+1},(_,j)=>point(j/steps,v,rim?-2:j===0||j===steps?-3:0));
      const bottom=Array.from({length:steps+1},(_,j)=>point(j/steps,v,-depth));
      const ring=top.concat([...bottom].reverse());
      if(dir<0)ring.reverse();
      if(last)join(mat,last,ring);
      if(rim){
        const [a,b]=(i===0)===(dir>0)?[bottom,top]:[top,bottom];
        for(let j=0;j<steps;j++){
          tools.tri(mat,a[j],a[j+1],b[j+1]);
          tools.tri(mat,a[j],b[j+1],b[j]);
        }
      }
      last=ring;
    }
    function line(color,path,radius=2){
      // Narrow gilded strips follow the local slope of the guard. Only
      // the exposed face needs triangles. A center fold catches side light.
      // Sample across the crown and each bend in the underlying plate.
      const sampled=[path[0]];
      for(let j=1;j<path.length;j++){
        const [u,v,w=1]=path[j-1],[x,y,k=1]=path[j];
        const n=Math.ceil(Math.max(Math.abs(u-x)*6,Math.abs(v-y)*3));
        for(let i=1;i<n;i++)sampled.push([mix(u,x,i/n),mix(v,y,i/n),mix(w,k,i/n)]);
        sampled.push(path[j]);
      }
      const height=color===lit?5.8:color===black?1.2:1.8;
      const pts=sampled.map(([u,v])=>point(u,v,height));
      let prev;
      pts.forEach(([x,y,z],i)=>{
        const a=pts[Math.max(0,i-1)],b=pts[Math.min(i+1,pts.length-1)];
        const dx=b[0]-a[0],dy=b[1]-a[1];
        const [u,v,w=1]=sampled[i];
        const side=point(u+.001,v),up=point(u,v+.001),p=point(u,v);
        const nx=(side[1]-y)*(up[2]-p[2])-(side[2]-p[2])*(up[1]-y);
        const ny=(side[2]-p[2])*(up[0]-x)-(side[0]-x)*(up[2]-p[2]);
        const nz=(side[0]-x)*(up[1]-y)-(side[1]-y)*(up[0]-x);
        const dz= Math.abs(nz)>1e-6 ? (dy*nx-dx*ny)/nz : 0;
        const s=dir*w*radius/Math.max(.001,Math.hypot(dx,dy,dz));
        const row=[[x+dy*s,y-dx*s,z-dz*s],[x-dy*s,y+dx*s,z+dz*s]];
        if(radius>=4)row.splice(1,0,[x,y,z+dir*radius*.60]);
        if(prev) for(let j=1;j<row.length;j++){
          tools.tri(color,prev[j-1],row[j-1],row[j]);
          tools.tri(color,prev[j-1],row[j],prev[j]);
        }
        prev=row;
      });
    }
    function pin(u,v,r=5){
      hub(brass,point(u,v),[0,0,dir],[[r,-6],[r,1],[r*.7,3]],7);
    }
    function edge(color=brass,r=3){
      line(color,Array.from({length:9},(_,j)=>[.02+.12*j,.05]),r);
    }
    // Nested wave crests cut across the rolled surfaces.
    function wave(u,v,width,height,layers=3){
      for(let j=0;j<layers;j++){
        const k=1-j*.24;
        line(brass,Array.from({length:10},(_,i)=>{
          const a=Math.PI*i/9;
          return [u+width*k*Math.cos(a),v+height*k*Math.sin(a),i===0||i===9 ? .4:1];
        }),1.55);
      }
    }
    return {point,line,pin,edge,wave};
  }
  fine(()=>{
    sides(at=>{
      at('chest');
      if(sh){
        // Two gilded, overlapping cuirass halves frame the sun disc.
        const chest=skin([[73,1438,222,209,1512,195,8],[84,1511,223,294,1580,158,23],
          [108,1612,229,333,1685,113,38],[97,1699,224,290,1772,147,34],[61,1755,206,235,1810,145,25]]);
        chest.edge(brass,5);
        chest.line(brass,[[.05,.12],[.05,.42],[.05,.69],[.05,.95]],4);
        for(let j=0;j<3;j++)chest.wave(.22+j*.28,.175,.137,.086);
        for(const u of [.12,.86])chest.pin(u,.78,8);
        chest.line(black,[[.06,.60],[.35,.64],[.61,.71],[.95,.85]],3);
      }
      if(oni){
        const a=skin([[81,1572,234,103,1601,237,5],[123,1612,240,282,1657,191,16],
          [117,1687,224,322,1741,149,27],[95,1743,213,249,1817,142,18]],28,leather);
        a.line(lit,[[.08,.09],[.34,.25],[.42,.50],[.58,.42],[.77,.65],[.98,.74,.15]],3);
        a.line(lit,[[.42,.50],[.45,.69],[.33,.85,.1]],1.9);
        a.edge(black,4);
        for(let j=0;j<2;j++){
          const y=1410+95*j,z=211+16*j;
          const rib=skin([[68,y,z,133,y+27,z-2,7],[95,y+47,z+8,262,y+103,z-30,15],
            [110,y+88,z,332,y+201,z-119,18]],21);
          rib.edge(j?black:brass,4);
          rib.line(lit,[[.03,.42,.2],[.32,.52],[.42,.43],[.61,.85],[.84,.95,.15]],2.7);
        }
      }
      if(bird){
        for(let j=0;j<3;j++){
          const y=1394+93*j;
          const p=skin([[46,y,219,60,y+9,220,3],[69,y+85,235,217,y+133,202,14],
            [109,y+136,233,301,y+227,126,24],[178,y+201,195,306,y+246,121,16]],16);
          p.edge(brass,4);
          p.line(brass,[[.03,.06],[.18,.27],[.45,.47],[.68,.68],[.94,.97,.3]],3);
          p.line(black,[[.12,.19],[.54,.32],[.8,.42],[.98,.56]],2);
        }
      }
      if(storm){
        for(let j=0;j<3;j++){
          const y=1426+94*j;
          const p=skin([[92,y,218,257,y+22,200,19],[114,y+40,226,314,y+103,163,23],
            [126,y+81,225,298,y+132,168,23]],20);
          p.edge(brass,3.3);
          p.line(j===1?lit:black,[[.03,.30],[.45,.3],[.37,.57],[.94,.49]],2.7);
          p.pin(.12,.68,6);
        }
      }
      at('shoulder',true);
      if(sh){
        for(let j=0;j<4;j++){
          const x=364-j*21,y=1462+j*104;
          const p=skin([[x,y+23,145,x+243,y,76,40],[x-4,y+71,152,x+238,y+45,90,37],
            [x-17,y+136,142,x+220,y+109,85,38]],26);
          p.edge(brass,6);
          for(const u of [.07,.93]){
            p.line(brass,[[u,.03],[u,.54],[u,.95]],4);
            p.pin(u,.31);
          }
          for(const u of [.22,.42,.61,.81]){
            p.line(black,[[u,.14],[u-.02,.51],[u,.96]],8);
            p.line(leather,[[u-.03,.18],[u+.02,.42],[u-.03,.71],[u+.02,.93]],5);
          }
        }
      }
      if(oni){
        for(let i=0;i<3;i++){
          const x=404-30*i,y=1502+i*100;
          const p=skin([[x,y+77,152,x+244,y-10,42,30],[x-12,y+121,155,x+194,y+74,113,23],
            [x+6,y+164,153,x+158,y+159,90,28]],27);
          p.edge(brass,4);
          p.line(lit,[[.04,.45,.1],[.53,.45],[.48,.72],[.70,.55,.2]],2.5);
          sweep(black,[[x+103,y+127,65,46],[x+196,y+164,60,32],[x+245,y+191,75,12],[x+271,y+215,78,1]],10);
        }
      }
      if(bird){
        for(let j=0;j<3;j++){
          const x=530+j*66,y=1370+j*89;
          const p=skin([[x,y,90,x+4,y+2,96,2],[x-65,y+141,162,x+9,y+127,125,9],
            [381+j*52,1762+j*32,165,498+j*51,1723+j*32,134,18],[341,1877,91,404+j*31,1899,88,11]],26);
          p.line(brass,[[.5,.01],[.23,.32],[.13,.68],[.17,.94]],3.8);
          p.line(black,[[.56,.03],[.55,.34],[.51,.59],[.45,.94]],2);
        }
      }
      if(storm){
        for(let j=0;j<3;j++){
          const x=408-37*j,y=1508+j*111;
          const p=skin([[x,y+36,146,x+218,y,54,42],[x-35,y+72,155,x+199,y+44,100,36],
            [x-42,y+146,133,x+127,y+173,94,28]],24);
          p.edge(brass,6);
          p.line(black,[[.08,.37],[.41,.36],[.54,.58],[.93,.54]],5);
          p.pin(.12,.74,7);
        }
      }
    });
  });
  fine(()=>{
    // Distinct waist and leg profiles. Two independent halves clear the
    // step when the hips flex, sharing the corresponding thigh bone.
    sides(at=>{
      at('thigh',true);
      if(sh||storm){
        const x=sh?9:26,y=sh?654:694;
        const p=skin([[x,y+24,218,118,y,230,7],[x,y+95,226,121,y+83,234,5],
          [x,y+230,209,102,y+210,221,6],[x,1064,183,84,1055,192,6]],25);
        p.edge(brass,5);
        p.line(brass,[[.07,.05],[.07,.36],[.07,.7],[.07,.96]],3);
        p.line(brass,[[.94,.05],[.94,.36],[.94,.7],[.94,.96]],3);
        if(sh){
          p.wave(.50,.105,.36,.13);
          for(let j=0;j<5;j++){
            const h=.33+.129*j;
            p.line(black,[[.1,h],[.5,h],[.91,h]],4);
            p.pin(.19,h+.044,4);p.pin(.81,h+.044,4);
          }
        }else{
          p.line(brass,[[.13,.26],[.72,.51],[.36,.55],[.87,.88],[.49,.52],[.8,.51],[.16,.26]],2.5);
        }
        const guard=skin([[126,y+60,211,334,y+41,76,48],[118,y+181,213,306,y+155,105,39],
          [95,1024,192,262,1005,118,22],[82,1070,159,229,1050,86,24]],29);
        guard.edge(brass,5);
        for(let j=0;j<3;j++)guard.wave(.20+.30*j,.1,.15,.154);
        for(let j=0;j<4;j++){
          const v=.36+.134*j;
          guard.line(black,[[.04,v],[.3,v],[.55,v],[.8,v],[.97,v]],4);
        }
        for(const u of [.05,.91])guard.line(brass,[[u,.03],[u,.35],[u,.67],[u,.95]],3);
      }else if(oni){
        for(let j=0;j<3;j++){
          const y=705+j*101;
          const p=skin([[57,y+9,213,138,y-44,231,3],[49,y+68,212,298,y+26,134,34],
            [64,y+137,192,255,y+156,117,34]],19);
          p.edge(black,5);
          p.line(black,[[.96,.53],[.49,.39],[.35,.21],[.96,.58]],5);
          p.line(lit,[[.11,.54,.1],[.38,.65],[.52,.54],[.87,.81,.15]],2.6);
        }
      }else{
        for(let j=0;j<3;j++){
          const x=92+91*j,y=592+68*j;
          const p=skin([[x,y,155,x+4,y+11,158,1],[x-31,y+119,225,x+67,y+165,196,17],
            [x-34,1004,198,x+61,1008,162,26],[70+57*j,1086,168,146+44*j,1054,154,10]],19);
          p.line(brass,[[.36,.02],[.10,.32],[.13,.66],[.25,.95]],3);
        }
      }
      at('knee',true);
      const greave=skin([[111,97,84,201,108,77,24],[84,225,89,244,208,72,55],
        [77,351,87,261,326,66,68],[92,436,61,248,417,51,52]],19);
      for(const t of [.09,.91])greave.line(brass,[[t,.04],[t,.34],[t,.67],[t,.97]],3);
      if(sh||storm){
        for(let j=0;j<4;j++) {
          const h=.18+.176*j;
          greave.line(black,[[.05,h],[.29,h-.04],[.50,h-.085],[.71,h-.04],[.95,h]],4);
        }
        if(sh)greave.wave(.5,.712,.24,.174);
      }else{
        greave.line(oni?lit:brass,[[.53,.08,.2],[.72,.48],[.42,.42],[.61,.93,.4]],4);
      }
      at('elbow',true);
      const bracer=skin([[382,1125,69,465,1117,74,19],[357,1231,81,512,1236,87,62],
        [378,1337,89,536,1353,68,65],[438,1375,84,513,1430,48,24]],21);
      bracer.edge(brass,4);
      bracer.line(brass,[[.04,.1],[.04,.33],[.04,.64],[.04,.98]],4);
      bracer.line(black,[[.92,.04],[.93,.33],[.93,.64],[.96,.98]],6);
      if(sh){
        for(const u of [.28,.71])bracer.wave(u,.29,.203,.16);
        bracer.wave(.5,.47,.22,.19);
      }else{
        for(let i=0;i<3;i++){
          const h=.25+.125*i;
          bracer.line(black,[[.21,h],[.5,h+.04],[.77,h+.125]],7);
          bracer.line(lit,[[.22,h],[.5,h+.04],[.76,h+.125]],2.6);
        }
      }
    });
  });
  // Layer the throat guard under the mask. Visor, brow and temple
  // mechanisms remain independent of the neck and chest articulation.
  fine(()=>{
    sides(at=>{
      at('chest');
      const collar=skin([[7,1785,189,126,1804,142,8],
        [13,1803,192,159,1842,99,26],[31,1821,178,176,1898,30,28]],22,black);
      collar.edge(brass,4);
      collar.line(brass,[[.04,.89],[.34,.9],[.67,.93],[.98,.94]],3.5);
      for(let i=0;i<5;i++){
        const t=.12+.133*i;
        collar.line(i===0?lit:red,[[t,.17],[t+.056,.49],[t+.098,.83]],5.4);
      }
      at('helmet');
      // Reinforced swept brow, with a fine inner gasket.
      const ridge=skin([[16,2129,214,101,2163,187,4],
        [28,2146,212,156,2191,138,14],[43,2171,188,166,2212,98,21]],9,oni?black:red);
      ridge.edge(brass,3.4);
      ridge.line(black,[[.07,.37],[.35,.47],[.55,.59],[.93,.78]],2);
      ridge.pin(.22,.56,4.6);
      at('visor');
      const jaw=skin([[27,1925,166,65,1948,149,11],
        [59,1967,196,111,2005,151,12],[68,2013,193,137,2054,133,13],
        [53,2059,197,142,2109,123,12]],16,oni?black:red);
      jaw.edge(brass,3);
      jaw.line(brass,[[.13,.045],[.14,.36],[.22,.68],[.90,.96]],2.5);
      for(let i=0;i<4;i++){
        const v=.35+i*.134;
        jaw.line(black,[[.23,v,.35],[.56,v+.06],[.95,v+.076]],3.5);
      }
      jaw.pin(.66,.23,5);
      if(!bird){
        sweep(black,[[9,2042,222,2],[22,2047,221,3],[26,2053,217,1]],5);
      }
      at('eye',true);
      sweep(brass,[[25,2090,201,1],[55,2083,199,2],[87,2096,179,2],[119,2123,157,1]],5);
    });
  });
}
