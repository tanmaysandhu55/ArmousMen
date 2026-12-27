import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { cityModels } from './src/arcCity/modelDetail.js';
import { loadFleet } from './src/arcCity/fleet.js';
import { fleet } from './src/arcCity/mobility.js';
import { Batch } from './src/swingverse/world/batch.js';

test('city LOD keeps permanent decks and restores original trim when returning to a roof', () => {
  const models = cityModels(), batch = new Batch();
  const box = x => batch.box(x, 10, 0, 2, 2, 2, { color: 0xffffff });
  box(1);
  let start = batch.indexCount;
  box(2);
  models.trim(batch, start, 2, 10, 0);
  box(3);
  start = batch.indexCount;
  box(500);
  models.trim(batch, start, 500, 10, 0);
  box(5);
  models.cooler(2, 10, 0);
  models.facade(0, 0, 0, 12, 90, 12);
  models.tank(500, 10, 0);
  const structure = new T.Mesh(batch.geometry(true));
  const scene = new T.Scene(), quality = { name: 'full' };
  let tick;
  models.attach({ scene, quality, material: () => new T.MeshBasicMaterial(), tick(fn) { tick = fn; } }, structure);
  const geometry = structure.geometry;
  const index = geometry.index;
  const update = (x, y = 10) => {
    tick(0, 0, { position: new T.Vector3(x, y, 0) });
    assert.equal(index, geometry.index);
    return Array.from(index.array.slice(0, geometry.drawRange.count));
  };
  const near = update(2);
  assert.equal(near.length, 4 * 36);
  assert.equal(scene.getObjectByName('Ventilation').count, 1);
  assert.equal(scene.getObjectByName('Water tower fittings').count, 0);
  update(2, 89);
  assert.equal(scene.getObjectByName('Facade piers').count, 4);
  const far = update(250);
  assert.equal(far.length, 3 * 36);
  assert.deepEqual(far, near.slice(0, 3 * 36));
  assert.ok(scene.children.every(m => !m.visible));
  assert.notDeepEqual(update(500), near);
  assert.equal(scene.getObjectByName('Water tower fittings').count, 1);
  assert.deepEqual(update(2), near);
  update(52);
  assert.equal(scene.getObjectByName('Ventilation').count, 1);
  quality.name = 'bare';
  update(52);
  assert.equal(scene.getObjectByName('Ventilation').count, 0);
});

test('compressed fleet switches without chatter, keeps distant signals and restores articulated parts', async () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(65, 1.6, .1, 800);
  const names = [...fleet, 'metro'];
  const models = await Promise.all(names.map(async name => {
    const b = readFileSync('public/models/transit/' + name + '.glb');
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
    assert.ok(gltf.parser.json.extensionsRequired.includes('EXT_meshopt_compression'));
    assert.equal(gltf.animations[0].tracks.length, 6);
    return gltf.scene;
  }));
  const pool = await loadFleet(scene, camera, models);
  const cars = names.map((name, kind) => ({ kind, x: 0, z: 0, size: 5, steer: .2, spin: 1, heading: 0, door: 0 }));
  const draw = (distance, subset = cars) => {
    camera.position.set(0, 2, distance);
    camera.lookAt(0, 1, 0);
    pool.begin();
    subset.forEach((car, i) => pool.add(car, i));
    pool.end();
  };
  draw(150);
  for (const name of names) {
    const m = scene.getObjectByName('Distant ' + name);
    assert.equal(m.count, 1);
    assert.ok(m.geometry.index.count / 3 < 400);
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
  }
  const sedan = scene.getObjectByName('Distant sedan');
  cars[0].braking = true;
  draw(58);
  assert.equal(sedan.geometry.attributes.signalState.getX(0), 2);
  cars[0].parked = true;
  draw(58);
  assert.equal(sedan.geometry.attributes.signalState.getX(0), 0);
  draw(48);
  assert.equal(sedan.count, 0);
  draw(58);
  assert.equal(sedan.count, 0);
  draw(65);
  assert.equal(sedan.count, 1);
  draw(15, [cars[0]]);
  const wheels = scene.children.find(m => m.visible && m.count === 4);
  assert.ok(wheels);
  const matrix = new T.Matrix4();
  for (let i = 0; i < 4; i++) {
    wheels.getMatrixAt(i, matrix);
    assert.ok(matrix.elements[10] * matrix.elements[14] > 0, 'rim faces outward');
  }
  draw(20, [cars[7]]);
  const doors = scene.children.filter(m => m.visible && m.count === 6);
  assert.equal(doors.length, 2);
  const closed = doors.map(m => m.instanceMatrix.array.slice());
  cars[7].door = 1;
  draw(20, [cars[7]]);
  assert.equal(doors.filter((m,i) => !closed[i].every((v,j) => v === m.instanceMatrix.array[j])).length, 1);
  draw(450);
  assert.ok(scene.children.every(m => !m.visible));
});
