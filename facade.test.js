import assert from 'node:assert/strict';
import test from 'node:test';
import { LinearMipmapLinearFilter, RedFormat, NoColorSpace } from 'three';
import { buildArcAtlases, facadeUV, FACADE_TILE } from './src/arcCity/atlas.js';

test('facade variants remain inside 32 distinct, padded atlas cells', () => {
  const cells = new Set();
  for (const tile of Object.values(FACADE_TILE)) {
    for (let variant = 0; variant < 4; variant++) {
      const uv = facadeUV(tile, variant);
      const cell = ([x, y]) => Math.floor(x * 8) + 8 * Math.floor(y * 4);
      assert.ok(uv.every((p) => cell(p) === cell(uv[0])));
      cells.add(cell(uv[0]));
    }
  }
  assert.equal(cells.size, 32);
});

test('the city atlas lights a minority of panes with varying brightness and capped anisotropy', () => {
  const glass = new Set(['#364060', '#353754', '#283d64', '#2f344d', '#2b4159', '#202845']);
  const panes = [], titles = [], backings = [];
  let windows = 0,
    lit = 0,
    lastPane = false;
  const lamps = new Set(),
    intensities = new Set();
  const ctx = new Proxy(
    {
      createLinearGradient() {
        return { addColorStop() {} };
      },
      fillText(text) {
        if (text === 'ARC SPIRE') titles.push(this.globalAlpha);
      },
      fillRect(x, y, w, h) {
        if (this.fillStyle === '#162848' && w === 256 && h === 256) backings.push(this.globalAlpha);
        if (lastPane) panes.push({ x, y, w, h, on: this.fillStyle !== '#aac9ed' });
        if (lastPane && this.fillStyle !== '#aac9ed') {
          lit++;
          lamps.add(this.fillStyle);
          intensities.add(this.globalAlpha);
        }
        lastPane = glass.has(this.fillStyle);
        if (lastPane) windows++;
      },
    },
    { get: (target, k) => target[k] ?? (() => {}) },
  );
  const old = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    const { facadeTex, roadTex, signTex, facadeRoughness, windowEmission, lampEmission } = buildArcAtlases(16);
    for (const tex of [facadeTex, roadTex, signTex]) {
      assert.equal(tex.anisotropy, tex === facadeTex ? 8 : 4);
      assert.equal(tex.minFilter, LinearMipmapLinearFilter);
      assert.ok(tex.generateMipmaps);
    }
    assert.equal(facadeRoughness.format, RedFormat);
    assert.equal(facadeRoughness.colorSpace, NoColorSpace);
    assert.equal(facadeRoughness.anisotropy, 4);
    assert.ok(facadeRoughness.generateMipmaps);
    const { data, width, height } = facadeRoughness.image;
    assert.equal(data.length, 512 * 512);
    assert.ok(!data.includes(0));
    // Sample the same painted coordinates across all four lighting variants.
    const sample = (tile, variant, x, y) => {
      const [lo, , hi] = facadeUV(tile, variant);
      const u = (lo[0] + (hi[0] - lo[0]) * x) * 2 % 1;
      const v = (hi[1] + (lo[1] - hi[1]) * y) * 2 % 1;
      return data[Math.floor(v * height) * width + Math.floor(u * width)] / 255;
    };
    for (let i = 0; i < 4; i++) {
      const brick = FACADE_TILE.BRICK_SASH;
      assert.ok(sample(brick, i, 0.03, 0.06) > 0.87);
      assert.ok(sample(brick, i, 0.064, 0.06) < 0.2);
      const divider = sample(brick, i, 0.1, 0.06);
      assert.ok(divider > 0.3 && divider < 0.45);
      assert.ok(sample(FACADE_TILE.STONE_DECO, i, 0.03, 0.06) > 0.8);
      assert.ok(sample(FACADE_TILE.COPPER_RIBBON, i, 0.03, 0.01) < 0.45);
      assert.ok(sample(FACADE_TILE.STOREFRONT, i, 0.08, 0.55) < 0.2);
    }
    assert.deepEqual(backings, [0.5]);
    assert.equal(titles.length, 1);
    assert.ok(titles[0] > backings[0]);
    for (const mask of [windowEmission, lampEmission]) {
      assert.equal(mask.format, RedFormat);
      assert.equal(mask.colorSpace, NoColorSpace);
      assert.ok(mask.generateMipmaps);
    }
    const pixels = windowEmission.image.data;
    assert.equal(pixels.length, 1024 * 1024);
    const lightAt = (x, y) => pixels[(1023 - Math.floor(y / 2)) * 1024 + Math.floor(x / 2)];
    const strengths = new Set();
    for (const { x, y, w, h, on } of panes) {
      // Sample below the blinds and between the vertical bars.
      const light = lightAt(x + w * 0.2, y + h * 0.72);
      assert.equal(light > 0, on);
      if (on) strengths.add(light);
      assert.equal(lightAt(x + w * 0.2, y + h * 0.95), 0);
    }
    assert.ok(strengths.size > 50);
    const lens = lampEmission.image.data;
    assert.ok(lens[16 * 64 + 5] > lens[16 * 64]);
    const freed = new Set();
    for (const map of [windowEmission, lampEmission]) {
      map.addEventListener('dispose', () => freed.add(map));
    }
    signTex.dispose();
    let released = false;
    facadeRoughness.addEventListener('dispose', () => { released = true; });
    facadeTex.dispose();
    assert.ok(released);
    assert.equal(freed.size, 2);
    assert.ok(windows > 800);
    assert.ok(lit / windows > 0.09 && lit / windows < 0.22, lit + '/' + windows);
    assert.ok(lamps.size > 6 && intensities.size > 50);
  } finally {
    if (old === undefined) delete globalThis.document;
    else globalThis.document = old;
  }
});
