import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import { createCitySurfaces, decodeCitySurfaces } from './src/arcCity/surfaces.js';

const bytes = readFileSync(new URL('./src/arcCity/surfaces.ktx2', import.meta.url));

test('city KTX2 decodes five color/metal and normal/roughness/occlusion pairs', async () => {
  const map = await decodeCitySurfaces(bytes, 16);
  const { data, width, height, depth } = map.image;
  assert.deepEqual([width, height, depth], [128, 128, 10]);
  assert.ok(bytes.length < data.length);
  assert.equal(map.colorSpace, T.NoColorSpace);
  assert.equal(map.anisotropy, 4);
  assert.equal(map.wrapS, T.RepeatWrapping);
  assert.equal(map.wrapT, T.RepeatWrapping);
  assert.equal(map.minFilter, T.LinearMipmapLinearFilter);
  assert.ok(map.generateMipmaps);
  const stride = width * height * 4;
  const roughness = [.83, .89, .15, .36, .76];
  for (const [layer, target] of roughness.entries()) {
    const start = 2 * layer * stride;
    let sum = 0;
    const channels = Array.from({ length: 8 }, () => new Set());
    for (let i = start; i < start + stride; i += 4) {
      for (let c = 0; c < 4; c++) {
        channels[c].add(data[i + c]);
        channels[4 + c].add(data[i + stride + c]);
      }
      sum += data[i + stride + 2];
    }
    assert.ok(Math.abs(sum / (width * height * 255) - target) < .025);
    const metal = channels.splice(3, 1)[0];
    if (layer === 3) assert.ok(Math.max(...metal) > 180 && metal.size > 1);
    else assert.deepEqual([...metal], [0]);
    assert.ok(channels.every(c => c.size > 1));
  }
  map.dispose();
});

test('Low skips loading, and preset changes reuse one texture even during download', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const surfaces = createCitySurfaces('surfaces.ktx2', 2);
  const { citySurfaces, detailRange } = surfaces.uniforms;
  surfaces.setQuality('low');
  assert.equal(request.mock.callCount(), 0);
  const ready = surfaces.setQuality('high');
  surfaces.setQuality('medium');
  assert.equal(detailRange.value, 0);
  await ready;
  assert.equal(detailRange.value, 52);
  const map = citySurfaces.value;
  assert.equal(map.anisotropy, 2);
  surfaces.setQuality('low');
  assert.equal(detailRange.value, 0);
  surfaces.setQuality('high');
  assert.equal(detailRange.value, 105);
  assert.equal(citySurfaces.value, map);
  assert.equal(request.mock.callCount(), 1);
  let releases = 0;
  map.addEventListener('dispose', () => releases++);
  surfaces.dispose();
  assert.equal(releases, 1);
  assert.equal(citySurfaces.value, null);
  assert.equal(detailRange.value, 0);
});

test('a late KTX2 response cannot reactivate a disposed world', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const surfaces = createCitySurfaces('surfaces.ktx2', 1);
  const pending = surfaces.setQuality('high');
  surfaces.dispose();
  await pending;
  assert.equal(surfaces.uniforms.citySurfaces.value, null);
  assert.equal(surfaces.uniforms.detailRange.value, 0);
});

test('corrupt city textures report the error and keep the painted fallback', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes.subarray(0, 120)));
  const warnings = t.mock.method(console, 'warn', () => {});
  const surfaces = createCitySurfaces('surfaces.ktx2', 4);
  await surfaces.setQuality('high');
  assert.equal(warnings.mock.callCount(), 1);
  assert.ok(warnings.mock.calls[0].arguments[1] instanceof Error);
  assert.equal(surfaces.uniforms.detailRange.value, 0);
  assert.equal(surfaces.uniforms.citySurfaces.value, null);
  surfaces.dispose();
});
