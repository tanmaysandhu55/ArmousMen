import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as T from 'three';
import { QUALITY_PRESETS } from './src/game/qualitySettings.js';

// Load the real shader sources used by Vite's ?raw imports.
const { outputFiles } = await build({
  entryPoints: ['src/swingverse/render/finish.js'],
  loader: { '.frag': 'text', '.vert': 'text', '.glsl': 'text' },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
});
const { film } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

for (const halfFloat of [true, false]) {
  test(`bloom seeds once and uses distinct scales across preset changes (HDR ${halfFloat})`, () => {
    const passes = [];
    const renderer = {
      extensions: { has: () => halfFloat },
      capabilities: { maxSamples: 4 },
      setRenderTarget(target) { this.target = target; },
      render({ material }) {
        passes.push({ material, target: this.target, seed: material?.uniforms?.seed?.value });
      },
    };
    const pipeline = film({
      renderer, arcCity: true, scene: new T.Scene(), camera: new T.PerspectiveCamera(),
      u: { paint: { value: 1 }, vision: { value: 0 }, time: { value: 1 } },
    });
    pipeline.resize(1280, 720);
    const strength = {};
    for (const name of ['high', 'medium', 'low', 'high']) {
      const preset = QUALITY_PRESETS[name];
      pipeline.tune({ ...preset, samples: preset.msaaSamples });
      passes.length = 0;
      pipeline.expose();
      const blur = passes.filter(p => p.seed !== undefined);
      assert.equal(blur.length, preset.bloomLevels);
      assert.equal(blur.filter(p => p.seed).length, 1);
      assert.ok(blur[0].seed);
      assert.ok(blur.every(p => !p.material.toneMapped));
      assert.equal(Boolean(blur[0].material.defines.HDR_BLOOM), halfFloat);
      assert.equal(passes.filter(p => p.target === null).length, 1);
      const output = passes.at(-1);
      assert.equal(output.target, null);
      assert.ok(output.material.toneMapped);
      const u = output.material.uniforms;
      const weights = u.bloomWeights.value.toArray();
      const active = weights.flatMap((w, i) => w > 0 ? [u['aura' + (i + 1)].value] : []);
      assert.equal(active.length, preset.bloomLevels - 1);
      assert.equal(new Set(active).size, active.length);
      assert.ok(active.every(texture => blur.some(p => p.target.texture === texture)));
      strength[name] = weights.reduce((sum, weight) => sum + weight, 0);
    }
    assert.ok(strength.low < strength.medium && strength.medium < strength.high);
  });
}
