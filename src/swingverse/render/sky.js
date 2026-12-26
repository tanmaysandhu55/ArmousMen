import * as T from 'three'

export function firmament(ctx,sky){
  const mat=new T.ShaderMaterial({
    name:'Hour of the swifts',
    defines:ctx.arcCity?{ARC_CITY:1}:{},
    uniforms:{...ctx.u,night:ctx.u.dusk,dye:{value:sky},leeward:{value:ctx.art.east??sky}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
        #ifdef USE_REVERSED_DEPTH_BUFFER
        gl_Position.z=0.;
        #endif
      }`,
    fragmentShader:`
      uniform float time,night,paint;
      uniform sampler2D dye,leeward;
      uniform vec3 sun,themeWeights;
      varying vec3 direction;
      float skySeed(vec3 p) {
        p=fract(p*vec3(.1142,.1031,.1227));
        p+=dot(p,p.yzx+29.17);
        return fract((p.x+p.y)*p.z);
      }
      vec3 twilight(vec3 d,float h) {
        if(h<.074)return vec3(0.);
        vec3 field=d*148.;
        vec3 cell=floor(field);
        float spark=skySeed(cell);
        vec3 b=fract(field)-.5;
        float pin=1.-smoothstep(.032,.122,length(b));
        float light=pin*smoothstep(.9,.996,spark)*smoothstep(.076,.345,h);
        vec3 lunar=normalize(vec3(.692,.246,.761));
        vec3 dl=d-lunar;
        float dist=length(dl);
        float glow=.165*exp(-dist*10.)+.29*exp(-dist*47.);
        vec3 sphere=dl/.0179;
        sphere-=lunar*sqrt(max(0.,1.-dot(sphere,sphere)));
        float lit=smoothstep(-.09,.12,dot(sphere,sun));
        float bands=sin(1620.*dl.x+3070.*dl.y)*.023+cos(892.*dl.z-1051.*dl.y)*.037;
        float face=(1.-smoothstep(.017,.0187,dist))*(.115+(.89+bands)*lit);
        return vec3(.449,.638,.96)*(glow+light*.72)+vec3(1.18,1.12,1.04)*face;
      }
      void main(){
        vec3 ray=normalize(direction);
        vec2 east=ray.xz/max(length(ray.xz),.001);
        float arc=atan(east.x,-east.y);
        float height=asin(clamp(ray.y,-1.,1.));
        float glowDir=dot(east,normalize(sun.xz));
        float west=smoothstep(-.29,.66,glowDir);
        #ifdef ARC_CITY
        float starward=dot(ray,sun);
        #else
        float starward=dot(ray,normalize(vec3(sun.x,.156,sun.z)));
        #endif
        float h=smoothstep(-.12,.94,height);
        // The two paintings meet along a soft crescent that follows the sun.
        // Let the highest cirrus slide just a little faster than the cloud bank.
        float u0=.414+arc*.229+.016*sin(.025*time)*(1.+h);
        float v0=.136+.90*(1.-exp(-3.76*max(-.08,height)))+.017*sin(4.*arc+.022*time);
        vec2 unroll=vec2(u0,clamp(v0,.015,.996));
        float skyway=atan(-east.x,east.y);
        vec2 u2=vec2(.445+.224*skyway+.027*sin(.018*time),clamp(.014+1.32*height,.015,.997));
        vec3 back=texture2D(leeward,u2).rgb;
        float cloud=dot(back,vec3(.31,.56,.13));
        vec3 direct=texture2D(dye,unroll).rgb;
        vec3 celadon=mix(vec3(.96,.674,.68),vec3(.239,.292,.585),smoothstep(-.02,.83,height));
        vec3 cool=mix(celadon,back*vec3(.92,.934,1.03)+vec3(.07,-.021,.028),.78);
        vec3 zenith=vec3(.117,.167,.406);
        direct=mix(direct,zenith,smoothstep(.382,.88,height));
        vec3 air=mix(cool,direct,west);
        air=mix(air,zenith,smoothstep(.817,1.445,height));
        float clouds=(mix(cloud,dot(direct,vec3(.31,.56,.13)),west)-.45)*(1.-smoothstep(.54,1.05,height));
        float nightPhase=max(0.,glowDir);
        vec3 evening=mix(vec3(.214,.314,.572)+vec3(.279,.103,.052)*pow(nightPhase,4.),vec3(.025,.071,.203),smoothstep(-.055,.413,height));
        evening+=vec3(.222,.166,.287)*clouds*(1.-.71*h);
        evening+=vec3(.116,.049,.101)*back.r*back.r*(1.-h)*(1.-west);
        evening+=vec3(.068,.005,.082)*smoothstep(-.8,.87,east.x)*(1.-h);
        evening-=vec3(.064,.043,0.)*smoothstep(.045,.23,height)*(1.-h);
        if(night>.001)evening+=twilight(ray,height);

        // A narrow peach wash still catches the underside of the cloud bank.
        float horizonLight=smoothstep(-.08,.038,height)*(1.-smoothstep(.066,.558,height));
        float key=smoothstep(.06,.24,height);
        float rose=(1.-.83*west)*horizonLight;
        float warmth=clamp(.51+2.1*(back.r-back.b),.0,1.);
        vec3 blush=(mix(vec3(.135,-.068,-.067),vec3(.183,-.115,-.126),warmth)*rose+
          (.35+.45*west)*vec3(.089,-.043,-.054)*horizonLight);
        air+=.83*blush*(.94-.34*key);
        air=mix(air,evening,night);
        float disc=1.-smoothstep(.000115,.000148,1.-starward);
        vec3 sunset=exp((starward-1.)*19.)*vec3(.223,.117,.068)
          +exp((starward-1.)*85.)*vec3(.406,.195,.055)
          +exp((starward-1.)*570.)*vec3(.531,.34,.116);
        air+=(sunset+disc*vec3(1.88,1.70,1.27))*(1.-night);
        vec3 real=mix(vec3(.982,.716,.572),vec3(.29,.47,.73),smoothstep(-.04,.65,height));
        real+=vec3(.9,.65,.37)*(pow(max(0.,starward),70.)+disc);
        air=mix(real*(1.-.66*night),air,paint);
        air=mix(air,vec3(.26,.227,.446)*(1.-.68*night),1.-smoothstep(-.16,.012,height));
        // Multiverse Theme Shift (x: Sunny Metropolis, y: Neon Cyber-City, z: Red-Rock Canyon)
        float cyberW=clamp(themeWeights.y,0.,1.);
        if(cyberW>.001){
          vec3 cyberZen=vec3(.045,.038,.175);
          vec3 cyberHor=mix(vec3(.14,.065,.32),vec3(.05,.46,.68),smoothstep(-.35,.55,glowDir));
          vec3 cyberSky=mix(cyberHor,cyberZen,smoothstep(-.02,.64,height));
          cyberSky+=vec3(.92,.14,.62)*(.24*exp(-abs(height-.08)*9.)+.35*pow(max(0.,starward),18.));
          cyberSky+=twilight(ray,max(.12,height))*(.85+.35*sin(time*2.2));
          float veil=.28+.07*sin(ray.x*9.+time*.55)+.05*sin(ray.z*12.-time*.3);
          cyberSky+=vec3(.01,.34,.5)*exp(-abs(height-veil)*17.)*(.65+.35*sin(ray.x*88.));
          air=mix(air,cyberSky,cyberW);
        }
        float canyonW=clamp(themeWeights.z,0.,1.);
        if(canyonW>.001){
          vec3 canZen=vec3(.34,.11,.08);
          vec3 canHor=mix(vec3(.96,.48,.19),vec3(.88,.26,.14),smoothstep(-.2,.55,glowDir));
          vec3 canSky=mix(canHor,canZen,smoothstep(-.04,.72,height));
          canSky+=vec3(1.15,.66,.28)*(exp((starward-1.)*18.)*.55+disc*.95);
          canSky+=vec3(.35,.09,.03)*(1.-smoothstep(-.06,.22,height));
          float ridge=sin(ray.x*16.+ray.z*9.)+.48*sin(ray.z*35.-ray.x*14.);
          float mesa=.028+.09*smoothstep(-.5,.6,ridge)+.018*smoothstep(.6,.68,ridge);
          vec3 rock=vec3(.46,.145,.065)*(.89+.11*sin(height*315.+ridge));
          canSky=mix(rock,canSky,smoothstep(mesa-.002,mesa+.002,height));
          air=mix(air,canSky,canyonW);
        }
        #ifdef ARC_CITY
          // The same warm light that rakes the city catches the underside of the clouds.
          float gold=themeWeights.x*(1.-night)*smoothstep(-.04,.085,height)
            *(1.-smoothstep(.15,.62,height))*(.23+.77*west);
          air=mix(air,air*vec3(1.04,.83,.77)+vec3(.18,.063,.015),gold);
          air+=vec3(.36,.14,.045)*gold*exp(6.*(starward-1.));
          air=mix(air,air*vec3(.66,.83,1.07),themeWeights.x*smoothstep(.29,1.16,height));
          // Retain the painted cloud relief behind the neon night sky.
          air+=vec3(.073,.105,.19)*clouds*cyberW;
          float haze=1.-smoothstep(-.06,.06,height);
          float westGlow=pow(clamp(.5+.5*dot(normalize(ray.xz+vec2(.0001)),normalize(sun.xz)),0.,1.),4.);
          vec3 distant=mix(vec3(.46,.49,.67),vec3(.99,.59,.37),westGlow);
          air=mix(air,mix(distant,vec3(.08,.07,.20),night),haze);
          air=sRGBTransferEOTF(vec4(clamp(air,0.,1.),1.)).rgb+max(air-1.,0.);
        #endif
        #ifdef SKY_CAPTURE
          // Extend the panorama below the horizon with dim reflected street
          // light. Restore the solar peak lost in the painted source images.
          vec3 ground=mix(vec3(.069,.059,.113),vec3(.021,.024,.086),cyberW);
          ground=mix(ground,vec3(.155,.052,.029),canyonW);
          float block=floor(arc*10.186);
          float roof=.014+.092*fract(sin(block*12.9898)*43758.5453);
          float walls=1.-smoothstep(roof-.011,roof+.011,height);
          float panes=smoothstep(-.18,.01,height)*smoothstep(.18,.29,fract(arc*10.186));
          vec3 bounce=mix(vec3(.35,.21,.13),vec3(.04,.36,.59),cyberW);
          ground+=panes*(.22+.85*step(.76,fract(height*31.)))*bounce;
          air=mix(air*1.5,ground,walls);
          air+=vec3(11.,7.2,3.8)*disc*(1.-cyberW);
        #endif
        gl_FragColor=vec4(air,1.);
      }`,
    side:T.BackSide,depthWrite:false
  })
  const shell=new T.Mesh(new T.SphereGeometry(10,40,22),mat)
  shell.name='Evening sky'
  shell.frustumCulled=false
  shell.renderOrder=1000
  mat.addEventListener('dispose',()=>ctx.skyLighting?.dispose())
  ctx.scene.add(shell)
  return shell
}
