import { workshop, joint, sides, tau } from './shape.mjs';

const ink=0x172035, denim=0x293a58, coat=0x15728a, deep=0x103c56, cream=0xf0dfc6;
const accent=0xf7845d, lining=0xc44149, gold=0xf8b13b, skin=0xb16547, hair=0x211627;

// The rigid meshes use the courier's joint names. All coordinates are local
// to those joints, so the same three motion clips work with every wardrobe.
export function outfit(style, distant) {
  const root=joint(null,'Outfit');
  const {ball,line,loft,surface,build}=workshop();
  const head=joint(root,'Head'), chest=joint(root,'Jacket');
  const n=distant?6:14;
  if(distant) {
    loft(chest,coat,[[-.075,0,0,.13,.19],[.18,0,0,.13,.17],[.38,0,0,.14,.227],
      [.46,0,0,.08,.104]],'Fabric',6);
    loft(head,skin,[[-.085,0,0,.062,.061],[.018,.035,0,.076,.077],[.126,0,0,.115,.11],
      [.19,0,0,.094,.091]],'Fabric',6);
    loft(head,hair,[[.115,-.044,0,.085,.102],[.176,0,0,.125,.116],[.259,-.01,0,.08,.079]],'Fabric',6);
    for(const side of sides) {
      const tag=side<0?'Left':'Right';
      for(const [name,color,top,bottom,a,b,z] of [
        ['Hip',denim,.02,-.45,.097,.059,0],['Knee',denim,.025,-.385,.066,.046,0],
        ['Shoulder',coat,.044,-.322,.089,.07,side*.046],['Elbow',coat,.025,-.28,.068,.05,0]
      ])loft(joint(root,tag+name),color,[[bottom,0,z,b,b],[top,0,0,a,a]],'Fabric',5);
      loft(root.getObjectByName(tag+'Elbow'),skin,[[-.38,.01,0,.031,.028],[-.255,0,0,.046,.04]],'Fabric',5);
      loft(joint(root,tag+'Ankle'),0xd37648,[[-.093,.05,0,.141,.059],[.018,.014,0,.098,.052]],'Finish',6,.65);
    }
  }
  if(style===0 && distant) {
    ball(head,hair,[-.12,.306,0],[.116,.104,.11],'Fabric',0,6,4);
    for(const s of sides)ball(head,gold,[0,.113,s*.116],[.05,.06,.031],'Finish',0,6,4);
  }
  if(style===1 || style===6) {
    // A rolled wool watch cap, or a curved peak with a contrasting bill.
    loft(head,lining,[[.14,0,0,.128,.13],[.218,-.006,0,.143,.132],
      [.283,-.024,0,.112,.096],[.303,-.025,0,.061,.05]],'Fabric',n);
    loft(head,accent,[[.137,0,0,.137,.134],[.193,0,0,.14,.136]],'Fabric',n);
    if(style===6) ball(head,deep,[.133,.151,0],[.104,.014,.117],'Fabric',-.11,n,4);
    else if(!distant)ball(head,cream,[.117,.168,.061],[.019,.018,.017]);
  }
  if(style===2 || style===5) {
    // Straight bob and longer swept-back style.
    const base=style===2?-.045:-.169;
    loft(head,hair,[[base,-.128,0,.069,.118],[.047,-.095,0,.082,.131],
      [.176,-.055,0,.097,.123],[.235,-.043,0,.083,.109]],'Fabric',n);
    for(const s of sides) {
      loft(head,hair,[[base,-.058,s*.107,.068,.037],[.093,-.014,s*.102,.072,.032],
        [.201,.006,s*.083,.082,.04],[.247,-.01,s*.056,.062,.034]],'Fabric',distant?5:10);
    }
    if(!distant)ball(head,hair,[.074,.197,0],[.065,.057,.108],'Fabric',-.32);
  }
  if(style===3 || style===7) {
    ball(head,hair,[-.03,.206,0],[.142,.112,.141],'Fabric',0,n,6);
    if(!distant)for(let i=0;i<16;i++) {
      const a=tau*i/16;
      ball(head,hair,[-.028+.109*Math.cos(a),.205+.019*Math.sin(a*5),.112*Math.sin(a)],
        [.046,.063,.049],'Fabric',a,7,5);
    }
  }
  if(style===4) {
    ball(head,hair,[.027,.209,0],[.121,.066,.105],'Fabric',.28,n,6);
    if(!distant)loft(head,hair,[[.001,.058,0,.05,.052],[.017,.033,0,.08,.073],
      [.043,.01,0,.098,.087]],'Fabric',14);
  }
  if(!distant && [2,4].includes(style)) {
    for(const s of sides) {
      const rim=Array.from({length:14},(_,j)=>[.13-.008*Math.cos(tau*j/14),.112+.03*Math.sin(tau*j/14),
        s*(.052+.038*Math.cos(tau*j/14))]);
      line(head,ink,rim,.004,'Finish',5,14,true);
      line(head,ink,[[.122,.114,s*.088],[.072,.118,s*.104],[.006,.12,s*.109]],.004);
    }
    line(head,ink,[[.129,.117,-.015],[.129,.117,.015]],.004);
  }
  if(distant && (style===0||style===3)) {
    loft(chest,accent,[[.351,-.052,0,.123,.171],[.49,-.045,0,.172,.159]],'Fabric',6);
  }
  if([2,4,7].includes(style)) {
    // The open front clears a raised thigh. The longer tails fall behind
    // the hips instead of forming a solid skirt through the stride.
    const length=style===4?.15:.25;
    const hem=(t)=>Array.from({length:n+1},(_,i)=>{
      const a=.02+1.5*t+(tau-.04-3*t)*i/n;
      return [(.162+.047*t)*Math.cos(a)-.04*t,
        .063-t*(.11+length*(.67-.33*Math.cos(a))),(.215+.035*t)*Math.sin(a)];
    });
    surface(chest,coat,[hem(1),hem(.7),hem(.36),hem(0)],'Fabric');
    if(!distant) {
      loft(chest,deep,[[.051,0,0,.153,.199],[.087,0,0,.153,.199]],'Fabric',16);
      for(const s of sides) {
        line(chest,deep,[[.046,.451,s*.13],[.107,.381,s*.116],[.131,.358,s*.098],
          [.15,.31,s*.062],[.144,.24,s*.011]],.018,'Fabric',6,10);
        for(let i=0;i<4;i++)ball(chest,gold,[.148,.232-.078*i,.055*s],[.012,.012,.012]);
      }
    }
  }
  if(style===7) {
    loft(chest,deep,[[.399,0,0,.121,.144],[.466,0,0,.125,.145],[.48,0,0,.122,.139]],'Fabric',n);
    if (!distant) for (const s of sides) {
      ball(head,gold,[.012,.078,.112*s],[.013,.017,.01],'Alloy');
      line(chest,deep,[[.099,.413,.115*s],[.152,.36,.085*s],[.155,.327,.109*s],
        [.139,.256,.033*s]],.023,'Fabric',7,8);
    }
  }
  if([1,2].includes(style)) {
    loft(chest,lining,[[.399,.013,0,.12,.139],[.466,0,0,.132,.146],[.515,0,0,.123,.133]],'Fabric',n);
    if(!distant) {
      loft(chest,accent,[[.453,0,0,.139,.151],[.504,0,0,.128,.148]],'Fabric',16);
      line(chest,lining,[[.107,.47,.066],[.138,.403,.062],[.16,.315,.076],[.147,.206,.066]],.031,'Fabric',7,10);
    }
  }
  if([1,3,5,6].includes(style)) {
    loft(chest,deep,[[.02,-.163,0,.08,.129],[.051,-.184,0,.098,.143],
      [.309,-.175,0,.1,.151],[.396,-.137,0,.073,.099]],'Fabric',n,.68);
    if(!distant) {
      loft(chest,lining,[[.074,-.268,0,.032,.106],[.21,-.267,0,.039,.116]],'Fabric',12,.6);
      for(const s of sides) line(chest,deep,[[-.198,.26,s*.107],[-.088,.429,s*.146],[.061,.425,s*.141],
        [.119,.322,s*.131],[.082,.17,s*.162],[-.134,.088,s*.123]],.019,'Fabric',7,14);
    }
  }
  build();
  return root;
}
