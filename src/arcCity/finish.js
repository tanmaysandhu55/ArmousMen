import * as T from 'three';

// Extend Three's physical lighting so the city and moving actors share the
// same shadow maps, local lights, environment, fog and linear HDR pipeline.
export function cityMaterial(stage, options) {
  const {name, map, uniforms = {}} = options;
  const facade = !!uniforms.windowEmission;
  const walls = facade || name === 'ArcCityStructure' || name === 'ArcCityFittings';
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
    Object.assign(shader.uniforms, uniforms, {clock:stage.u.time, night:stage.u.night, weather:stage.u.weather});
    const vary = 'varying vec3 finishData, cityPoint; varying vec2 card;\n';
    shader.vertexShader = vary + 'attribute vec3 surface; uniform float clock; uniform vec4 weather;\n' + shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        finishData=surface;
        card=uv;
        #ifdef USE_INSTANCING
          cityPoint=(instanceMatrix*vec4(position,1.)).xyz;
        #else
          cityPoint=position;
        #endif
        ${name === 'ArcCityTrees' ? `
          float sway=sin(dot(position.xz,vec2(.29,.17))+clock*1.65);
          transformed.xz+=vec2(.16,.07)*sway*card.y*(1.+weather.y*1.8);` : ''}`);
    shader.fragmentShader = vary + `
      uniform float clock, night; uniform vec4 weather;
      ${facade ? 'uniform sampler2D windowEmission, facadeRoughness;' : ''}
      ${lamps ? 'uniform sampler2D lampEmission;' : ''}
      ${detail ? 'uniform highp sampler2DArray citySurfaces; uniform float detailRange;' : ''}
    ` + shader.fragmentShader
      .replace('#include <map_fragment>',options.signEmission ? `
        // A travelling wipe changes one rooftop ad at a time. Street signs stay fixed.
        float cycle=clock*.125+floor(cityPoint.z*.025+.17);
        float shift=mod(floor(cycle),4.);
        float wipe=smoothstep(.01,.12,fract(cycle)-fract(card.x*4.)*.18);
        vec2 oldUV=vec2(fract(card.x+shift*.25),card.y);
        vec2 newUV=vec2(fract(oldUV.x+.25),card.y);
        vec4 ad=mix(texture2D(map,oldUV),texture2D(map,newUV),wipe);
        diffuseColor*=cityPoint.y>19. && abs(finishData.y-1.32)<.01 ? ad : texture2D(map,card);
      ` : '#include <map_fragment>')
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        diffuseColor.rgb*=finishData.z;
        float grit=finishData.x;
        float finishRough=grit==3.? .39 : grit==2.? .19 : roughness;
        float finishMetal=grit==3.? .74 : .02;
        vec2 bumps=vec2(0.);
        ${facade ? `
          finishRough=texture2D(facadeRoughness,fract(card*2.)).r;
          // The upper and lower atlas rows share columns. Use the authored
          // wall type so obsidian glass doesn't inherit the brick normal map.
          grit=finishRough<.32 ? 2. : finishRough<.47 ? 3. : (finishData.x==1. ? 1. : 0.);
          finishMetal=grit==3. ? .54 : .02;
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
        ${facade ? 'finishMetal=mix(finishMetal,.38,1.-smoothstep(.2,.29,finishRough));' : ''}
        ${roads ? 'float wet=weather.y*(1.-step(.1,cityPoint.y)); finishRough=mix(mix(.26,.49,finishRough),.115,wet); diffuseColor.rgb*=.84-.39*wet; finishMetal+=wet*.22;' : ''}
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(finishRough,.12,1.);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=finishMetal;')
      .replace('#include <normal_fragment_maps>',`
        normal=normalize(normal+vec3(bumps,0.));
      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        ${walls ? `
          // Preserve the sky's cool fill on shaded walls. Three already
          // includes the sun angle and the local shadow map in directDiffuse.
          float daylight=1.-smoothstep(.2,.85,night);
          reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.84,.92,1.09),daylight);
          reflectedLight.directDiffuse*=mix(vec3(1.),vec3(1.09,1.025,.96),daylight);
        ` : ''}`)
      .replace('#include <emissivemap_fragment>',`
        float power=max(finishData.y,0.);
        ${facade ? 'power=texture2D(windowEmission,card).r*(.86+2.4*night);' : ''}
        ${lamps ? 'if(finishData.y<0.) power=-finishData.y*(.55+texture2D(lampEmission,card).r);' : ''}
        ${options.signEmission ? 'power=max(power,1.35)*(.95+.05*sin(clock*3.+floor(card.x*4.)*8.));' : ''}
        ${roads ? `
          if(wet>.01){
            // Broken amber and teal reflections down the traffic lanes.
            vec2 road=cityPoint.xz;
            float ripple=.022*sin(road.x*6.7+road.y*7.8+clock*3.)+
              .033*sin(road.y*2.6+sin(road.x*8.+clock)+clock*1.2);
            vec2 lane=abs(fract((road+vec2(3.,1.))/vec2(7.4,9.)+ripple)-.5);
            vec3 ray=normalize(cameraPosition-cityPoint);
            float stripe=mix(exp(-lane.y*13.),exp(-lane.x*13.),abs(ray.z));
            float light=.55+.45*sin(dot(road,vec2(.22,.24)));
            totalEmissiveRadiance+=wet*pow(1.-abs(ray.y),2.)*(.09+stripe*.38)*
              mix(vec3(.16,.53,.9),vec3(1.,.45,.12),light)*(.27+night*.6);
          }` : ''}
        ${facade ? `
          float glazing=1.-smoothstep(.22,.34,finishRough);
          float pane=fract(sin(dot(floor(cityPoint/vec3(4.,3.35,4.)),vec3(13.,37.,9.)))*144.3);
          power*=mix(1.,smoothstep(.09,.54,pane)*1.6,night);
          totalEmissiveRadiance+=vec3(.85,.49,.23)*glazing*weather.x*
            smoothstep(12.,116.,cityPoint.y)*.16;` : ''}
        totalEmissiveRadiance+=diffuseColor.rgb*power;
      `);
  };
  return material;
}
