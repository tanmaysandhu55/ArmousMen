import { BOLT, FIRE, SMOKE, STREAK } from './src/game/combatBatch.js';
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
  const slot = vfx.effects.slots[0];
  const material = vfx.effects.batch.mesh.material;
  assert.equal(slot.kind, SMOKE);
  assert.equal(material.blendSrc, T.OneFactor);
  assert.equal(material.blendDst, T.OneMinusSrcAlphaFactor);
  assert.equal(material.blendSrcAlpha, T.ZeroFactor);
  assert.equal(material.blendDstAlpha, T.OneFactor);
  vfx.clear();
  vfx.spawnSpark(pos, '#ff0000', 1);
  assert.equal(vfx.effects.slots[0], slot);
  assert.equal(slot.kind, STREAK);
  assert.equal(slot.color.getHex(), 0xff0000);
  vfx.clear();
  vfx.spawnMissileSmoke(pos);
  assert.equal(vfx.effects.slots[0], slot);
  assert.equal(slot.kind, SMOKE);
  assert.equal(slot.color.getHex(), 0xcbd5e1);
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
  assert.ok(vfx.effects.slots.some((s) => s.kind === BOLT && s.color.b > 1));
  vfx.spawnExplosion(pos);
  assert.ok(vfx.effects.slots.some((s) => s.kind === FIRE && s.color.r > 1));
  vfx.clear();
  for (const mat of Object.values(materials)) mat.dispose();
});

test('armor finishes share a linear, mipmapped green channel across suit changes', () => {
  const colors = { primary: '#a51f38', secondary: '#dd982e', accent: '#444455', glow: '#58e1ff' };
  const a = createSuitMaterials(colors);
  const b = createSuitMaterials({ ...colors, primary: '#414253' });
  const map = a.primary.roughnessMap;
  assert.equal(map, b.primary.roughnessMap);
  assert.equal(map, a.secondary.roughnessMap);
  assert.equal(map, a.accent.roughnessMap);
  assert.equal(map.format, T.RGFormat);
  assert.equal(map.colorSpace, T.NoColorSpace);
  assert.ok(map.generateMipmaps);
  const green = map.image.data.filter((_, i) => i % 2);
  assert.ok(Math.max(...green) - Math.min(...green) > 50);
  assert.ok(Math.min(...green) / 255 * a.secondary.roughness > 0.18);
  assert.ok(Math.max(...green) / 255 * a.accent.roughness < 0.47);
  for (const mat of [...Object.values(a), ...Object.values(b)]) mat.dispose();
});

test('jet cones share a fading mask without tinting other suit effects', () => {
  const colors = { primary: '#a51f38', secondary: '#dd982e', accent: '#444455', glow: '#58e1ff' };
  const a = createSuitMaterials(colors);
  const b = createSuitMaterials({ ...colors, glow: '#8822ff' });
  const map = a.flame.alphaMap;
  assert.equal(map, a.jetCore.alphaMap);
  assert.equal(map, b.flame.alphaMap);
  assert.equal(a.flameCore.alphaMap, null);
  assert.equal(b.flame.color.getHex(), 0x8822ff);
  assert.equal(map.format, T.RGFormat);
  assert.equal(map.colorSpace, T.NoColorSpace);
  const { data, width, height } = map.image;
  for (let i = 0; i < width; i++) {
    assert.ok(data[i * 2 + 1] > 180);
    assert.equal(data[((height - 1) * width + i) * 2 + 1], 0);
  }
  for (const mat of [...Object.values(a), ...Object.values(b)]) mat.dispose();
});
