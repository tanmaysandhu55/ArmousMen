import * as T from 'three';

// Layers are contiguous, so adjusting quality changes only the draw count.
export function createVentSteam(ctx, anchors) {
  const vents = anchors.slice(-28);
  if (!vents.length) return;
  const geometry = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  const sources = new T.InstancedBufferAttribute(new Float32Array(vents.length * 3 * 4), 4);
  const offsets = new T.InstancedBufferAttribute(new Float32Array(vents.length * 3), 1);
  for (let i = 0; i < sources.count; i++) {
    const index = i % vents.length;
    const { x, y, z, scale } = vents[index];
    sources.setXYZW(i, x, y, z, scale);
    offsets.setX(i, index * 0.37 + [0, 0.5, 0.75][Math.floor(i / vents.length)]);
  }
  geometry.setAttribute('steamSource', sources);
  geometry.setAttribute('offset', offsets);
  const material = new T.ShaderMaterial({
    uniforms: { elapsed: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    vertexShader: `
      uniform float elapsed;
      attribute vec4 steamSource;
      attribute float offset;
      varying vec2 coord;
      varying vec2 cloud;
      void main(){
        float t=fract(elapsed*.34+offset);
        float phase=elapsed+offset*6.28;
        vec3 drift=vec3(1.6+.51*sin(phase),5.8,.45*cos(phase*.83));
        vec4 p=modelViewMatrix*vec4(steamSource.xyz+t*drift,1.);
        float fade=smoothstep(0.,.18,t)*(1.-smoothstep(.45,1.,t));
        fade*=smoothstep(1.,5.,-p.z)*(1.-smoothstep(110.,240.,-p.z));
        coord=uv*2.-1.;
        p.xy+=coord*vec2(1.,.84)*steamSource.w*(.55+2.3*t);
        cloud=vec2(fade,phase);
        gl_Position=fade>0.?projectionMatrix*p:vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec2 cloud;
      void main(){
        float rolls=sin(7.*coord.x+cloud.y+sin(5.*coord.y))*cos(6.*coord.y-cloud.y);
        float density=1.-smoothstep(.02,.95,length(coord)+.095*rolls);
        gl_FragColor=vec4(.78,.69,.85,.21*cloud.x*density);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Vent steam';
  mesh.frustumCulled = false;
  mesh.userData.dynamic = true;
  ctx.scene.add(mesh);
  const update = (elapsed) => {
    const level = ctx.quality?.key;
    geometry.instanceCount = vents.length * (level === 'low' ? 1 : level === 'medium' ? 2 : 3);
    material.uniforms.elapsed.value = elapsed;
  };
  update(0);
  ctx.tick(update);
  return mesh;
}
