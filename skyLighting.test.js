import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { MULTIVERSE_THEMES } from './src/game/multiverse.js';
import { createSkyLighting } from './src/swingverse/render/skyLighting.js';

test('sky lighting leaves the painted fallback in place without float render targets', () => {
  const stage = { renderer: { extensions: { has: () => false } }, scene: new T.Scene() };
  assert.equal(createSkyLighting(stage, null, MULTIVERSE_THEMES), null);
  assert.equal(stage.scene.environment, null);
});

test('the city shares one filtered sky and only draws a blend when weights change', (t) => {
  const targets = [];
  const original = new T.WebGLRenderTarget();
  let target = original, draws = 0, released = 0, tick;
  const renderer = {
    extensions: { has: key => key === 'EXT_color_buffer_float' },
    compile() {},
    getRenderTarget: () => target,
    setRenderTarget(next) { target = next; },
    render() {
      target.addEventListener('dispose', () => released++);
      draws++;
    },
  };
  const weights = new T.Vector3(1, 0, 0);
  const stage = {
    renderer, scene: new T.Scene(), art: { east: new T.Texture() },
    u: { sun: { value: new T.Vector3(0, 1, 0) }, paint: { value: 1 }, themeWeights: { value: weights } },
    tick(fn) { tick = fn; },
    untick(fn) { assert.equal(fn, tick); tick = null; },
  };
  const sunset = new T.Texture();
  t.mock.method(T.PMREMGenerator.prototype, 'fromScene', (scene, sigma, near, far, options) => {
    const sky = scene.children[0].material.uniforms;
    const theme = MULTIVERSE_THEMES[targets.length];
    assert.equal(sky.dye.value, sunset);
    assert.equal(sky.leeward.value, stage.art.east);
    assert.equal(sky.night.value, theme.dusk);
    assert.ok(sky.themeWeights.value.equals(theme.weights));
    assert.ok(weights.equals(MULTIVERSE_THEMES[0].weights));
    assert.equal(options.size, 128);
    const map = new T.WebGLRenderTarget(384, 512, { type: T.HalfFloatType });
    map.addEventListener('dispose', () => released++);
    targets.push(map);
    return map;
  });
  const lighting = createSkyLighting(stage, sunset, MULTIVERSE_THEMES);
  const surface = new T.ShaderMaterial();
  lighting.bind(surface);
  const map = surface.uniforms.skyMap;
  assert.equal(targets.length, 3);
  assert.equal(map.value, targets[0].texture);
  tick();
  assert.equal(draws, 0);
  weights.set(.5, .5, 0);
  tick();
  assert.equal(target, original);
  assert.equal(map.value, stage.scene.environment);
  assert.equal(map.value.mapping, T.CubeUVReflectionMapping);
  assert.equal(map.value.type, T.HalfFloatType);
  tick();
  assert.equal(draws, 1);
  for (const i of [1, 2, 0]) {
    weights.copy(MULTIVERSE_THEMES[i].weights);
    tick();
    assert.equal(map.value, targets[i].texture);
    assert.equal(map.value, stage.scene.environment);
  }
  assert.equal(draws, 1);
  lighting.dispose();
  assert.equal(released, 4);
  assert.equal(tick, null);
  assert.equal(stage.scene.environment, null);
});
