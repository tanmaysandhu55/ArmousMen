import * as T from 'three';

// Extend Three's physical lighting so the city and moving actors share the
// same shadow maps, local lights, environment, fog and linear HDR pipeline.
export function cityMaterial(stage, options) {
  const {name, map, uniforms = {}} = options;
  const facade = !!uniforms.windowEmission;
  const lamps = !!uniforms.lampEmission;
  const detail = !!uniforms.citySurfaces;
  const roads = name === 'ArcCityRoads';
  if (map) map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshStandardMaterial({
    name, side: T.DoubleSide, vertexColors:true, map:map ?? null,
    alphaTest:options.alphaTest ?? 0, roughness:roads ? .45 : .8,
  });
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, {clock:stage.u.time, night:stage.u.night});
    const vary = 'varying vec3 finishData, cityPoint; varying vec2 card;\n';
    shader.vertexShader = vary + 'attribute vec3 surface; uniform float clock;\n' + shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        finishData=surface;
        card=uv;
        cityPoint=position;
        ${name === 'ArcCityTrees' ? `
          float sway=sin(dot(position.xz,vec2(.29,.17))+clock*1.65);
          transformed.xz+=vec2(.16,.07)*sway*card.y;` : ''}`);
    shader.fragmentShader = vary + `
      uniform float clock, night;
      ${facade ? 'uniform sampler2D windowEmission, facadeRoughness;' : ''}
      ${lamps ? 'uniform sampler2D lampEmission;' : ''}
      ${detail ? 'uniform highp sampler2DArray citySurfaces; uniform float detailRange;' : ''}
    ` + shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        diffuseColor.rgb*=finishData.z;
        float grit=finishData.x;
        float finishRough=grit==3.? .39 : grit==2.? .19 : roughness;
        float finishMetal=grit==3.? .74 : .02;
        vec2 bumps=vec2(0.);
        ${facade ? `
          finishRough=texture2D(facadeRoughness,fract(card*2.)).r;
          float tile=floor(fract(card.x*2.)*4.);
          grit=finishRough<.38 ? 2. : (tile==1.||tile==3. ? 1. : 0.);
        ` : ''}
        ${detail ? `
          vec3 face=abs(normalize(cross(dFdx(cityPoint),dFdy(cityPoint))));
          vec2 tileUV=face.y>.6 ? cityPoint.xz : vec2(face.x>.6?cityPoint.z:cityPoint.x,cityPoint.y);
          tileUV*=grit==1. ? .37 : .21;
          vec2 dx=dFdx(tileUV),dy=dFdy(tileUV);
          float range=distance(cameraPosition,cityPoint);
          if(range<detailRange) {
            float amount=1.-smoothstep(detailRange*.56,detailRange,range);
            vec4 pigment=textureGrad(citySurfaces,vec3(tileUV,2.*grit),dx,dy);
            vec4 relief=textureGrad(citySurfaces,vec3(tileUV,2.*grit+1.),dx,dy);
            diffuseColor.rgb*=mix(vec3(1.),pigment.rgb*2.*relief.a,amount*.69);
            finishMetal=mix(finishMetal,pigment.a,amount);
            finishRough=mix(finishRough,relief.b,amount*.46);
            bumps=(relief.rg-.5)*amount*.33;
          }
        ` : ''}
        ${roads ? 'finishRough=mix(.26,.49,finishRough); diffuseColor.rgb*=.84;' : ''}
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(finishRough,.12,1.);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=finishMetal;')
      .replace('#include <normal_fragment_maps>',`
        normal=normalize(normal+vec3(bumps,0.));
      `)
      .replace('#include <emissivemap_fragment>',`
        float power=max(finishData.y,0.);
        ${facade ? 'power=texture2D(windowEmission,card).r*(.86+2.4*night);' : ''}
        ${lamps ? 'if(finishData.y<0.) power=-finishData.y*(.55+texture2D(lampEmission,card).r);' : ''}
        ${options.signEmission ? 'power=max(power,1.35)*(.95+.05*sin(clock*3.+floor(card.x*4.)*8.));' : ''}
        totalEmissiveRadiance+=diffuseColor.rgb*power;
      `);
  };
  return material;
}
