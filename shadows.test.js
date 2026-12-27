import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { makeShadows } from './src/swingverse/render/shadows.js';
import { createCityQuality, QUALITY_PRESETS } from './src/game/qualitySettings.js';

function fixture(key = 'high') {
  const scene = new T.Scene();
  const draws = [];
  let target;
  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    getRenderTarget: () => target,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    setRenderTarget(t) { target = t; },
    clearDepth() {},
    render(pass) {
      draws.push([target.depthTexture.name, pass.children.length]);
    },
  };
  const u = { sun: { value: new T.Vector3(0.49, 0.31, -0.84).normalize() }, night: { value: 0.1 } };
  const quality = createCityQuality(QUALITY_PRESETS[key]);
  const ctx = {
    renderer, scene, u, quality, arcCity: true,
    shapes: [{ tag: 'building', x: 90, y: 40, z: 12, w: 18, h: 80, d: 20 }],
  };
  const block = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  block.castShadow = true;
  scene.add(block);
  const shadows = makeShadows(ctx);
  function preset(name) {
    quality.setLevel(QUALITY_PRESETS[name].swingverseLevel);
    u.solar_low.value = !quality.softShadows;
    ctx.shadowInterval = QUALITY_PRESETS[name].shadowInterval;
  }
  preset(key);
  shadows.bake();
  const parent = new T.Group(), root = new T.Group();
  parent.add(root);
  root.add(block.clone());
  scene.add(parent);
  const update = () => shadows.update({ root }, parent.position);
  return { parent, root, u, draws, preset, update, shadows };
}

test('Low skips baking and casting, and a live upgrade bakes only the original static geometry', () => {
  const { u, draws, preset, update, shadows } = fixture('low');
  update();
  assert.equal(u.solar_active.value, 0);
  assert.deepEqual(draws, []);
  preset('high');
  update();
  assert.deepEqual(draws, [['solar_core', 1], ['solar_roofs', 1], ['solar_actor', 1]]);
  assert.equal(u.solar_actor.value.image.width, 256);
  assert.equal(u.solar_focus.value.w, 96 ** 2);
  preset('low');
  update();
  assert.equal(u.solar_active.value, 0);
  assert.equal(draws.length, 3);
  preset('medium');
  update();
  update();
  assert.equal(draws.length, 4);
  assert.equal(u.solar_focus.value.w, 60 ** 2);
  assert.equal(u.solar_active.value, 2);
  update();
  assert.equal(draws.length, 5);
  shadows.dispose();
});

test('a nested suit casts on high roofs, skips empty air, then immediately resumes on landing', () => {
  const { u, draws, parent, root, update, shadows } = fixture('medium');
  parent.position.set(90, 81, 12);
  update();
  assert.equal(u.solar_active.value, 2);
  assert.deepEqual(u.solar_focus.value.toArray(), [90, 81, 12, 3600]);
  const firstEye = u.solar_actorEye.value.clone();
  parent.position.set(0, 81, 0);
  update();
  assert.equal(u.solar_active.value, 1);
  parent.position.y = 0;
  update();
  assert.equal(u.solar_active.value, 2);
  assert.ok(!firstEye.equals(u.solar_actorEye.value));
  assert.equal(draws.length, 4);
  root.visible = false;
  update();
  assert.equal(u.solar_active.value, 1);
  root.visible = true;
  u.night.value = 1;
  update();
  assert.equal(u.solar_active.value, 1);
  assert.equal(draws.length, 4);
  shadows.dispose();
});
