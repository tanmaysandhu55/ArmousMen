// Both projectile passes use the same linear HDR profile. q runs tail to tip.
// Preserve a round cap even when the incoming shot is viewed end-on.
export const boltShader = `
vec3 boltLight(vec2 q, float aspect, vec3 tint, float phase){
  float x=q.x*.5+.5;
  float head=(1.-x)*(aspect+2.)-1.;
  float cap=max(0.,abs(q.x)*(1.+.5*aspect)-.5*aspect);
  float ripple=sin(21.*x-phase)*sin(8.*x+phase*.57);
  float y=q.y+.055*ripple*(1.-x);
  float width=.24+.76*smoothstep(0.,.83,x);
  float d=length(vec2(cap,y/width));
  float bead=exp(-3.8*(head*head+y*y));
  float wake=smoothstep(.0,.58,x)*(1.-smoothstep(.72,1.,d));
  float core=exp(-36.*d*d)*wake;
  float glow=exp(-4.6*d*d)*wake*(1.25+.16*ripple);
  return tint*(glow+1.45*bead)+vec3(1.65,1.8,2.)*(core+.85*bead);
}`;
