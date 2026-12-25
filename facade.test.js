import assert from 'node:assert/strict';
import test from 'node:test';
import { LinearMipmapLinearFilter } from 'three';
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
      fillRect() {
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
    const { facadeTex, roadTex, signTex } = buildArcAtlases(16);
    for (const tex of [facadeTex, roadTex, signTex]) {
      assert.equal(tex.anisotropy, tex === facadeTex ? 8 : 4);
      assert.equal(tex.minFilter, LinearMipmapLinearFilter);
      assert.ok(tex.generateMipmaps);
    }
    assert.ok(windows > 800);
    assert.ok(lit / windows > 0.09 && lit / windows < 0.22, lit + '/' + windows);
    assert.ok(lamps.size > 6 && intensities.size > 50);
  } finally {
    if (old === undefined) delete globalThis.document;
    else globalThis.document = old;
  }
});
