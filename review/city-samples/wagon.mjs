import { workshop, joint, sides } from './shape.mjs';

export function wagon(source) {
  const root=joint(null,'SeafrontEstate');
  const {surface,line,ball,loft,build}=workshop();
  const paint=0x394967, trim=0x141a27, chrome=0x9baec5, window=0x243858;
  const body='BodyPaint', glass='TintedGlass', metal='Alloy';
  // Reuse the fleet rig and machined wheel meshes. Bake the old non-uniform
  // root transform into the pivots so a rolling tyre stays round.
  for(const pivot of [...source.scene.children[0].children]) {
    if (!/^(Steer|Axle)/.test(pivot.name)) continue;
    pivot.position.set(Math.sign(pivot.position.x)*1.55,.395,Math.sign(pivot.position.z)*.865);
    pivot.scale.set(1.15,1.15,1.04);
    root.add(pivot);
  }
  const height=x=>1.014-.087*Math.max(x-1.22,0)-.065*Math.max(-x-1.97,0);
  const width=x=>.994-.29*Math.max(0,Math.abs(x)-2.22);
  const stations=[-2.512,-2.48,-2.4,-2.22,-2.08];
  for (const x of [-1.55,1.55]) {
    for(let i=0;i<=24;i++) stations.push(x-.452*Math.cos(Math.PI*i/24));
    if (x<0) stations.push(-1,0,1);
  }
  stations.push(2.09,2.22,2.38,2.47,2.512);
  for (const s of sides) {
    const shell=stations.map(x=>{
      const r=Math.abs(x)-1.55, arch=Math.abs(r)<=.4521;
      const y=arch?.396+Math.sqrt(Math.max(0,.452**2-r**2)):.236+.08*Math.max(0,Math.abs(x)-1.94);
      const w=width(x), h=height(x);
      return [[x,y,s*(w-.015)],[x,y+.028,s*w],[x,y+(h-y)*.56,s*(w+.012)],
        [x,h-.071,s*(w+.005)],[x,h-.034,s*(w-.009)],[x,h,s*(w-.053)]];
    });
    surface(root,paint,shell,body);
    for (const row of [shell[0],shell.at(-1)]) {
      surface(root,paint,row.map(([x,y,z])=>[[x,y,z],[x,y,s*.82]]),body);
    }
    for (const x of [-1.55,1.55]) {
      const edge=Array.from({length:25},(_,i)=>{
        const a=Math.PI*i/24;
        return [x-.452*Math.cos(a),.396+.452*Math.sin(a),s*.994];
      });
      line(root,trim,edge,.032,'Finish',7,24);
      surface(root,trim,edge.map(([u,y,z])=>[[u,y,z],[u,y-.01,s*.689]]));
      line(root,chrome,edge.map(([u,y])=>[u,y+.027,s*1.009]),.006,metal,4,24);
    }
    line(root,trim,[[-1.1,.29,.981*s],[0,.265,s],[1.1,.29,.981*s]],.048,'Finish',7,6);
    line(root,chrome,[[-1.07,.308,1.026*s],[0,.291,1.039*s],[1.07,.308,1.026*s]],.008,metal);
    for(const x of [-1.07,-.14,1.052]) {
      line(root,trim,[[x,.313,s*1.001],[x-.013,.684,s*1.011],[x-.02,.946,s*1.008],[x-.01,1.018,s*.938]],.008,'Fabric',6,12);
    }
    for (const x of [-.92,.045]) {
      ball(root,trim,[x,.872,s*1.009],[.129,.039,.014]);
      ball(root,chrome,[x,.884,s*1.024],[.103,.021,.017],metal);
    }
    line(root,chrome,[[-2.3,.968,s*.965],[-1.65,.966,s*.997],[1.22,.966,s*.997],[2.26,.872,s*.974]],.008,metal,5,20);
  }
  // Dark undertray and inner liners close the fender cutouts.
  loft(root,trim,[[.239,0,0,2.28,.68],[.32,0,0,2.445,.706],[.9,0,0,2.43,.704]],'Finish',24,.28);
  // Wrap-around bonnet, sweeping windscreen, long roof and rear hatch.
  const stationsTop=[[-2.512,.94,.856],[-2.39,1.06,.935],[-2.11,1.596,.816],
    [-1.974,1.679,.789],[-1.66,1.695,.791],[.104,1.683,.791],[.392,1.63,.807],
    [1.245,1.027,.94],[1.495,1,.946],[2.23,.934,.925],[2.472,.898,.86],[2.512,.847,.84]];
  for(let i=1;i<stationsTop.length;i++) {
    const pane=i===2||i===7;
    const section=stationsTop.slice(i-1,i+1).map(([x,h,w])=>[-1,-.94,-.76,-.5,0,.5,.76,.94,1].map(z=>
      [x,h+.052*(1-z*z)+(x>1.3&&Math.abs(z)===.76?.026:0),w*z]));
    surface(root,pane?window:paint,section,pane?glass:body);
  }
  for(const s of sides) {
    const side=(pts,c,m,sep=0)=>{
      const v=pts.map(([x,y])=>[x,y,s*(.952-(y-1)*.237+sep)]);
      surface(root,c,[[v[0],v[1]],[v[3],v[2]]],m);
    };
    side([[-2.41,.981],[1.247,.981],[.382,1.634],[-2.111,1.64]],trim,'Finish');
    side([[-2.333,1.071],[-1.348,1.058],[-1.193,1.582],[-2.038,1.581]],window,glass,.011);
    side([[-1.27,1.053],[-.179,1.044],[-.154,1.587],[-1.13,1.585]],window,glass,.011);
    side([[-.071,1.043],[1.122,1.034],[.348,1.576],[-.05,1.587]],window,glass,.011);
    side([[-2.494,.917],[-2.357,.989],[-2.075,1.646],[-2.176,1.583]],paint,body,-.005);
    line(root,chrome,[[-2.35,1.055,s*.959],[-1.38,1.036,s*.961],[.4,1.026,s*.961],[1.19,1.026,s*.961]],.014,metal,6,9);
    line(root,paint,[[-2.36,1.01,s*.94],[-2.103,1.613,s*.814],[-1.86,1.639,s*.804],[.33,1.624,s*.811],[1.224,1.021,s*.93]],.05,body,8,21);
    line(root,paint,[[-1.99,1.647,.79*s],[-1.27,1.664,.79*s],[.304,1.646,.79*s]],.038,body,8,8);
    line(root,trim,[[.934,1.037,s*.927],[.915,1.117,s*1.035]],.03);
    ball(root,paint,[.919,1.137,s*1.066],[.107,.064,.106],body);
    ball(root,chrome,[.844,1.139,s*1.075],[.033,.045,.085],glass);
    line(root,trim,[[-2.124,1.641,s*.644],[-1.95,1.736,s*.653],[-1.13,1.766,s*.653],[.023,1.749,s*.653],[.259,1.682,s*.642]],.032,'Finish',8,16);
    for(const x of [-1.607,-.114]) {
      loft(root,trim,[[1.726,x,s*.675,.112,.077],[1.827,x,s*.675,.081,.073],[1.854,x,s*.675,.064,.058]],'Finish',8,.55);
    }
    for(const x of [-2.33,2.33]){
      const rear=x<0;
      ball(root,trim,[x,rear?.818:.76,s*.961],[.17,.087,.045]);
      ball(root,rear?0xeb2336:0xffbd54,[x,rear?.824:.761,s*.974],[.158,.046,.04],rear?'BrakeLamps':'Headlights');
    }
  }
  for(const x of [-1.607,-.114]) line(root,chrome,[[x,1.823,-.842],[x,1.866,0],[x,1.823,.842]],.029,metal,8,14);
  for (const s of sides) {
    const front=s===1, x=2.513*s;
    surface(root,paint,[[.28,.895],[.397,.926],[.62,.941],[.82,.925],[front?.9:.995,.862]].map(([y,w])=>
      [-1,-.9,.9,1].map(k=>[x+s*.016*(1-Math.abs(k)),y,k*w])),body);
    ball(root,trim,[x,.382,0],[.046,.119,.925]);
    ball(root,chrome,[x,.342,0],[.052,.029,.694],metal);
    for(const z of [-.642,.642]) {
      const y=front?.767:.805;
      ball(root,trim,[x,y,z],[.038,.114,.298]);
      for(const offset of [-.029,.029]) {
        line(root,front?0xfff3dc:0xff1936,[[x+s*.041,y+offset,z-.234],[x+s*.052,y+offset+.005,z],[x+s*.041,y+offset,z+.234]],
          .017,front?'Headlights':'BrakeLamps',7,8);
      }
    }
    if(front) {
      ball(root,trim,[x,.707,0],[.05,.163,.427]);
      for(let i=-2;i<=2;i++) line(root,chrome,[[2.543,.71+i*.043,-.33],[2.57,.71+i*.043,0],[2.543,.71+i*.043,.33]],.009,metal,5,6);
    } else {
      ball(root,trim,[-2.538,.638,0],[.028,.095,.275]);
      const plate=loft(root,0xf6bb50,[[-.007,0,0,.066,.189],[.008,0,0,.066,.189]],'Finish',16,.19);
      plate.rotateZ(Math.PI/2).translate(-2.567,.636,0);
      for(const [i,u] of [-.117,-.078,-.021,.023,.064,.109].entries()){
        const corners=[[.021,-.013],[.021,.013],[-.021,.013],[-.021,-.013]];
        const glyph=[[3,0,1,2],[0,1,2,3,0],[3,0,1],[0,1,2],[3,0,1,2,3],[3,0,1,2]][i];
        line(root,trim,glyph.map(j=>[-2.577,.636+corners[j][0],u+corners[j][1]]),.005,'Fabric',4);
      }
      line(root,paint,[[-2.167,1.639,-.809],[-2.178,1.692,0],[-2.167,1.639,.809]],.048,body,8,16);
    }
  }
  build();
  return {root,animations:source.animations};
}
