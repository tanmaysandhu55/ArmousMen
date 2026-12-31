import * as T from 'three';

const vertexShader = `
  varying vec2 coord;
  void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }
`;

// Threshold only at the first reduction. Subsequent taps widen the same glow.
const downsample = `
  varying vec2 coord;
  uniform sampler2D source;
  uniform vec2 stepUV;
  uniform float cutoff;
  void main(){
    vec3 c=texture2D(source,coord).rgb*4.;
    c+=texture2D(source,coord+stepUV).rgb;
    c+=texture2D(source,coord-stepUV).rgb;
    c+=texture2D(source,coord+vec2(stepUV.x,-stepUV.y)).rgb;
    c+=texture2D(source,coord-vec2(stepUV.x,-stepUV.y)).rgb;
    c*=.125;
    float hot=max(c.r,max(c.g,c.b));
    if(cutoff>0.) c*=smoothstep(cutoff,cutoff*1.65,hot);
    gl_FragColor=vec4(min(c,vec3(6.)),1.);
  }
`;

const combine = `
  varying vec2 coord;
  uniform sampler2D source,b1,b2,b3,b4,b5;
  uniform float amount,clock,wind;
  uniform vec4 transition;
  void main(){
    vec2 p=coord-.5;
    vec3 c=texture2D(source,coord).rgb;
    vec3 glow=texture2D(b1,coord).rgb*.34+texture2D(b2,coord).rgb*.26+
      texture2D(b3,coord).rgb*.2+texture2D(b4,coord).rgb*.13+texture2D(b5,coord).rgb*.07;
    c+=glow*amount;
    if(wind>.005){
      float r=length(p);
      float slice=floor(atan(p.y,p.x)*72.);
      float seed=fract(sin(slice*17.3)*612.7);
      float stream=fract(r*2.3-clock*(1.3+seed)+seed*19.);
      float line=smoothstep(.78,1.,stream)*smoothstep(.28,.6,r)*step(.79,seed);
      c+=vec3(.35,.73,1.)*wind*line*.62;
    }
    if(transition.w>0.){
      vec2 q=coord-transition.xy;
      float d=length(q)-transition.z*1.55;
      vec2 cell=abs(fract(vec2(q.x+q.y,q.x-q.y)*18.)-.5);
      float edge=smoothstep(.435,.49,max(cell.x,cell.y));
      float flare=exp(-abs(d+.024*sin(q.y*57.+clock*29.))*27.);
      c+=vec3(.14,1.15,2.)*transition.w*(flare*2.+edge*exp(-abs(d)*6.));
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function screenPipeline(renderer,hdr,u) {
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const source = new T.WebGLRenderTarget(1,1,{type});
  const camera = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const screen = new T.Scene();
  const final = new T.ShaderMaterial({
    vertexShader,fragmentShader:combine,depthTest:false,depthWrite:false,
    uniforms:{source:{value:source.texture},amount:{value:0},clock:u.time,wind:u.wind,transition:u.curtainFx},
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2,2),final);
  quad.frustumCulled=false;
  screen.add(quad);
  const levels=[];
  const black = new T.DataTexture(new Uint8Array(4),1,1);
  black.needsUpdate=true;
  function tune(preset) {
    while(levels.length>preset.bloomLevels){
      const pass=levels.pop();
      pass.target.dispose();
      pass.material.dispose();
    }
    while(levels.length<preset.bloomLevels){
      const input = levels.at(-1)?.target ?? source;
      const material=new T.ShaderMaterial({
        vertexShader,fragmentShader:downsample,depthTest:false,depthWrite:false,toneMapped:false,
        uniforms:{source:{value:input.texture},stepUV:{value:new T.Vector2()},
          cutoff:{value:levels.length ? 0 : hdr ? 1.32 : .81}},
      });
      levels.push({target:new T.WebGLRenderTarget(1,1,{type,depthBuffer:false}),material});
    }
    for(let i=0;i<5;i++) final.uniforms['b'+(i+1)]={value:levels[i]?.target.texture ?? black};
    final.uniforms.amount.value={high:.27,medium:.2,low:.11}[preset.key];
    resize(source.width,source.height);
  }
  function resize(w,h){
    source.setSize(w,h);
    for(const pass of levels){
      pass.material.uniforms.stepUV.value.set(.83/w,.83/h);
      w=Math.max(1,w>>1); h=Math.max(1,h>>1);
      pass.target.setSize(w,h);
    }
  }
  function render(scene,eye,hold){
    if(!hold){
      renderer.setRenderTarget(source);
      renderer.render(scene,eye);
      for(const pass of levels){
        renderer.setRenderTarget(pass.target);
        quad.material=pass.material;
        renderer.render(screen,camera);
      }
    }
    renderer.setRenderTarget(null);
    quad.material=final;
    renderer.render(screen,camera);
  }
  function dispose(){
    for(const pass of levels){pass.target.dispose();pass.material.dispose();}
    source.dispose();black.dispose();quad.geometry.dispose();final.dispose();
  }
  return {tune,resize,render,dispose};
}
