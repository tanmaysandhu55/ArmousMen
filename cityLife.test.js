import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { shuttlePose } from './src/arcCity/skyTraffic.js';
import { streetLife } from './src/arcCity/streetLife.js';

test('three continuous shuttle routes clear the metro and stay over the avenues or channel', () => {
  const craft = new T.Object3D(), prev = new T.Vector3();
  for (let i = 0; i < 3; i++) {
    for (let step = 0; step < 3600; step++) {
      const {position} = shuttlePose(i, step / 30, craft);
      if (step) assert.ok(position.distanceTo(prev) < 2);
      assert.ok(position.y > 24);
      if (i < 2) assert.ok(Math.abs(Math.abs(position.x) - 110) < 3);
      else assert.ok(position.z > 155 && position.z < 220);
      prev.copy(position);
    }
  }
});

test('a stopped metro, a hover, a flyby and a blast trigger different crowd reactions', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(70, 1, 0.1, 600);
  const life = streetLife(scene, camera);
  const rider = life.people.find(p => p.station === -131);
  const x = rider.x;
  const walker = life.people[1];
  const pilot = new T.Vector3(walker.x, 4, walker.z);
  const objects = scene.children.length;
  life.update(0.15, 0.15, pilot, {x:-131});
  assert.equal(rider.x, x);
  assert.ok(walker.wave > 0.5);
  life.update(0.25, 0.1, pilot, {x:0}, 60);
  assert.ok(walker.panic > 0);
  assert.notEqual(rider.x, x);
  life.frighten(pilot, 20);
  assert.ok(walker.panic > 3);
  assert.equal(scene.children.length, objects);
});
