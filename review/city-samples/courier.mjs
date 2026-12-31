import * as T from 'three';
import { workshop, joint, sides, tau } from './shape.mjs';

export function walker(style = 0) {
  const {ball,loft,line,build}=workshop();
  const root=joint(null,'HarbourCourier'), pelvis=joint(root,'Hips',0,.916,0);
  const chest=joint(pelvis,'Jacket'), head=joint(chest,'Head',0,.536);
  const ink=0x172035, denim=0x293a58, teal=0x15728a, deep=0x103c56, cream=0xf0dfc6;
  const orange=0xf7845d, coral=0xc44149, gold=0xf8b13b, skin=0xb16547, hair=0x211627;
  // Bomber jacket with rolled hem, padded panels and an asymmetric hood.
  loft(chest,deep,[[-.086,0,0,.121,.179],[-.019,0,0,.129,.19],[.42,0,0,.115,.189]]);
  loft(chest,teal,[[-.04,0,0,.126,.18],[-.012,0,0,.145,.207],[.078,.004,0,.14,.193],
    [.102,.009,0,.131,.181],[.131,.009,0,.137,.184],[.199,.01,0,.129,.169],
    [.235,.01,0,.12,.161],[.31,.02,0,.137,.187],[.36,.015,0,.132,.2],
    [.408,.002,0,.112,.22],[.445,0,0,.094,.174],[.48,0,0,.071,.084]],'Fabric',20);
  const zip=[[.148,-.02,0],[.148,.07,0],[.139,.1,0],[.149,.14,0],[.134,.225,0],
    [.16,.31,0],[.151,.365,0],[.108,.42,0],[.089,.46,0]];
  line(chest,ink,zip,.009,'Fabric',6,18);
  line(chest,cream,zip.map(([x,y,z])=>[x+.007,y,z]),.0025,'Finish',4,18);
  if (style === 0 || style === 3) {
    loft(chest,coral,[[.335,-.108,0,.059,.109],[.39,-.073,0,.128,.176],
      [.45,-.04,0,.17,.181],[.496,-.035,0,.155,.152],[.53,-.046,0,.118,.13]],'Fabric',18);
    loft(chest,orange,[[.469,-.024,0,.147,.159],[.501,-.028,0,.161,.163],
      [.526,-.04,0,.138,.145],[.533,-.038,0,.11,.119]],'Fabric',18);
  }
  loft(chest,skin,[[.45,0,0,.064,.067],[.57,.006,0,.057,.059],[.626,0,0,.07,.07]]);
  // Sculpted chin, cheekbones, forehead and hairline.
  loft(head,skin,[[.002,.066,0,.036,.038],[.018,.04,0,.068,.066],[.058,.018,0,.098,.087],
    [.092,.009,0,.111,.102],[.119,.008,0,.107,.102],[.153,.005,0,.113,.104],
    [.19,0,0,.107,.099],[.226,0,0,.079,.079],[.24,0,0,.026,.038]],'Fabric',20);
  const smile = [.003,0,.001,.005,-.001,.004,0,.007][style];
  const nose = [.019,.022,.017,.021,.024,.018,.02,.019][style];
  ball(head,skin,[.116,.084,0],[nose,.016,.018],'Fabric');
  ball(head,0x8e3940,[.112,.047,0],[.006,.008,.029],'Fabric');
  line(head,0x541e2c,[[.111,.047+smile,-.029],[.12,.047,0],[.111,.047+smile,.029]],.0023,'Fabric',4,6);
  loft(head,hair,[[.038,-.064,0,.054,.069],[.095,-.043,0,.095,.103],[.135,-.034,0,.105,.112],
    [.163,-.007,0,.121,.115],[.207,-.015,0,.124,.107],[.248,-.03,0,.107,.089],[.277,-.042,0,.054,.055]],'Fabric',20);
  if (style === 0) {
    ball(head,coral,[-.102,.25,0],[.068,.045,.071],'Fabric');
    ball(head,hair,[-.122,.302,0],[.113,.094,.109],'Fabric',.2,14,10);
    for(let i=0;i<12;i++) {
      const a=i*tau/12;
      ball(head,i%3?hair:0x332034,[-.122+.079*Math.cos(a),.31+.023*Math.sin(a*3),.073*Math.sin(a)],
        [.048,.071,.043],'Fabric',a*.32,8,6);
    }
    line(head,gold,Array.from({length:15},(_,i)=>[.016,.113+.162*Math.sin(i*Math.PI/14),.119*Math.cos(i*Math.PI/14)]),.014,'Finish',8,20);
  }
  const legs=[], arms=[];
  for(const s of sides) {
    const tag=s<0?'Left':'Right';
    ball(head,cream,[.106,.114,s*.046],[.007,.011,.025]);
    ball(head,0x29192a,[.112,.114,s*.044],[.006,.012,.012]);
    ball(head,0xfff2ce,[.118,.118,s*.041],[.002,.003,.003]);
    for(const [h,c,r] of [[.122,hair,.003],[.142,0x301d26,.005]])
      line(head,c,[[.116,h-.003,.021*s],[.109,h+.004,.048*s],[.092,h,.075*s]],r,'Fabric',5,6);
    if (style === 0) {
      ball(head,ink,[.001,.103,s*.113],[.055,.064,.027]);
      ball(head,gold,[.001,.103,s*.131],[.048,.056,.021],'Finish',0,14);
      ball(head,deep,[.001,.103,s*.149],[.033,.04,.01]);
      line(head,gold,[[-.013,.092,s*.159],[.001,.114,s*.16],[.015,.092,s*.159]],.003);
    }
    if (style === 0 || style === 3) {
      line(chest,cream,[[.112,.498,.079*s],[.09,.459,.071*s],[.119,.411,.064*s],[.148,.333,.058*s]],.004,'Fabric',5,10);
    }
    line(chest,deep,[[.081,.029,.17*s],[.107,.091,.133*s],[.123,.166,.103*s]],.009);
    line(chest,orange,[[.088,.034,.17*s],[.114,.092,.133*s],[.129,.16,.103*s]],.003);
    if (style !== 0) ball(head,skin,[.005,.097,s*.101],[.021,.032,.014],'Fabric');
    const upper=joint(chest,tag+'Shoulder',0,.381,s*.201);
    const lower=joint(upper,tag+'Elbow',0,-.303,s*.046);
    arms.push({upper,lower,s});
    loft(upper,teal,[[-.333,0,s*.048,.068,.064],[-.281,0,s*.043,.077,.076],
      [-.247,0,s*.034,.072,.069],[-.21,0,s*.035,.08,.075],[-.134,0,s*.024,.082,.079],
      [-.04,0,s*.006,.096,.084],[.022,0,0,.087,.076],[.065,0,-.018*s,.057,.049],[.073,0,-.03*s,.024,.028]]);
    if (style === 0 || style === 3 || style === 6) {
      for (const [h,c,w] of [[-.145,cream,.022],[-.182,orange,.011]])
        loft(upper,c,[[h,0,s*.028,.085,.081],[h+w,0,s*.026,.085,.081]]);
      ball(upper,deep,[.003,-.057,s*.087],[.043,.051,.009]);
      line(upper,cream,[[-.022,-.073,s*.098],[0,-.036,s*.099],[.022,-.073,s*.098]],.005);
    }
    loft(lower,teal,[[-.239,0,0,.052,.05],[-.2,0,0,.069,.067],[-.129,0,0,.074,.069],
      [-.095,0,0,.067,.064],[-.06,0,0,.081,.074],[.025,0,0,.07,.065],[.05,0,0,.047,.05]]);
    loft(lower,deep,[[-.27,0,0,.046,.044],[-.216,0,0,.061,.057]]);
    ball(lower,skin,[0,-.316,0],[.046,.076,.031],'Fabric',-.1);
    ball(lower,skin,[.035,-.303,-.018*s],[.021,.042,.019],'Fabric',.32);
    const thigh=joint(pelvis,tag+'Hip',0,0,.092*s);
    const shin=joint(thigh,tag+'Knee',0,-.427);
    const shoe=joint(shin,tag+'Ankle',0,-.415);
    legs.push({thigh,shin,shoe,s});
    loft(thigh,denim,[[-.46,0,0,.051,.052],[-.42,0,0,.061,.061],[-.374,0,0,.067,.063],
      [-.331,.002,0,.062,.065],[-.161,-.007,0,.091,.083],[-.066,-.009,0,.101,.092],[.037,0,0,.094,.086]]);
    line(thigh,0x51617b,[[-.003,-.03,.092*s],[0,-.174,.084*s],[0,-.34,.066*s],[0,-.41,.063*s]],.003);
    loft(shin,denim,[[-.386,0,0,.044,.044],[-.333,0,0,.052,.048],[-.29,0,0,.045,.046],
      [-.16,-.012,0,.068,.062],[-.091,-.009,0,.07,.062],[-.015,0,0,.061,.059],[.039,0,0,.047,.046]]);
    loft(shin,ink,[[-.382,0,0,.05,.052],[-.337,0,0,.053,.053]]);
    loft(shoe,cream,[[-.093,.057,0,.132,.053],[-.084,.057,0,.143,.062],[-.055,.056,0,.146,.064],
      [-.048,.055,0,.14,.061]],'Finish',16,.72);
    loft(shoe,0xd37648,[[-.05,.054,0,.14,.062],[-.018,.039,0,.127,.058],
      [.012,.011,0,.088,.057],[.048,0,0,.062,.051]],'Fabric',16,.74);
    line(shoe,cream,[[-.045,-.027,s*.057],[.04,-.037,s*.062],[.09,-.018,s*.058]],.009);
    for(let i=0;i<4;i++) line(shoe,cream,[[.048+i*.021,.027-i*.009,-.036],[.055+i*.021,.04-i*.011,0],
      [.048+i*.021,.027-i*.009,.036]],.004,'Fabric',4,4);
  }
  build();
  const animations=[clip('Idle',3,0),clip('Walk',1,1.32),clip('Run',.64,4.4)];
  const mixer=new T.AnimationMixer(root);
  mixer.clipAction(animations[0]).play();
  mixer.update(0);
  return {root,animations};

  function clip(name,duration,speed) {
    const run=name==='Run', idle=!speed, frames=100;
    const times=[], channels=new Map();
    function key(part,prop='quaternion') {
      const path=part.name+'.'+prop;
      if (!channels.has(path)) channels.set(path,[]);
      channels.get(path).push(...part[prop].toArray());
    }
    for(let i=0;i<=frames;i++) {
      const u=i/frames, a=tau*u;
      times.push(duration*u);
      pelvis.position.y=idle?.916+.004*Math.cos(a):run?.81-.023*Math.cos(2*a):.88-.032*Math.cos(2*a);
      chest.rotation.set(.025*Math.sin(a),.096*Math.sin(a),idle?-.016+.012*Math.cos(a):run?-.26:-.067);
      head.rotation.set(0,idle?.23*Math.sin(a):-.06*Math.sin(a),-chest.rotation.z*.8);
      key(pelvis,'position'); key(chest); key(head);
      for (const {thigh,shin,shoe,s} of legs) {
        // During stance the ankle moves backwards at exactly the travel speed.
        // Solve both links, then counter-rotate the shoe to keep the sole flat.
        const phase=(u+(s>0?.5:0))%1, contact=run?.28:.52;
        const swing=Math.max(0,(phase-contact)/(1-contact));
        const stride=speed*duration*contact, lift=idle?0:Math.sin(Math.PI*swing);
        const x=idle?.068*s:swing ? stride*(swing-.5)-(speed*duration/tau)*Math.sin(swing*tau)
          : stride*(.5-phase/contact);
        const y=pelvis.position.y-.093-(run?.34:.107)*lift*lift;
        const bend=Math.acos(T.MathUtils.clamp((x*x+y*y-.427**2-.415**2)/(2*.427*.415),-1,1));
        thigh.rotation.z=Math.atan2(x,y)+Math.atan2(.415*Math.sin(bend),.427+.415*Math.cos(bend));
        shin.rotation.z=-bend;
        shoe.rotation.z=bend-thigh.rotation.z-(run?.74:.24)*lift*lift;
        key(thigh);key(shin);key(shoe);
      }
      for(const {upper,lower,s} of arms) {
        upper.rotation.z=idle?-.1+s*.05*Math.sin(a):s*(run?.88:.41)*Math.cos(a)-(run?.51:.17);
        lower.rotation.z=idle?.19:run?1.35:.32+.12*s*Math.cos(a);
        key(upper);key(lower);
      }
    }
    const tracks=Array.from(channels,([path,data])=>path.endsWith('position')?
      new T.VectorKeyframeTrack(path,times,data):new T.QuaternionKeyframeTrack(path,times,data));
    return new T.AnimationClip(name,duration,tracks);
  }
}
