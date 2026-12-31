import * as T from 'three';
import { workshop,joint,sides,tau } from './shape.mjs';

export function launch() {
  const root=joint(null,'SundownLaunch');
  const {surface,line,loft,ball,build}=workshop();
  const ivory=0xf5e8d4, teal=0x0b4657, deck=0xaa6136, leather=0xc87943, chrome=0xb7cbd6;
  const ink=0x142238, gold=0xfebe62, alloy='Alloy';
  // A reverse transom, a continuous spray chine and rising sheer at the bow.
  const ribs=[[-4.26,.95,.76],[-4.04,1.16,.74],[-3.67,1.27,.73],[-2.61,1.379,.72],
    [-1.4,1.42,.735],[0,1.418,.776],[1.24,1.342,.863],[2.15,1.149,.976],
    [2.98,.82,1.104],[3.75,.458,1.212],[4.3,.132,1.27],[4.48,0,1.289]];
  const rings=ribs.concat(ribs.slice(0,-1).reverse().map(([x,z,y])=>[x,-z,y]));
  const bands=[[-.55,.12,.91,ink],[-.135,.763,.964,teal],[.04,.879,.982,teal],
    [.114,.89,.984,gold],[.168,.902,.985,teal],[.68,.979,.995,teal],[.75,.99,1,ivory],
    [.926,1,1,teal],[.97,1.001,1,chrome],[1,1,1,ivory],[1.012,.933,.973,ivory],[.984,.907,.965,deck]];
  const ring=([height,width,length])=>rings.map(([x,z,y])=>[length*x,height<0?height:height*y,z*width]);
  for(let i=1;i<bands.length;i++){
    const c=bands[i][3];
    surface(root,c,[ring(bands[i-1]),ring(bands[i])],c===chrome?alloy:'BodyPaint',true);
  }
  const widthAt=x=>{
    const i=ribs.findIndex(r=>r[0]>=x);
    const [x1,w1,y1]=ribs[i-1], [x2,w2,y2]=ribs[i];
    const f=(x-x1)/(x2-x1);
    return [w1+(w2-w1)*f,y1+(y2-y1)*f];
  };
  const plank=(x,k)=>{
    const [w,h]=widthAt(x);
    return [.965*x,.984*h+.028*(1-k*k),k*w*.907];
  };
  for(const [start,end] of [[-4.25,-3.11],[1.31,4.46]]) {
    const xs=Array.from({length:13},(_,i)=>start+(end-start)*i/12);
    for(let i=-10;i<10;i++){
      const a=i/10,b=(i+1)/10;
      surface(root,[0xb77145,0xce8851,0xbc7141][(i+10)%3],xs.map(x=>[plank(x,a),plank(x,b)]));
      line(root,0x643722,xs.map(x=>plank(x,a)),.008,'Finish',4,12);
    }
  }
  loft(root,ink,[[.34,-.89,0,2.34,1.19],[.722,-.89,0,2.28,1.2]],'Finish',28,.27);
  for(const s of sides){
    const rim=ribs.slice(1,10).map(([x,z,y])=>[x,y+.02,s*z*.962]);
    line(root,chrome,rim,.026,alloy,8,32);
    const rail=ribs.slice(6).map(([x,z,y],i)=>[x,y+(i?.23:.028),s*z*.948]);
    line(root,chrome,rail,.023,alloy,7,24);
    for(const i of [1,3,4]) {
      const [x,y,z]=rail[i];
      line(root,chrome,[[x,y-.245,z],[x,y,z]],.016,alloy);
    }
    line(root,ivory,[[-3.95,.74,s*1.01],[-2.65,.775,s*1.19],[-.78,.795,s*1.245],[1.45,.893,s*1.178]],.07,'Finish',8,20);
    for(const x of [-2.82,-2.29,-1.76]){
      ball(root,chrome,[x,.415,s*(1.318+.039*(x+2.82))],[.152,.097,.04],alloy);
      ball(root,ink,[x,.416,s*(1.346+.039*(x+2.82))],[.129,.078,.023],'TintedGlass');
    }
    // Matching bucket seats with contrast piping and stitched centre panels.
    const z=.567*s;
    loft(root,ivory,[[.69,-.17,z,.226,.236],[.83,-.17,z,.299,.313],[.92,-.17,z,.289,.32]],'Finish',14,.55);
    ball(root,leather,[-.157,.919,z],[.314,.105,.327]);
    loft(root,leather,[[.88,-.398,z,.115,.31],[1.154,-.453,z,.124,.341],
      [1.37,-.522,z,.11,.277],[1.435,-.541,z,.086,.232]],'Finish',16,.67);
    for (let j=-2;j<3;j++) line(root,0x884526,[[-.278,1.017,z+j*.069],[-.338,1.177,z+j*.069],[-.417,1.361,z+j*.069]],.007);
    line(root,ivory,[[-.4,.963,z-.308],[-.502,1.385,z-.256],[-.53,1.43,z],
      [-.502,1.385,z+.256],[-.4,.963,z+.308]],.014,'Finish',6,16);
    // Twin outboards sit behind the transom.
    loft(root,ink,[[-.31,-4.26,z,.13,.138],[.66,-4.29,z,.159,.188],[.798,-4.345,z,.292,.229],
      [1.203,-4.397,z,.331,.265],[1.281,-4.357,z,.255,.23],[1.31,-4.365,z,.184,.171]],'BodyPaint',14,.65);
    loft(root,gold,[[1.072,-4.39,z,.329,.269],[1.126,-4.399,z,.337,.269]],'Finish',14,.65);
    ball(root,s>0?0x31bb88:0xe9442c,[1.42,.943,s*1.257],[.096,.054,.065]);
  }
  for(let i=-3;i<=3;i++) ball(root,leather,[-2.64,.836,i*.292],[.511,.128,.184]);
  loft(root,ivory,[[.728,-2.99,0,.159,1.14],[1.103,-3.119,0,.154,1.113],[1.16,-3.101,0,.095,1.045]],'Finish',20,.48);
  line(root,leather,[[-3.07,1.095,-1.08],[-3.07,1.131,0],[-3.07,1.095,1.08]],.078);
  const base=[], top=[];
  for(let i=-12;i<=12;i++) {
    const u=i/12;
    base.push([1.478-2.435*u**6,.917-.097*u*u,1.164*u*(1.39-.39*u*u)]);
    top.push([.839-1.796*u**6,1.57-.746*u**6,1.074*u*(1.43-.35*u*u)]);
  }
  surface(root,0x275169,[base,top],'TintedGlass');
  for(const row of [base,top])line(root,chrome,row,.026,alloy,8,38);
  for(const i of [4,12,20])line(root,chrome,[base[i],top[i]],.022,alloy);
  ball(root,ivory,[.963,.948,0],[.419,.236,1.135]);
  addWheel();
  function addWheel(){
    const points=Array.from({length:22},(_,i)=>[.441-.066*Math.sin(i*tau/22),1.092+.165*Math.sin(i*tau/22),.56+.178*Math.cos(i*tau/22)]);
    line(root,ink,points,.021,'Finish',6,22,true);
    for(let i=0;i<3;i++)line(root,chrome,[[.441,1.092,.56],points[7*i]],.016,alloy);
    line(root,ink,[[.441,1.092,.56],[.708,1,.56]],.054);
  }
  build();
  return {root,animations:[new T.AnimationClip('AtAnchor',4,[
    new T.VectorKeyframeTrack(root.name+'.position',[0,1,2,3,4],[0,0,0,0,.055,0,0,0,0,0,-.055,0,0,0,0]),
    new T.QuaternionKeyframeTrack(root.name+'.quaternion',[0,1,2,3,4],[0,1,0,-1,0].flatMap(s=>
      new T.Quaternion().setFromEuler(new T.Euler(.031*s,0,.017*s)).toArray()))
  ])]};
}
