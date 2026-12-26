import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { firmament } from './sky.js';

const FACE_SIZE = 128;

// The visible sky and the probe share both paintings, projection and sun.
// Freeze cloud motion for the bake, without changing live stage uniforms.
function bakeSkies(stage, painting, themes) {
  const scene = new T.Scene();
  const u = {
    sun: stage.u.sun, paint: stage.u.paint, time: { value: 0 },
    dusk: { value: 0 }, themeWeights: { value: new T.Vector3() },
  };
  const sky = firmament({ scene, u, art: stage.art, arcCity: true }, painting);
  sky.material.defines.SKY_CAPTURE = 1;
  sky.material.depthTest = false;
  const pmrem = new T.PMREMGenerator(stage.renderer);
  const targets = [];
  try {
    for (const theme of themes) {
      u.themeWeights.value.copy(theme.weights);
      u.dusk.value = theme.dusk;
      const target = pmrem.fromScene(scene, 0, 0.1, 100, { size: FACE_SIZE });
      target.texture.name = 'Sky / ' + theme.key;
      targets.push(target);
    }
    return targets;
  } catch (error) {
    for (const target of targets) target.dispose();
    throw error;
  } finally {
    sky.geometry.dispose();
    sky.material.dispose();
    pmrem.dispose();
  }
}

// Filter once per world. Blend the small, linear CubeUV atlases only while
// a curtain is moving, so every surface has just one environment sampler.
export function createSkyLighting(stage, painting, themes) {
  const { renderer, scene, u } = stage;
  if (!renderer.extensions.has('EXT_color_buffer_float') &&
      !renderer.extensions.has('EXT_color_buffer_half_float')) return null;

  const maps = bakeSkies(stage, painting, themes);
  const { width, height } = maps[0];
  const blend = new T.WebGLRenderTarget(width, height, {
    type: T.HalfFloatType, depthBuffer: false, mapping: T.CubeUVReflectionMapping,
  });
  blend.texture.name = 'Sky / transition';
  const material = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      sunny: { value: maps[0].texture }, cyber: { value: maps[1].texture },
      canyon: { value: maps[2].texture }, weights: u.themeWeights,
    },
    vertexShader: `
      varying vec2 point;
      void main(){point=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      varying vec2 point;
      uniform vec3 weights;
      uniform sampler2D sunny,cyber,canyon;
      void main(){
        vec3 sky=texture2D(sunny,point).rgb*weights.x
                +texture2D(cyber,point).rgb*weights.y
                +texture2D(canyon,point).rgb*weights.z;
        gl_FragColor=vec4(sky,1.);
      }`,
  });
  const quad = new FullScreenQuad(material);
  const last = new T.Vector3(-1, -1, -1);
  const skyMap = { value: null };
  function update() {
    const w = u.themeWeights.value;
    if (last.equals(w)) return;
    const settled = w.x >= .9999 ? maps[0] : w.y >= .9999 ? maps[1] : w.z >= .9999 ? maps[2] : null;
    if (!settled) {
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(blend);
        quad.render(renderer);
      } finally {
        renderer.setRenderTarget(previous);
      }
    }
    scene.environment = skyMap.value = (settled || blend).texture;
    last.copy(w);
  }
  update();
  stage.tick(update);
  return {
    bind(surface) {
      surface.uniforms.skyMap = skyMap;
      Object.assign(surface.defines, {
        ENVMAP_TYPE_CUBE_UV: 1,
        CUBEUV_MAX_MIP: Math.log2(FACE_SIZE).toFixed(1),
        CUBEUV_TEXEL_WIDTH: 1 / width,
        CUBEUV_TEXEL_HEIGHT: 1 / height,
      });
    },
    dispose() {
      if (!skyMap.value) return;
      stage.untick(update);
      if (scene.environment === skyMap.value) scene.environment = null;
      skyMap.value = null;
      for (const target of maps) target.dispose();
      blend.dispose();
      material.dispose();
      quad.dispose();
    },
  };
}
