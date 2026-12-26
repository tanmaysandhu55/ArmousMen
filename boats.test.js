import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { boats, sampleBoat } from './src/arcCity/boats.js';
import { streetLife } from './src/arcCity/streetLife.js';
import { river } from './src/arcCity/water.js';
import { buildDistricts } from './src/arcCity/districts.js';
import { Batch } from './src/swingverse/world/batch.js';

test('each launch follows the water around a continuous loop with clearance for the entire hull', () => {
  const obstacles = [];
  const batches = {};
  for (const name of ['structure', 'neon', 'roads', 'facade', 'horizon', 'signs']) batches[name] = new Batch();
  buildDistricts(
    {
      contact() {},
      light() {},
      solid(x, y, z, w, h, d, options) {
        if (options.tag === 'water') {
          assert.equal(options.player, false);
          return;
        }
        if (y + h * 0.5 > river.level && z + d * 0.5 >= river.north && z - d * 0.5 < 430)
          obstacles.push({ x, z, w, d });
      },
    },
    batches,
  );
  assert.ok(obstacles.length > 10);
  for (const boat of boats) {
    const { lap, speed } = boat.route;
    const count = Math.ceil(lap * 3);
    let last = sampleBoat(boat, 0, 0, {});
    for (let i = 1; i <= count; i++) {
      const p = sampleBoat(boat, (i * lap) / (count * speed), 0, {});
      const dx = p.x - last.x,
        dz = p.z - last.z;
      assert.ok(Math.abs(Math.hypot(dx, dz) - lap / count) < 0.001);
      assert.ok(dx * Math.cos(p.heading) + dz * Math.sin(p.heading) > (0.99 * lap) / count);
      const halfW = Math.abs(Math.cos(p.heading)) * boat.stern + Math.abs(Math.sin(p.heading)) * 2.3;
      const halfD = Math.abs(Math.sin(p.heading)) * boat.stern + Math.abs(Math.cos(p.heading)) * 2.3;
      assert.ok(p.z - halfD > river.north && (p.z + halfD < river.south || p.x - halfW > river.mouth));
      for (const o of obstacles) {
        assert.ok(Math.abs(p.x - o.x) > halfW + o.w / 2 || Math.abs(p.z - o.z) > halfD + o.d / 2);
      }
      last = p;
    }
  }
});

test('the harbour reuses instances, follows the clock and drops close details at distance', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(70, 16 / 9, 0.1, 900);
  const life = streetLife(scene, camera);
  const count = scene.children.length;
  const foam = scene.getObjectByName('Harbour foam');
  const close = scene.getObjectByName('cruiser near'),
    far = scene.getObjectByName('cruiser far');
  const matrix = new T.Matrix4();
  function render(t, x, y, z) {
    camera.position.set(x, y, z);
    camera.lookAt(11, 1, 171);
    camera.updateMatrixWorld();
    life.update(t, 1 / 60);
  }
  render(0, 11, 8, 190);
  assert.ok(close.count && foam.count);
  close.getMatrixAt(0, matrix);
  const first = matrix.clone();
  render(0, 11, 8, 190);
  close.getMatrixAt(0, matrix);
  assert.ok(first.equals(matrix));
  render(1, 11, 8, 190);
  close.getMatrixAt(0, matrix);
  assert.ok(!first.equals(matrix));
  render(0, 11, 300, 171);
  assert.equal(close.count, 0);
  assert.ok(far.count > 0 && far.geometry.index.count < close.geometry.index.count / 2);
  assert.equal(foam.count, 0);
  for (let i = 0; i < 60; i++) {
    render(i * 3, 80, 180, 360);
    for (const mesh of scene.children) {
      assert.ok(mesh.count <= mesh.instanceMatrix.count);
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    }
  }
  assert.equal(scene.children.length, count);
});
