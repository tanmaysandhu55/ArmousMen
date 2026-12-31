import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { traffic, drive, railZ, trainStep, service, fleet, signal } from './src/arcCity/mobility.js';
import { vehiclePath } from './src/arcCity/fleet.js';
import { createTransit, streetModels } from './src/arcCity/transit.js';
import { streetLife } from './src/arcCity/streetLife.js';
test('lane spacing, braking, response and progress', () => {
  for (let level = 0; level < 3; level++) {
    const cars = traffic(level);
    const travel = cars.map(() => 0);
    const dt = 1 / 60;
    let brakes = 0;
    for (let i = 0; i < 5400; i++) {
      drive(cars, dt, i * dt);
      for (const [j, c] of cars.entries()) {
        const front = cars[c.lead];
        const gap = (front.d - c.d + c.path.length) % c.path.length;
        if (gap < (front.size + c.size) / 2 + 1.99) assert.fail('lane spacing');
        travel[j] += c.v * dt;
        if (c.braking && c.v === 0) brakes++;
      }
    }
    console.log('density', level, cars.length, 'minimum distance traveled', Math.min(...travel));
    assert.ok(Math.min(...travel) > 150 && brakes > 0);
    cars[0].wait = 2;
    drive(cars, dt, 90);
    assert.equal(cars[0].v, 0);
  }
});
test('station dwell, curves and departure', () => {
  const m = service();
  let departures = 0;
  for (let i = 0; i < 90 * 60; i++) {
    trainStep(m, 1 / 60);
    if (m.depart) departures++;
    if (m.door > 0) {
      assert.equal(m.v, 0);
      assert.equal(Math.abs(m.x), 131);
    }
    for (const offset of [-18.9, -6.3, 6.3, 18.9]) assert.ok(Math.abs(railZ(m.x + offset) + 68) < 1.5);
  }
  assert.ok(departures >= 4);
});
test('walking, fleeing and recovering', () => {
  const life = streetLife(new T.Scene(), new T.PerspectiveCamera());
  const p = life.people[0];
  life.frighten({ x: p.x - 0.5, y: 1, z: p.z }, 15);
  assert.equal(p.dir, 1);
  assert.ok(p.panic);
  life.update(5, 4);
  assert.equal(p.panic, 0);
});
test('GLBs, animation channels, realistic instancing workload', async () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(66, 16 / 9, 0.1, 800);
  const models = await Promise.all(
    [...fleet, 'metro'].map(async (name) => {
      const b = readFileSync('public/models/' + vehiclePath(name));
      const result = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
        b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
        '',
      );
      assert.equal(result.animations[0].tracks.length, 6);
      return result.scene;
    }),
  );
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const street = Object.fromEntries(await Promise.all(streetModels.map(async name => {
    const bytes = readFileSync('public/models/samples/' + name + '.glb');
    return [name, await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')];
  })));
  const sim = await createTransit(scene, camera, null, {vehicles:models, street});
  const count = scene.children.length;
  for (let level = 0; level < 3; level++) {
    sim.setDensity(level);
    const car = sim.cars[0];
    sim.alarm(new T.Vector3(car.x, 1, car.z));
    sim.update(1 / 60, camera.position);
    assert.ok(car.wait > 2 && car.braking && car.v === 0);
    for (const [x, y, z] of [
      [226, 10, -164],
      [-328, 8, 110],
      [52, 62, -324],
      [130, 18, -15],
      [0, 110, 140],
      [0, 6, 16],
    ]) {
      camera.position.set(x, y, z);
      camera.lookAt(x, 0, -90);
      sim.alarm(camera.position);
      for (let i = 0; i < 4; i++) sim.update(1 / 30, camera.position);
      let calls = 0,
        tri = 0;
      for (const obj of scene.children) {
        assert.ok(obj.count <= obj.instanceMatrix.count);
        if (obj.visible) {
          for (const attr of [obj.instanceMatrix, obj.instanceColor]) {
            if (attr) assert.deepEqual(attr.updateRanges, [{ start: 0, count: obj.count * attr.itemSize }]);
          }
        }
        if (!obj.visible) continue;
        calls++;
        tri += (obj.count * (obj.geometry.index?.count ?? obj.geometry.attributes.position.count)) / 3;
        assert.ok(obj.instanceMatrix.array.every(Number.isFinite));
      }
      assert.ok(calls > 0);
      assert.equal(scene.children.length, count);
      console.log(level, x, y, z, calls, tri);
    }
  }
});

test('opposing signals never show green together, stopped traffic resumes', () => {
  for (let i = 0; i < 400; i++) assert.ok(signal(i / 10, true) !== 2 || signal(i / 10, false) !== 2);
  const cars = traffic(0);
  const c = cars[0],
    stop = c.path.stops.find((s) => !s.vertical && s.d > 0);
  c.d = stop.d - c.size / 2;
  c.v = 0;
  drive(cars, 1 / 60, 11);
  assert.equal(c.v, 0);
  drive(cars, 1 / 60, 1);
  assert.ok(c.v > 0);
});
