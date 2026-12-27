uniform float time, wind, paint, night, coverage, cutoff;
uniform vec3 sun;
uniform vec4 tone, grade;
uniform sampler2D strokeSheet;
#ifdef CITY_SURFACES
uniform highp sampler2DArray citySurfaces;
uniform float detailRange;
// Even layers are linear tint + metalness. Odd layers are normal XY,
// roughness and cavity occlusion. Indices follow bake-city-materials.mjs.
const int materialLayer[16]=int[16](-1,2,0,-1,6,6,-1,-1,4,-1,-1,-1,8,-1,-1,-1);
#endif
#ifdef WINDOW_EMISSION
uniform sampler2D windowEmission;
#endif
#ifdef LAMP_EMISSION
uniform sampler2D lampEmission;
#endif
#ifdef FACADE_ROUGHNESS
uniform sampler2D facadeRoughness;
#endif
#ifdef MEMBRANE
uniform sampler2D feltWeather;
#endif
#ifdef CARD
uniform sampler2D card;
#endif
#ifdef SURFACES
uniform highp sampler2DArray weave;
#endif
uniform vec4 lantern[6], flare[6];
uniform int lightCount;
varying vec3 vPoint, vForm, vTint, vSurface, vBoard;
varying vec2 vCard;
/* aerial */
/* shadows */

const float tileSize[16]=float[16](2.,2.4,2.,1.6,1.5,1.5,1.5,2.,3.,.6,1.,1.,3.,2.,1.,1.);
const float finish[16]=float[16](.11,.04,.098,.24,.36,.65,.135,.16,.69,.055,.152,.069,.105,.048,.43,0.);

vec3 lamplight(vec3 p,vec3 n,vec3 eye,vec3 base,float rough){
  vec3 lit=vec3(0.);
  for (int i=0;i<6;i++){
    if(i>=lightCount)break;
    vec3 d=lantern[i].xyz-p;
    float rad2=dot(d,d);
    float fang=max(0.,1.-rad2*lantern[i].w);
    vec3 l=d*inversesqrt(.001+rad2);
    float hot=max(dot(n,normalize(eye+l)),0.);
    hot*=hot; hot*=hot; hot*=hot;
    vec3 pool=flare[i].rgb*fang*fang*flare[i].w;
    lit+=pool*((.18+.82*max(0.,dot(n,l)))*(.10+.67*base)+rough*hot*hot*.75);
  }
  return lit;
}

// A printer's screen fixed to the surface. The grid doubles its spacing
// each time the distance doubles, so a dot keeps its size in the picture
// and never slides across the wall. Every second dot and line thins out
// on the way to the next octave. Returns the distance to the nearest dot
// and line in units of their full size, and the width of one pixel.
// w is the change of q across one pixel.
vec3 halftone(vec2 q,vec2 w,float dist){
  float octave=log2(max(dist,1.5)*tone.z);
  float fine=floor(octave),between=octave-fine;
  float cell=exp2(fine),grow=exp2(between);
  vec2 g=mat2(.7071,.7071,-.7071,.7071)*q/cell;
  vec2 id=floor(g+.5);
  vec2 odd=step(.25,fract(id*.5));
  float spot=length(g-id)/(grow*(1.-between*max(odd.x,odd.y))+.0001);
  float line=abs(g.x-id.x)/(grow*(1.-between*odd.x)+.0001);
  return vec3(spot,line,.6*(w.x+w.y)/(cell*grow));
}
float gray(vec3 c){return dot(c,vec3(.265,.61,.125));}

void main(){
  vec3 p = vPoint;
  vec3 N = normalize(vForm);
  if(!gl_FrontFacing)N=-N;
  int k=clamp(int(vSurface.x+.5),0,15);
  vec3 base=vTint;
  float alpha=coverage;
#ifdef CARD
  vec4 mark=texture2D(card,vCard);
  if(mark.a<cutoff)discard;
#ifdef CARD_TRANSPARENT
  alpha*=mark.a;
#endif
  base*=mark.rgb;
#endif
  // Triplanar selection is based on the underlying surface. Vertically
  // brushed chalk on walls, long passes along the roof membrane on top.
  vec3 an=abs(N);
  vec2 page=(an.y>max(an.x,an.z))? vBoard.xz : (an.z>an.x?vBoard.xy:vBoard.zy);
  vec3 toCamera=cameraPosition-p;
  float dist=length(toCamera);
  vec3 eye=toCamera/max(.0001,dist);
  vec4 w=vec4(.5);
#ifdef SURFACES
  w=texture(weave,vec3(page/tileSize[k],float(k)));
#endif
  vec4 b=texture2D(strokeSheet,page*vec2(.203,.174));
  vec4 s=texture2D(strokeSheet,page*vec2(.051,.067)+.52);
  float wash = ((b.r-.49)*.39+(s.g-.49)*.35+(b.g-.49)*.135);
  float chisel=b.b-.5;
  vec3 dx=dFdx(p), dy=dFdy(p);
  float height=(w.b-.5)*.006+(b.g-.5)*.005;
  vec3 u1=cross(dy,N),u2=cross(N,dx);
  float det=dot(dx,u1);
  vec3 scratch=(dFdx(height)*u1+dFdy(height)*u2)*sign(det)/max(.000001,abs(det));
  float relief = (k==8||k==9||k==11)?.04:(k==5?.39:1.);
  vec3 n=normalize(N-scratch*relief*(1.-smoothstep(8.,36.,dist)));
  float grip=vSurface.z;
  float glow=vSurface.y;
  if(k==15&&glow==0.)glow=1.;
  if(glow<0.)glow=-glow*mix(.35,1.,night);
  #ifdef SIGN_EMISSION
    // The sign's opaque backing occupies the bottom of the alpha range.
    glow*=clamp((mark.a-128./255.)*(255./127.),0.,1.)*1.18;
  #endif
  #ifdef LAMP_EMISSION
    float lens=texture2D(lampEmission,vCard).r;
    if(vSurface.y<0.)glow=-vSurface.y*mix(.71,1.,night)*(.22+1.03*lens);
  #endif
  float spec=finish[k]*(w.a*1.58+.21);
  float glass=k==8?1.:0.;
  float shininess=mix(23.,90.,glass);
#ifdef ARC_CITY
  // The existing weave stores gloss in alpha. Convert it to roughness for
  // base shading on brick, stone, iron, zinc and glass.
  float grain=.5-w.a;
  float roughness=.5;
  #ifdef FACADE_ROUGHNESS
    roughness=texture2D(facadeRoughness,vCard*2.).r;
    roughness+=grain*.11+(s.g-.5)*.045;
  #else
    if(k==1||k==2)roughness=(k==1?.91:.83)+grain*.15;
    if(k==4||k==5)roughness=(k==4?.41:.32)+grain*.26;
    if(k==8)roughness=.15+grain*.12;
  #endif
  #ifdef CITY_SURFACES
    float metalness=0.,occlusion=1.,detail=0.;
    int layer=materialLayer[k];
    vec2 materialUV=page/tileSize[k];
    #ifdef FACADE_ROUGHNESS
      // The mask distinguishes panes and frames from the wall underneath.
      // Both brick layouts occupy odd columns of alternate atlas rows.
      vec2 tile=mod(floor(vCard*vec2(8.,4.)),2.);
      bool brickWall=tile.x>.5&&tile.y>.5;
      if(k==8){
        layer=roughness<.26?4:(roughness<.56?6:(brickWall?2:0));
      }
    #endif
    // Take gradients before branching so the mip choice stays stable at
    // material boundaries and along the edge of the detail radius.
    vec2 gradX=dFdx(materialUV),gradY=dFdy(materialUV);
    if(layer>=0&&dist<detailRange){
      detail=1.-smoothstep(.42*detailRange,detailRange,dist);
      #ifdef FACADE_ROUGHNESS
        // The material mask is filtered. Soften the transition across pane
        // edges rather than treating every mixed texel as a metal frame.
        if(layer==6)detail*=smoothstep(.26,.36,roughness)*(1.-smoothstep(.44,.56,roughness));
      #endif
      vec4 pigment=textureGrad(citySurfaces,vec3(materialUV,float(layer)),gradX,gradY);
      vec4 packedSurface=textureGrad(citySurfaces,vec3(materialUV,float(layer+1)),gradX,gradY);
      // Keep the palette and room colors. The tint is a linear multiplier
      // around neutral gray, converted to the painter's working space.
      base*=mix(vec3(1.),sqrt(2.*pigment.rgb),detail);
      metalness=pigment.a*detail;
      occlusion=mix(1.,packedSurface.a,detail);
      roughness=mix(roughness,packedSurface.b,detail*(k==8?.56:.78));
      // The tangent axes must match the world-space projection of page.
      vec2 slope=packedSurface.rg*2.-1.;
      vec3 offset=an.y>max(an.x,an.z)?vec3(slope.x,0.,slope.y):
                  (an.z>an.x?vec3(slope,0.):vec3(0.,slope.y,slope.x));
      offset-=N*dot(N,offset);
      float nz=sqrt(max(.001,1.-dot(slope,slope)));
      float normalWeight=layer==4?.22:(layer==6?.42:.72);
      n=normalize(mix(n,normalize(N*nz+offset),detail*normalWeight));
      if(k==12){
        spec=mix(spec,.025+.47*(1.-roughness),detail);
        shininess=mix(shininess,mix(65.,9.,roughness),detail);
      }
    }
  #endif
  if(k==1||k==2||k==4||k==5||k==8){
    roughness=clamp(roughness,.09,.98);
    float polish=1.-roughness;
    glass=1.-smoothstep(.21,.34,roughness);
    // Narrow highlights on polished glass, broader and weaker on masonry.
    shininess=6.+224.*polish*polish*polish;
    spec=(.018+.98*polish*polish)*(.86+.28*w.a);
  }
#endif
#ifdef CARD
#ifdef ARC_CITY
  #ifdef WINDOW_EMISSION
    // The mask follows lit glass across all facade variants, independent of paint.
    float roomLight=texture2D(windowEmission,vCard).r;
    glow=roomLight*(1.57+.84*night);
  #endif
#else
  if(k==8&&glow>.3&&tone.w>.001){
    // The same few rooms repeat along a block. Give each its own lamp:
    // most amber, some paper white, a television, a neon sign next door.
    float room=fract(dot(floor(vTint*255.+.5),vec3(.1031,.11369,.13787))+glow*7.31);
    float second=fract(room*17.37+.31);
    vec3 lamp=room<.6?mix(vec3(1.12,.74,.42),vec3(1.1,.9,.6),second):
      room<.73?vec3(.9,.97,1.1):room<.83?vec3(.5,.95,1.06):
      room<.91?vec3(1.14,.56,.84):room<.95?vec3(.78,1.06,.56):vec3(1.2,.52,.3);
    float watching=room>=.73&&room<.83?.78+.22*step(.42,fract(time*(.7+2.6*second)+room*9.)):1.;
    base=mix(base,gray(base)*lamp*1.18,tone.w*.66);
    glow*=mix(1.,(.52+.95*second)*watching,tone.w);
  }
#endif
#endif
  float strength=mix(1.,.45,glass);
  float silk= k==10 ? .52:0.;
  base*=1.+strength*((w.r-.5)*.88+wash*paint);
  base+=strength*(w.g-.5)*vec3(.135,.016,-.10)*(.38+.62*base);
  float subtle=1.-smoothstep(.35,1.,glow);
  float sunDot=dot(n,sun);
  float face=dot(N,sun);
  float openSky = clamp(n.y*.51+.49,0.,1.);
#ifdef ARC_CITY
  float above = smoothstep(0.,26.,p.y);
#else
  float above = smoothstep(-19.,7.,p.y);
#endif
  float pen = (b.a-.5)*.11*paint;
  float solid=smoothstep(-.03,.12,face+pen);
  float peak=max(0.,dot(eye,sun));
  float shadow=1.;
  if(subtle>.001&&night<.999)shadow=sunlit(p,N);
  float bright=(1.-night)*shadow;
  float edge=1.-clamp(dot(eye,n),0.,1.);
  float rim=edge*edge;
  float facing=max(0.,sunDot);
  float exposure=mix(facing,solid*(.42+.65*facing),paint);
  exposure+=silk*.78*smoothstep(.05,.5,-sunDot);
  float brightness=bright*exposure;
  // Blue skylight, red brick bounce, the reflected blue of the street.
#ifdef ARC_CITY
  vec3 irradiance=mix(vec3(.265,.235,.405),vec3(.51,.68,.99),openSky);
#else
  vec3 irradiance=mix(vec3(.478,.343,.452),vec3(.54,.713,.876),openSky);
#endif
  irradiance=mix(irradiance,vec3(.212,.246,.505)+vec3(.086,.106,.19)*openSky,night);
  irradiance*=mix(vec3(.768,.779,.897),vec3(1.),above);
  float bounced=clamp(-sunDot*.35+.38,0.,1.);
#ifdef ARC_CITY
  vec3 bounce=mix(vec3(.046,.019,.042),vec3(.013,.098,.158),smoothstep(13.,26.,p.y)*bounced);
#else
  vec3 bounce=mix(vec3(.046,.019,.042),vec3(.013,.098,.158),smoothstep(-6.,7.,p.y)*bounced);
#endif
  vec3 ambient=base*irradiance+bounce*(.48+base*.7);
  ambient+=vec3(.064,.009,.026)*max(0.,n.x)*(.52+.48*above)*(1.-night);
#ifdef ARC_CITY
  vec3 sunColor=mix(vec3(1.06,.69,.395),vec3(1.18,.65,.31),paint);
#else
  vec3 sunColor=mix(vec3(.902,.617,.39),vec3(.917,.52,.221),paint);
#endif
  vec3 direct=brightness*(base+.067)*sunColor;
  float geometric=max(0.,dot(N,normalize(eye+sun)));
  float radial=dot(n,normalize(eye+sun));
  float specular=pow(max(0.,radial),shininess);
  float ribbon=smoothstep(.14,.37,specular+chisel*.29+b.b*.04);
  float kiss=smoothstep(.935,.995,geometric+chisel*.035);
  float tap=spec*mix(specular,mix(ribbon*.72,specular,.52)+kiss*.18,paint);
  vec3 skyglaze=vec3(.163,.277,.431)*spec*(.125+openSky+.24*night)*(.38+rim);
  float rose=pow(peak,6.);
  vec3 solar=vec3(1.56,.767,.34)*bright*max(solid,silk*.82);
  vec3 glints=solar*(1.545*tap+rim*rim*(.062+spec*.45+rose*.29));
#if defined(CARD) && !defined(CARD_TRANSPARENT)
  if(k==8)glints*=smoothstep(.62,1.,mark.a);
#endif
  // Flint on the turned metal, the blue violet of the city in window panes.
  vec3 fresnel=skyglaze*(.64+paint*(b.r-.5)*.98);
#ifdef CITY_SURFACES
  ambient*=occlusion;
  if(metalness>.001){
    // Tinted metal returns more of the sky and less diffuse light.
    vec3 conductor=mix(base,vec3(1.),rim*rim);
    direct*=1.-.55*metalness;
    glints*=mix(vec3(1.),conductor*1.5,metalness);
    #ifdef ENVMAP_TYPE_CUBE_UV
      vec3 reflection=textureCubeUV(skyMap,reflect(-eye,n),roughness).rgb;
      fresnel=mix(fresnel,skyPaint(reflection)*conductor*occlusion,metalness*.62);
    #endif
  }
#endif
  vec3 lit=ambient+direct+glints+fresnel;
#ifdef MEMBRANE
  // Dark matte bitumen, repaired with a much glossier tar. The water
  // sheen follows the light vector, broken into brush-length reflections.
  vec2 roof=(p.xz+vec2(18.,31.))/60.;
  vec4 stain=texture2D(feltWeather,roof+vec2(b.g-.5,s.r-.5)*.003);
  vec4 dash=texture2D(strokeSheet,page*vec2(.193,.973)+.147);
  float grit=(s.b-.5)*.31+(w.r-.5)*.48+(b.a-.5)*.42;
  float pool=stain.r+grit+(dash.a-.5)*.35;
  float wet=smoothstep(.24,.47,pool);
  float slick=smoothstep(.61,.69,pool);
  float repair=clamp(stain.g*1.17,0.,1.);
  vec2 boundary=p.x>18.?vec2(min(p.x-22.,40.-p.x),min(p.z+29.,25.-p.z)):
    vec2(16.-abs(p.x),p.z>0.?min(25.-p.z,p.z-2.):min(-9.-p.z,p.z+29.));
  float cove=smoothstep(.13,1.15,min(boundary.x,boundary.y)+.28*grit);
  vec3 felt=ambient*(.92-.16*repair)+direct*.48+fresnel*.49;
  float soft=specular*(.62+.52*grit+.48*chisel);
  float gleam=smoothstep(.855,.994,peak+.075*grit+.048*chisel);
  float metallic=pow(max(0.,dot(n,normalize(eye+sun))),8.);
  felt+=solar*(.065*soft+.062*gleam*(.38+rim)+.026*metallic+
    .06*repair*soft+.009+smoothstep(.72,.94,w.a)*.17);
  felt+=vec3(.12,.08,.101)*grit;
  felt*=.69+.31*cove;
  vec3 ray=reflect(-eye,vec3(0.,1.,0.));
  float halfSky=clamp(.28+rim*.77,0.,1.);
  float west=pow(max(0.,dot(ray,sun)),5.);
  vec3 cooled=vec3(.187,.265,.46)+vec3(.42,.163,.028)*west;
  cooled=mix(cooled,vec3(.089,.135,.308),night);
  vec3 reflection=cooled*(.25+halfSky)+solar*(.195*gleam+.22*soft+.06*metallic);
  reflection+=vec3(.2,.15,.068)*(dash.b-.5);
  felt=mix(felt,felt*.72+reflection*.16,wet);
  felt=mix(felt,felt*.43+reflection*.49,slick);
  felt+=solar*slick*step(.564,dash.a+grit)*pow(max(0.,dot(ray,sun)),215.)*.72;
  vec3 flakes=mix(vec3(.98,.365,.21),vec3(.29,.74,.73),step(.04,b.g-.5));
  lit=mix(felt,flakes*(.46+bright*.53),smoothstep(.32,.49,stain.b+grit*.35));
#endif
  float sunny=solid*bright;
  // Work out where the screens can print before paying for them: the
  // turn of a round form, a cast shadow and the rim of a lamp's pool.
  // Most of a picture is none of these.
  // Where no screen is printed at all (tone, the same for the whole picture)
  // none of it is worked out.
  vec3 mesh=vec3(1.,1.,.01);
  bool screens=tone.x+tone.y>0.;
  float printed=0.,graze=0.,hatching=0.;
  vec2 pageStep=vec2(0.);
  if(screens){
    printed=(tone.x+tone.y)*(1.-smoothstep(260.,520.,dist))*smoothstep(.07,.3,abs(dot(N,eye)));
    pageStep=fwidth(page);
    vec3 turnOfForm=fwidth(N);
    float curved=smoothstep(.0008,.006,turnOfForm.x+turnOfForm.y+turnOfForm.z);
    graze=curved*shadow*smoothstep(-.12,.02,sunDot)*(1.-smoothstep(.0,.6,sunDot));
    graze*=(1.-night)*(1.-.8*glass)*subtle;
    float fallen=solid*(1.-shadow)*(1.-night);
    hatching=fallen*subtle*(1.-.7*glass)*(1.-smoothstep(70.,190.,dist));
  }
  vec3 lampPool=vec3(0.);
  float poolRim=0.;
  if(lightCount>0 && dist<50.){
    lampPool=lamplight(p,n,eye,base,spec)*(.49+.69*night)*(1.-smoothstep(30.,50.,dist));
    if(screens){
      float pool=gray(lampPool);
      poolRim=smoothstep(.003,.02,pool)*(1.-smoothstep(.04,.26,pool));
    }
  }
  if(printed*(tone.x*(graze+poolRim)+tone.y*hatching)>.004)mesh=halftone(page,pageStep,dist);
  if(grade.x>.001){
    // Group the tones. Shade leans to one family of violet and blue
    // whatever the wall is made of, and sunlight to one of peach.
    float shade=(1.-clamp(brightness*1.7,0.,1.))*(1.-night)*grade.x*strength;
    vec3 cool=mix(vec3(.50,.30,.80),vec3(.34,.34,.88),openSky*openSky);
    cool=mix(cool,vec3(.72,.24,.62),.4*bounced*(1.-above));
    float body=gray(lit);
    // Shade is never grey or black: the darkest tones are lifted into
    // the same violet.
    lit=mix(lit,cool*body*2.05+lit*.22,.50*shade)+cool*.045*shade*(1.-.6*glass);
    // Down between towers the shade is high in key: the road is a pale
    // lavender under the open sky and the walls a lighter violet.
    float canyonShade=clamp((night-mist.y)*5.,0.,1.)*shade;
    lit+=mix(vec3(.05,.035,.09),vec3(.18,.15,.29),openSky*openSky)*canyonShade*(1.-.7*glass);
    vec3 peach=vec3(1.22,.80,.56)*gray(lit);
    lit=mix(lit,peach,.24*clamp(brightness,0.,1.)*grade.x*strength*(1.-.6*glass));
  }
  if(grade.y>.001){
    // The edge of a cast shadow burns red before it turns violet.
    float ember=sunny*4.*shadow*(1.-shadow)*smoothstep(.02,.2,face);
    #ifdef ARC_CITY
      // Keep the warm edge subtle and off the shadow range transition.
      vec3 fromFocus=p-solar_focus.xyz;
      ember*=.18*(1.-smoothstep(.25,.36,dot(fromFocus,fromFocus)/max(1.,solar_focus.w)));
    #endif
    lit+=grade.y*ember*(base*.55+.2)*vec3(1.35,.22,.06);
  }
  if(glass>.5&&grade.z>.001&&glow<.3){
    // Dark panes mirror the evening: a hot band toward the sun, blue
    // overhead and the stepped shadow of the block across the street.
    vec3 ray=reflect(-eye,N);
    ray.xy+=(w.rg-.5)*.07;
    vec2 az=ray.xz*inversesqrt(dot(ray.xz,ray.xz)+.0001);
    float west=dot(az,normalize(sun.xz))*.5+.5;
    west*=west;
    vec3 low=mix(mix(vec3(.46,.47,.90),vec3(1.42,.60,.34),west),vec3(.15,.19,.46)+vec3(.34,.10,.05)*west,night);
    vec3 high=mix(vec3(.20,.24,.58),vec3(.05,.07,.21),night);
    float steps=floor(atan(ray.x,ray.z)*7.+floor(p.y*.035)*1.7);
    float skyline=-.1+.2*fract(sin(steps*12.9898)*43758.5453);
    vec3 mirror=mix(low,high,smoothstep(.02,.62,ray.y));
    #ifdef ENVMAP_TYPE_CUBE_UV
      // Sample the PMREM at the pane's roughness. The clamped range
      // prevents an undersampled razor-sharp sun at grazing incidence.
      vec3 reflected=textureCubeUV(skyMap,ray,max(.115,roughness)).rgb;
      mirror=mix(mirror,skyPaint(reflected),.8);
    #endif
    float blocks=1.-smoothstep(skyline-.012,skyline+.012,ray.y);
    mirror=mix(mirror,mix(vec3(.14,.11,.34),vec3(.035,.045,.12),night)+.3*bounce,blocks*.8);
    // Two broad bars of shine cross the wall and slide as we pass.
    float bars=sin((page.x+.55*page.y)*.21+dot(eye.xz,vec2(N.z,-N.x))*5.+eye.y*3.);
    mirror+=(.5*low+.1)*(.22*smoothstep(.72,.8,bars)+.12*smoothstep(-.96,-.9,-bars)*step(bars,-.9));
    float glance=1.-clamp(dot(eye,N),0.,1.);
    float amount=grade.z*(.5+.4*glance*glance)*mix(1.,.55,smoothstep(160.,520.,dist));
#if defined(ARC_CITY) && defined(CARD)
    // Leave the mullions visible beneath the reflected sky.
    amount*=glass*mix(.72,.42,smoothstep(.11,.28,roughness));
#endif
    lit=mix(lit,mirror*(.74+.52*w.a),amount)+glints*.35*amount;
  }
  if(tone.x>.001&&mesh.z<.5){
    // Dots where the light is glancing, growing toward the shade.
    // A flat wall is one tone and stays clean. Dots belong to the
    // turn of a tank, a pipe or a dome, where the light falls away.
    float r=.5*sqrt(graze)*(1.-smoothstep(.22,.5,mesh.z));
    float ink=tone.x*printed*(1.-smoothstep(r-mesh.z,r+mesh.z,mesh.x))*smoothstep(.01,.08,graze);
    lit*=mix(vec3(1.),vec3(.66,.46,.62),.6*ink);
  }
  if(tone.y>.001&&mesh.z<.5){
    // Lines across a cast shadow.
    float weight=hatching;
    float r=(.04+.1*weight)*(1.-smoothstep(.2,.5,mesh.z));
    float ink=tone.y*printed*(1.-smoothstep(r-mesh.z,r+mesh.z,mesh.y))*smoothstep(.02,.2,weight);
    lit*=mix(vec3(1.),vec3(.56,.5,.84),.3*ink);
  }
  if(tone.x>.001&&mesh.z<.5&&poolRim>.01){
    // A pool of lamplight breaks into dots at its rim.
    float r=.52*sqrt(poolRim)*(1.-smoothstep(.22,.5,mesh.z));
    lampPool*=1.-.8*tone.x*printed*(1.-smoothstep(r-mesh.z,r+mesh.z,mesh.x));
  }
  lit+=lampPool;
  vec3 raw = base*(vec3(.52,.51,.53)*(.6+.64*openSky)+bright*facing*vec3(.85,.76,.65))+.012+glints*.57;
  lit=mix(raw,lit,paint);
  lit*=grip;
  lit=mix(lit,base*max(1.,glow),clamp(glow,0.,1.));
  /* finish */
  // A cool shadow on the masonry picks up the same copper as the
  // high windows on the opposite side of the avenue.
  vec3 rooftops=air(max(lit,vec3(.002)),p);
  float neighborhood=paint*smoothstep(112.,313.,cameraPosition.y)*smoothstep(286.,732.,dist);
  // Only from high up, and far off.
  vec3 result=rooftops;
  if(neighborhood>0.){
    float shadeLift=1.-smoothstep(86.,206.,p.y);
    float blueShift=neighborhood*shadeLift*(smoothstep(-292.,-138.,p.z));
    float warmth=smoothstep(.26,.79,.38+(vTint.r-vTint.b)*1.41+dot(n,sun)*.28);
    vec3 burnt=mix(vec3(.062,.039,.082),vec3(.321,.066,.024),warmth);
    vec3 tone=rooftops*mix(vec3(.82,.645,.71),vec3(.79,.574,.664),warmth);
    tone+=burnt*(1.-night)*(.06+.29*max(0.,n.y)+.27*warmth);
    result=mix(rooftops,tone,.15*blueShift*(1.-night));
    float story=smoothstep(54.,161.,p.y);
    float rake=smoothstep(.216,.927,dot(n,sun));
    result+=neighborhood*(1.-night)*rake*story*vec3(.125,.027,.014);
    result+=neighborhood*night*vec3(.003,.004,.014);
  }
#ifdef ARC_CITY
  result=linearPaint(result);
#endif
  gl_FragColor=vec4(result,alpha);
}
