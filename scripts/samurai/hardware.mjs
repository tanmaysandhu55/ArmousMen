// Small hard-surface parts are appended after the Low draw ranges.
// All pieces are expressed in the bind space of their moving parent.
export function addHardware(id, tools, sweep, sides){
  const {bind,fine,panel,hub,blade,shell}=tools;
  const sh=id==='Shogun',oni=id==='Oni',bird=id==='Tsuru',storm=id==='Raijin';
  const enamel='primary',trim='secondary',rubber='accent',steel='visor',glow='glow';
  const front=[0,0,1],back=[0,0,-1],out=[1,0,0];
  const rib=(mat,points,w)=>sweep(mat,points.map(p=>[...p,w]),5);
  const bolt=(x,y,z,r=7,axis=front)=>{
    hub(steel,[x,y,z],axis,[[r*1.26,-12],[r*1.26,1]],6);
    hub(trim,[x,y,z],axis,[[r,0],[r*.8,5]],6);
  };
  function bezel(x,y,z,r,axis,mat=trim,n=20){
    // Open centre. Annular lip with machined bevel around exposed optics.
    const basis=axis===front?[1,0,0]:axis===back?[-1,0,0]:[0,0,-1];
    const ring=(scale,h)=>Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n, u=Math.sin(a)*r*scale;
      return [x+basis[0]*u+axis[0]*h,y+Math.cos(a)*r*scale,z+basis[2]*u+axis[2]*h];
    });
    const a=ring(1,-4),b=ring(.97,2),c=ring(.83,2),d=ring(.79,-4);
    // Clockwise viewed from the front.
    tools.join(mat,b,a);tools.join(mat,c,b);tools.join(mat,d,c);
  }

  fine(()=>{
    bind('helmet');
    // Raised keystone bridges the split brow.
    panel(trim,[[0,2121],[27,2153],[17,2184],[0,2201],[-17,2184],[-27,2153]],213,45,7);
    panel(steel,[[0,2134],[15,2159],[0,2186],[-15,2159]],226,10,4);
    if(sh){
      bezel(0,2244,267,31,front,steel);
      hub(trim,[0,2244,263],front,[[21,0],[19,6],[11,10]],12);
      for(let i=0;i<8;i++) {
        const a=Math.PI*i/4;
        bolt(24*Math.sin(a),2244+24*Math.cos(a),267,3);
      }
    }
    bind('visor');
    if(!bird){
      // Respirator, raised central bridge and four separate intake blades.
      panel(steel,[[-66,2029],[0,2038],[66,2029],[45,1963],[0,1939],[-45,1963]],209,38,5);
      for(let i=0;i<4;i++){
        const y=1964+17*i,w=35+6*i;
        blade(oni?rubber:enamel,[[0,y,215,w-5,5],[0,y+7,218,w,5],[0,y+10,211,w+2,4]],12);
      }
      panel(trim,[[-32,1958],[0,1943],[32,1958],[20,1934],[0,1923],[-20,1934]],190,22,4);
      if(oni)for(let i=-3;i<=3;i++){
        const x=i*15;
        sweep(trim,[[x,2032,222,6],[x,2023,229,7],[x,2005+Math.abs(i)*3,231,1]],6);
      }
    }else{
      rib(trim,[[0,1929,178],[0,2007,229],[0,2084,212]],3);
    }
    sides(at=>{
      at('helmet');
      // Temple hinge with a raised axle. The cheek guard moves independently.
      hub(steel,[129,2116,27],out,[[63,-8],[67,10],[56,32],[47,37]],16);
      bezel(167,2116,27,47,out,trim,16);
      hub(rubber,[164,2116,27],out,[[32,0],[26,9]],10);
      bolt(173,2116,27,13,out);
      for(let i=0;i<3;i++){
        const w=(sh?236:bird?196:181)-21*i;
        const y=1918+76*i,d=223-16*i;
        for(const a of [1.29,1.94,2.57]){
          const x=(w-12)*Math.sin(a),z=(d-13)*Math.cos(a)-35;
          const axis=[Math.sin(a),0,Math.cos(a)];
          hub(trim,[x,y+48+35*Math.cos(a),z],axis,[[8,-10],[7,4],[4,6]],6);
        }
      }
      if(oni) {
        // Match the horn's local tangent at each station. Overlap its
        // skin on both edges so the full ring reads cleanly in profile.
        for(let i=0;i<3;i++){
          const r=54-3*i;
          const x=161+9.5*i,y=2262+17.5*i;
          sweep(steel,[[x-3,y-5,101,r-6],[x-2,y-3,101,r],[x+2,y+3,101,r],[x+3,y+5,101,r-6]],18);
        }
      }
      if(sh||storm){
        blade(enamel,[[139,1956,59,4,2],[160,2024,78,42,13,-14],[158,2115,82,36,9,-23],[162,2180,61,13,4]],27);
        rib(trim,[[139,1958,61],[194,2029,71],[191,2115,63],[165,2177,65]],4);
      }
      at('visor');
      panel(steel,[[45,2073,7],[126,2116,-40],[140,2073,-50],[78,1990,-8]],184,20,4);
      panel(sh?rubber:enamel,[[53,2062],[119,2094,-36],[124,2075,-40],[77,2012,-13]],193,18,4);
      rib(trim,[[51,2076,197],[84,2087,180],[121,2112,151],[137,2129,125]],3.6);
      bolt(91,2057,177,6);
      at('eye',true);
      // A deep, black optical socket isolates the thin luminous lens.
      panel(steel,[[9,2098],[38,2125],[139,2150,-44],[107,2092,-22],[43,2074]],190,23,3);
      at('shoulder',true);
      if(bird){
        for(let i=0;i<3;i++){
          const x=505+64*i,y=1440+72*i;
          rib(trim,[[x,y+13,65],[x-47,y+128,125],[431+i*31,1755+i*24,154-i*12],[352,1848+i*18,86]],4);

        }
      }else{
        for(let j=0;j<3;j++){
          const x=505-46*j,y=1515+112*j,rake=sh?8:oni?52:39;
          const w=106+j*3;
          for(const dir of [-1,1]){
            const edge=(h)=>[-.94,-.71,-.38,0,.38,.71,.94].map(u=>{
              const d=Math.sqrt(1-u*u);
              return [x+u*(w-h*.12)-h*.38,y+h+dir*d*rake*(1-h/130),dir*d*(159-h*.19)];
            });
            rib(steel,edge(24),5);
            rib(trim,edge(34),2.4);
            for(const u of [-.48,.48]) {
              const d=Math.sqrt(1-u*u);
              bolt(x+u*(w-7)-21,y+60+dir*d*rake*.5,dir*d*148,6,dir===1?front:back);
            }
          }
        }
      }
      // A pivot race closes the gap between biceps and elbow.
      for(const y of [1429,1457,1485])
        shell(steel,[[y,74,79,430],[y+6,78,83,430],[y+17,76,80,430]],12);
      at('elbow',true);
      hub(steel,[486,1412,0],out,[[52,-19],[56,11],[42,24]],12);
      bezel(511,1412,0,39,out,trim,12);
      bolt(513,1412,0,16,out);
      const bulk=oni?1.23:1;
      for(let j=0;j<3;j++) {
        const x=449+j*6,y=1238+j*39,z=bulk*(92+5*j)+34;
        panel(steel,[[x-45,y+10,-7],[x+41,y+23,-13],[x+37,y+10,-12],[x-28,y-1,-4]],z,20,3);
      }
      for(const y of [1132,1153])
        shell(rubber,[[y,69,75,431],[y+7,73,77,431],[y+14,70,75,431]],12);
      at('hand',true);
      for(let i=0;i<4;i++){
        const x=386+i*32;
        panel(enamel,[[x-12,977],[x+12,977],[x+11,944],[x,934],[x-11,941]],60,14,3);
        hub(trim,[x,991,55],front,[[9,0],[8,9]],6);
      }
    });
  });

  fine(()=>{
    bind('chest');
    // Rear jet housing and exposed spine.
    for(let i=0;i<5;i++){
      const y=1392+i*79;
      const z=sh?-241:-225;
      blade(steel,[[0,y,z,21,4],[0,y+33,z-6,58,10],[0,y+71,z+4,51,6]],44,true);
      blade(trim,[[0,y+17,z-9,16,3],[0,y+26,z-14,31,3]],10,true);
    }
    for(let j=0;j<4;j++){
      const y=1864+j*22;
      shell(rubber,[[y,101,99],[y+8,107,104],[y+16,100,99]],16);
    }
    if(sh||storm){
      const r=sh?69:86;
      bezel(0,1624,240,r,front,steel,32);
      if(sh) {
        bezel(0,1624,245,43,front,trim,24);
        bezel(0,1624,246,28,front,steel,20);
      }
      for(let i=0;i<12;i++){
        const a=Math.PI*i/6;
        bolt(1.21*r*Math.sin(a),1624+1.21*r*Math.cos(a),232,4);
      }
    }
    if(bird){
      for(const sign of [-1,1]){
        rib(steel,[[0,1750,257],[sign*65,1610,265],[0,1470,257]],5);
        rib(trim,[[0,1744,255],[sign*29,1610,269],[0,1476,255]],3);
      }
    }
    if(oni){
      panel(steel,[[0,1569],[-85,1610],[-49,1551],[0,1510],[49,1551],[85,1610]],253,12,7);
      for(let i=0;i<3;i++){
        const w=17+i*12,y=1528+i*15;
        rib(glow,[[-w,y+12,264],[0,y,265],[w,y+12,264]],3.2);
      }
    }
    sides(at=>{
      at('chest');
      // Individual bevelled collar panels overlap a shadow gasket.
      for(const [m,z,w] of [[steel,0,1],[enamel,11,.86]]){
        const profile=[[99,1720,215,4],[153,1751,208,52],[207,1794,183,84],[233,1840,134,68],[231,1856,95,30]];
        blade(m,profile.map(([x,y,h,r])=>[x,y,h+z,r*w,13,-r*.28,7]),25);
      }
      rib(trim,[[88,1724,222],[149,1767,230],[206,1803,203],[244,1847,146]],5);
      bolt(177,1771,223,8);
      for(let j=0;j<2;j++){
        const x=126+39*j;
        blade(steel,[[x,1712-j*16,217,3,2],[x+62,1757-j*16,212,19,4,-9,12],[x+117,1810-j*19,174,6,2]],21);
      }
      // Segmented breastplate, with the lower edge following the ribs.
      for(let j=0;j<3;j++){
        const y=1445+74*j;
        const x=sh||storm?115:oni?116:96;
        const z=214+10*j;
        for(const [m,d] of [[rubber,0],[enamel,8]]){
          const y0=y+d;
          panel(m,[[x,y0,0],[191,y0+29,-2],[277,y0+70,-39],[302,y0+106,-61],[209,y0+78,-7],[x+8,y0+41,1]],z+d,33,6,.87);
        }
        rib(j===0?trim:steel,[[x,y+7,z+8],[195,y+36,z+5],[275,y+76,z-29]],4);
        bolt(238,y+71,z-6,5);
      }
      if(oni) {
        blade(rubber,[[33,1619,221,22,8],[66,1670,225,50,14,-9,22],[108,1734,207,89,16,-15,21],[123,1793,173,38,12]],30);
        rib(trim,[[10,1626,235],[56,1666,244],[92,1698,233],[134,1756,210]],4);
        rib(glow,[[116,1560,245],[158,1577,249],[170,1613,244],[219,1628,239],[230,1668,226]],3);
        rib(glow,[[168,1612,245],[151,1648,245],[174,1678,237]],2);
      }
      // The hip and abdomen flex independently of the thorax.
      at('spine');
      for(let i=0;i<3;i++){
        const y=1127+i*79,z=165+8*i,w=160+13*i;
        const outline=[[3,y],[89,y+17],[w,y+59,-57],[w+8,y+102,-64],[83,y+78],[5,y+69]];
        panel(steel,outline,z,35,9);
        panel(sh||bird?enamel:rubber,outline.map(([x,h,d=0])=>[x,h+6,d]),z+8,18,8);
        rib(i===0||sh?trim:enamel,[[6,y+6,z+10],[87,y+24,z+11],[w,y+64,z-46]],3);
        bolt(100,y+50,z+13,5);
      }
      at('thigh',true);
      // Ridges follow the slope of each overlapping skirt plate.
      for(let j=0;j<3;j++){
        const y=733+j*99,x=175-j*14,w=116-j*11,z=185-9*j;
        const tilt=sh?-8:bird?65:35;
        for(const d of [1,-1]){
          const p=(u,t)=>[x+u*w-t*.12,y+t+tilt*u*(1-t/260),d*(z+26-t*.22-35*u-18*u*u)];
          rib(steel,[p(-.89,16),p(0,16),p(.91,16)],4);
          if(sh||storm)rib(trim,[p(-.88,23),p(0,23),p(.9,23)],2);
          for(const u of [-.72,.72])bolt(...p(u,43),6,d===1?front:back);
        }
      }
      at('knee',true);
      hub(rubber,[226,525,-5],out,[[63,-18],[66,17],[54,30]],16);
      bezel(258,525,-5,49,out,trim,16);
      hub(steel,[254,525,-5],out,[[36,0],[32,11]],8);
      bolt(267,525,-5,13,out);
      panel(steel,[[165,449],[207,517,-12],[192,557,-5],[138,557,-5],[123,517,-12]],157,29,6);
      panel(enamel,[[165,462],[197,518,-10],[188,545,-4],[142,545,-4],[133,518,-10]],166,17,6);
      bolt(165,526,173,9);
      for(let i=0;i<3;i++){
        const y=189+i*72,z=98+8*i;
        panel(rubber,[[173,y],[236,y+53,-25],[229,y+80,-21],[163,y+32],[108,y+61,-18],[105,y+35,-19]],z+14,30,5);
        rib(enamel,[[112,y+45,z],[168,y+14,z+19],[229,y+57,z-4]],5);
      }
      at('foot',true);
      // Fluted instep and sole propulsion aperture, visible in flight.
      for(let i=0;i<3;i++){
        const y=54+i*19,z=207-i*46;
        blade(enamel,[[165,y,z,73-i*5,12],[165,y+13,z-23,68-i*5,11]],31);
        rib(steel,[[101+i*6,y+6,z-9],[165,y+7,z+6],[229-i*6,y+6,z-9]],3);
      }
      hub(steel,[165,0,25],[0,-1,0],[[66,-3],[64,6],[52,9]],16);
      hub(trim,[165,-8,25],[0,-1,0],[[49,-1],[43,5]],16);
      hub(glow,[165,-13,25],[0,-1,0],[[36,0],[31,3]],16);
      for(const z of [-73,105,141,178]) blade(rubber,[[165,-4,z,61,8],[165,7,z,66,10]],13);
    });
  });

  fine(()=>{
    sides(at=>{
      if(storm) {
        at('chest');
        for(const [x,y] of [[493,1951],[412,2166],[230,2304]]){
          for(const [z,axis] of [[-392,back],[-247,front]]){
            bezel(x,y,z,65,axis,steel,16);
            for(let i=0;i<6;i++){
              const a=i*Math.PI/3;
              hub(trim,[x+Math.sin(a)*81,y+Math.cos(a)*81,z],axis,[[6,-13],[5,1]],5);
            }
          }
        }
      }
      at('flap',true);
      if(bird){
        for(let i=0;i<5;i++){
          const x=123+67*i, y=1020+102*i, span=i*51;
          const tip=[x+span,y+7,-340];
          const mid=[x+span*.69,y+122,-345];
          const root=[x+span*.27,1595+i*25,-312];
          rib(steel,[tip,mid,root],4);
          rib(trim,[tip,[mid[0]+7,mid[1],-348],[root[0]+8,root[1],-311]],2.8);
          for(const t of [.23,.42,.61]){
            const u=mid[0]*(1-t)+root[0]*t,v=mid[1]*(1-t)+root[1]*t;
            const z=-346+33*t;
            rib(rubber,[[u,v,z],[u+38,v+49,z-3]],2.5);
          }
        }
      }else if(oni){
        for(let i=0;i<6;i++){
          const x=166+i*25,y=1695+i*52,z=-352-2.5*i;
          blade(rubber,[[x,y,z,50,3,0,-22],[x+1,y+10,z,51,3,0,-22]],23,true);
        }
        rib(trim,[[186,1650,-306],[273,1812,-336],[376,2032,-332]],6);
        blade(steel,[[195,1748,-198,22,4],[275,1950,-206,46,7],[338,2088,-198,43,4]],24);
      }else {
        for(let i=0;i<4;i++){
          const y=1510+i*58;
          blade(steel,[[113,y,-269,28,3],[114,y+31,-269,35,4]],40,true);
          blade(trim,[[114,y+7,-274,24,3],[115,y+15,-275,26,4]],8,true);
        }
      }
      if(!bird){
        at('nozzle',true);
        const y=sh?1404:1459;
        hub(steel,[123,y,-222],[0,-1,-.44],[[68,-47],[76,-40],[74,-21],[61,-16]],16);
        hub(steel,[123,y,-222],[0,-1,-.44],[[59,43],[57,50],[47,53]],16);
        hub(glow,[123,y,-222],[0,-1,-.44],[[43,53],[38,57]],16);
      }
    });
  });
  // Rear-facing flight hardware. Keep flexible seals visible between the
  // metal segments so the elbow and knee can fold without merging plates.
  fine(()=>{
    sides(at=>{
      at('shoulder',true);
      blade(steel,[[408,1731,-141,45,5],[420,1786,-147,85,8],[402,1850,-119,70,6],[392,1873,-68,22,4]],25,true);
      blade(enamel,[[409,1743,-152,28,3],[420,1789,-156,68,6],[402,1843,-127,59,4],[395,1869,-71,16,4]],17,true);
      rib(trim,[[386,1750,-153],[418,1768,-163],[467,1788,-155]],4);
      at('elbow',true);
      const d=oni?1.23:1;
      blade(steel,[[433,1127,-68,23,4],[447,1238,-85*d,65,10],[446,1343,-90*d,71,10],[435,1427,-68,24,7]],33,true);
      blade(enamel,[[431,1152,-78,18,5],[431,1233,-94*d,40,7],[430,1333,-98*d,48,9],[429,1405,-83,16,4]],21,true);
      rib(trim,[[430,1159,-84],[409,1235,-101*d],[406,1311,-107*d],[429,1398,-88]],3);
      for(let j=0;j<3;j++){
        const y=1240+31*j,z=(-98-2*j)*d;
        blade(rubber,[[471,y,z,21,4,6,-8],[470,y+15,z,22,5,6,-8]],20,true);
      }
      at('hand',true);
      blade(enamel,[[432,988,-42,18,5],[433,1013,-53,47,9],[430,1067,-47,48,7],[431,1090,-43,23,5]],23,true);
      rib(steel,[[392,1037,-52],[435,1024,-65],[474,1041,-53]],4);
      at('thigh',true);
      blade(steel,[[165,565,-83,21,8],[169,645,-99,65,11],[166,731,-110,77,12],[166,837,-119,82,9]],29,true);
      blade(enamel,[[176,593,-98,19,6],[182,643,-109,48,13],[185,748,-123,65,12],[191,828,-128,57,10]],32,true);
      for(let j=0;j<3;j++){
        const y=632+32*j,z=-125-j*5;
        blade(rubber,[[177,y,z,34,3,-4,8],[176,y+12,z,34,3,-4,8]],17,true);
      }
      at('knee',true);
      for(let j=0;j<3;j++){
        const y=438+j*23;
        blade(steel,[[165,y,-109,59,9],[165,y+12,-112,55,10]],32,true);
      }
      for(const side of [-1,1]){
        const x=173+side*42;
        rib(trim,[[167+side*12,171,-125],[x,294,-142],[x+side*9,366,-144],[169+side*24,412,-123]],4);
      }
      at('foot',true);
      for(let i=0;i<8;i++){
        const t=i*Math.PI/4;
        hub(trim,[165+54*Math.sin(t),-6,25+54*Math.cos(t)],[0,-1,0],[[5,-3],[4,5]],5);
      }
      if(!bird){
        at('nozzle',true);
        const y=sh?1404:1459;
        const axis=[0,-1,-.44];
        for(let i=0;i<12;i++){
          const a=i*Math.PI/6;
          const p=[123+65*Math.sin(a),y+26*Math.cos(a),-222-60*Math.cos(a)];
          hub(rubber,p,axis,[[5,-28],[6,23],[4,39]],5);
        }
        hub(steel,[123,y,-222],axis,[[36,61],[35,65]],18);
        hub(glow,[123,y,-222],axis,[[29,65],[25,68]],18);
      }
    });
  });

}
