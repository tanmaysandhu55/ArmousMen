// Original, deterministic travel-poster skyline. Draw once per viewport size.
export function skyprint(canvas, {width: w = canvas.clientWidth, height: h = canvas.clientHeight, dpr = devicePixelRatio} = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = Math.min(dpr, 2, 2880/w);
  canvas.width = w*scale;
  canvas.height = h*scale;
  ctx.scale(scale,scale);
  let seed = 541;
  const random = () => (seed = (seed*16807)%2147483647)/2147483647;
  const rect = (x,y,a,b,c) => { ctx.fillStyle=c; ctx.fillRect(x,y,a,b); };
  const gradient = ctx.createLinearGradient(0,0,0,h);
  for(const [f,c] of [[0,'#081b39'],[.26,'#565482'],[.48,'#e37468'],[.66,'#ffbf72'],[1,'#122e4b']]) gradient.addColorStop(f,c);
  rect(0,0,w,h,gradient);
  const mobile=w<740, horizon=h*(mobile ? .49 : .77);
  const size=Math.min(w*0.25,h*.38), cx=w*(mobile ? .69 : .749), cy=horizon-size*.86;
  for(let i=0;i<165;i++) rect(random()*w,random()*h*.35,1.35,1.35,'#ffe8c681');
  const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,size*1.7);
  glow.addColorStop(0,'#ffcb73');glow.addColorStop(.42,'#ff946047');glow.addColorStop(1,'#fa6b4500');
  rect(0,0,w,h,glow);
  ctx.fillStyle='#ffe1a3';ctx.beginPath();ctx.arc(cx,cy,size*.56,0,Math.PI*2);ctx.fill();
  for(let i=0;i<72;i++){
    const y=cy+(random()-.5)*size*1.16;
    rect(random()*w,y,size*random()*.8,random()*4,'#ff926933');
  }
  const tower=(x,width,top,tone,lit)=>{
    rect(x,top,width,horizon-top,tone);
    rect(x,top,width,1.6,'#ffc892b0');
    rect(x+(x>cx?0:width*.78),top,width*.22,horizon-top,'#ffad7324');
    const d=Math.max(3.6,size*.016);
    for(let u=x+3;u<x+width-3;u+=d)for(let v=top+5;v<horizon;v+=d*1.45){
      if(random()<lit)rect(u,v,d*.48,d*.75,random()<.72?'#ffbb7dae':'#a4edff94');
    }
  };
  const row=(color,max,lit)=>{
    for(let x=0;x<w;){
      const width=(.047+random()*.134)*size,top=horizon-size*(.07+random()*max);
      if(random()>.55)rect(x+width*.44,top-width*.5,1.5,width,color);
      tower(x,width,top,color,lit); x+=width*.96;
    }
  };
  row('#895672',.61,.08);row('#3e4267',.5,.23);
  const axis=cx+size*.12;
  for(let i=0;i<5;i++){
    const width=size*(.28-.048*i),top=horizon-size*(.56+i*.178);
    tower(axis-width/2,width,top,'#122840',.32);
    for (const side of [-1,1]) rect(axis+side*width*.44,top,2,size*.23,'#ffcf85');
  }
  rect(axis-1,horizon-size*1.52,2,size*.33,'#122840');
  rect(axis-2,horizon-size*1.52,4,4,'#fff2c9');
  for(const [dx,dy] of [[-.54,.69],[-.31,.49],[.48,.56],[.72,.94]]){
    tower(cx+dx*size,.132*size,horizon-dy*size,'#1b304b',.41);
  }
  row('#0d2036',.29,.36);
  const water=ctx.createLinearGradient(0,horizon,0,h);
  water.addColorStop(0,'#515273');water.addColorStop(1,'#071525');
  rect(0,horizon,w,h,water);
  for(let i=0;i<1400;i++){
    const x=random()*w,y=random()*(h-horizon);
    rect(x,horizon+y,random()*size*.12,random()*2,Math.abs(x-cx)<size*random()*.57?'#ffa16f88':'#93a9dc45');
  }
}
