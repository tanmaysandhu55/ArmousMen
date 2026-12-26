import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createCityQuality, QUALITY_PRESETS } from './src/game/qualitySettings.js';
import { createSuitMaterials } from './src/game/suitModel.js';
import { VFXManager } from './src/game/vfx.js';

test('graphics presets change shadow filtering even when starting on Low', () => {
  for (const preset of Object.values(QUALITY_PRESETS)) {
    const quality = createCityQuality(preset);
    assert.equal(quality.level, preset.swingverseLevel);
    for (const key of ['high', 'medium', 'low', 'high']) {
      const next = QUALITY_PRESETS[key];
      quality.setLevel(next.swingverseLevel);
      assert.equal(quality.level, next.swingverseLevel);
      assert.equal(quality.softShadows, key === 'high');
      assert.equal(quality.samples, next.msaaSamples);
    }
  }
});

test('recycled smoke and sparks restore the right blending and brightness', () => {
  const vfx = new VFXManager(new T.Scene());
  const pos = new T.Vector3();
  vfx.spawnMissileSmoke(pos);
  const sphere = vfx.particles[0].mesh;
  vfx.clear();
  vfx.spawnSpark(pos, '#ff0000', 1);
  assert.equal(vfx.particles[0].mesh, sphere);
  assert.equal(sphere.material.blendDst, T.OneFactor);
  vfx.clear();
  vfx.spawnMissileSmoke(pos);
  assert.equal(vfx.particles[0].mesh, sphere);
  assert.equal(sphere.material.blendDst, T.OneMinusSrcAlphaFactor);
  assert.equal(sphere.material.color.getHex(), 0xcbd5e1);
  vfx.clear();
});

test('hot sources have HDR headroom and metal plates retain their selected colors', () => {
  const colors = { primary: '#a51f38', secondary: '#dd982e', accent: '#444455', glow: '#58e1ff' };
  const materials = createSuitMaterials(colors);
  for (const key of ['primary', 'secondary', 'accent']) {
    const plate = materials[key];
    assert.ok(plate.isMeshStandardMaterial && plate.metalness > 0.5);
    assert.equal('#' + plate.color.getHexString(), colors[key]);
  }
  assert.ok(materials.flameCore.color.r > 1);
  const vfx = new VFXManager(new T.Scene());
  const pos = new T.Vector3();
  vfx.spawnBeam(pos, new T.Vector3(20, 0, 0));
  assert.ok(vfx.beams[0].coreMat.color.r > 1);
  vfx.spawnExplosion(pos);
  assert.ok(vfx.particles.some((p) => p.mesh.material.color.r > 1));
  vfx.clear();
  for (const mat of Object.values(materials)) mat.dispose();
});
