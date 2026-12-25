import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { Batch } from './src/swingverse/world/batch.js';
import { buildArcSpireAndPlaza } from './src/arcCity/spire.js';
import { buildDowntownTowers } from './src/arcCity/towers.js';
import { buildWater, river } from './src/arcCity/water.js';
import { buildDowntownStreetscape } from './src/arcCity/streetscape.js';
import { PhysicsWorld } from './src/game/physics.js';
import { IronManPlayer } from './src/game/player.js';
import { ARMOR_PRESETS } from './src/game/armors.js';
import { MultiverseController, MULTIVERSE_THEMES } from './src/game/multiverse.js';
import { frameFlight } from './src/game/flightCamera.js';

const fx = new Proxy({}, { get: () => () => {} });
const scene = new T.Scene();
const shapes = [];
const ctx = {
  scene,
  tick() {},
  contact() {},
  light() {},
  solid(x, y, z, w, h, d, options) {
    shapes.push({ x, y, z, w, h, d, ...options });
  },
};
const batches = { rooftops: [], steamAnchors: [] };
for (const key of ['structure', 'horizon', 'roads', 'facade', 'neon', 'signs', 'leaves'])
  batches[key] = new Batch();
buildArcSpireAndPlaza(ctx, batches, batches.rooftops);
buildDowntownTowers(ctx, batches);
buildDowntownStreetscape(ctx, batches, {});

test('the water covers all launch routes and the bay without flooding either bank', () => {
  const u = {
    time: { value: 0 },
    sun: { value: new T.Vector3() },
    night: { value: 0 },
    mist: { value: new T.Vector2() },
  };
  const water = buildWater({ scene: new T.Scene(), shapes, u });
  const down = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
  function wet(x, z) {
    down.ray.origin.set(x, 12, z);
    const hit = down.intersectObject(water)[0];
    if (hit) assert.ok(Math.abs(hit.point.y - river.level) < 1e-5);
    return !!hit;
  }
  try {
    assert.equal(water.geometry.index.count, 18);
    assert.equal(water.castShadow, false);
    for (let x = -181; x <= 181; x++) {
      for (const z of [149, 160, 171, 182]) assert.ok(wet(x, z));
      assert.ok(!wet(x, 141) && !wet(x, 233));
    }
    for (const z of [231.99, 232, 232.01, 270, 400]) {
      assert.ok(wet(227, z));
      assert.ok(wet(390, z));
    }
    assert.ok(!wet(225, 266));
  } finally {
    water.geometry.dispose();
    water.material.dispose();
  }
});

test('water uses the shared animation clock, both bank profiles and disposable filtered ripples', () => {
  const time = { value: 0 };
  const water = buildWater({ scene: new T.Scene(), shapes, u: { time } });
  const { banks, waves } = water.material.uniforms;
  assert.equal(water.material.uniforms.time, time);
  const { width, data } = banks.value.image;
  for (const start of [0, width * 2]) {
    const heights = data.slice(start, start + width * 2).filter((_, i) => i % 2 === 0);
    assert.ok(heights.some((h) => h > 20) && heights.some((h) => h === 0));
  }
  assert.ok(waves.value.generateMipmaps);
  assert.equal(waves.value.wrapS, T.RepeatWrapping);
  assert.ok(new Set(waves.value.image.data).size > 100);
  const released = [];
  for (const tex of [waves.value, banks.value])
    tex.addEventListener('dispose', () => released.push(tex));
  water.geometry.dispose();
  water.material.dispose();
  assert.deepEqual(released, [waves.value, banks.value]);
});

test('building tiers connect to foundations, streets or lower roofs', () => {
  const towers = shapes.filter((s) => s.tag === 'building' && s.h > 6);
  assert.ok(towers.length > 900);
  for (const s of towers) {
    const bottom = s.y - s.h / 2;
    assert.ok(
      bottom <= 0.001 ||
        shapes.some(
          (base) =>
            base !== s &&
            base.y < s.y &&
            base.y + base.h / 2 >= bottom - 0.001 &&
            Math.abs(base.x - s.x) < (base.w + s.w) / 2 &&
            Math.abs(base.z - s.z) < (base.d + s.d) / 2,
        ),
      JSON.stringify(s),
    );
  }
  assert.ok(batches.horizon.indexCount / 3 < 10000);
});

test('Rapier supports the full playable area and both banks without blocking roads, boats or bridges', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    const pw = new PhysicsWorld(world, scene, fx, fx);
    pw._buildSwingverseShapes(shapes);
    world.step();
    const down = (x, z) => {
      const ray = new R.Ray({ x, y: 265, z }, { x: 0, y: -1, z: 0 });
      const hit = world.castRay(ray, 300, true);
      assert.ok(hit, 'Missing ground at ' + [x, z].join(','));
      return 265 - hit.timeOfImpact;
    };
    for (let x = -260; x <= 390; x += 10) {
      for (let z = -270; z <= 270; z += 10) assert.ok(down(x, z) >= -0.001);
    }
    for (const [x, z] of [
      [390, -270],
      [390, 270],
      [-260, 270],
      [-260, -270],
      [0, 149],
      [0, 182],
      [284, -68],
      [340, 260],
    ]) {
      assert.ok(Math.abs(down(x, z)) < 0.005, [x, z].join(','));
    }
    const crowns = shapes.filter((s) => s.tag === 'building' && s.slope);
    assert.ok(crowns.length > 0);
    for (const s of crowns) {
      for (const fraction of [-0.42, 0, 0.42]) {
        const dz = s.d * fraction;
        const surface = s.y + s.h / 2 + s.slope * dz;
        assert.ok(Math.abs(down(s.x, s.z + dz) - surface) < 0.02, JSON.stringify(s));
      }
    }
    for (let x = -181; x <= 181; x += 3) {
      for (const z of [149, 160, 171, 182]) assert.ok(Math.abs(down(x, z)) < 0.005);
    }
    for (const z of [138, 236, 247, 260]) assert.ok(Math.abs(down(-214, z) - 0.28) < 0.005);
    assert.ok(Math.abs(down(-214, 184) - 0.34) < 0.01);
    assert.ok(Math.abs(down(25, 240) - 0.28) < 0.01);
    for (const s of shapes.filter((s) => s.tag === 'building' && s.h >= 12)) {
      assert.ok(down(s.x, s.z) >= s.y + s.h / 2 - 0.01);
    }
  } finally {
    world.free();
  }
});

test('T cycles all three environments with continuous solid coverage and intact camera framing', () => {
  const u = { themeWeights: { value: new T.Vector3() }, curtainFx: { value: new T.Vector4() } };
  const multiverse = new MultiverseController(scene, null, u);
  const p = new IronManPlayer(scene, fx, fx);
  const cam = new T.PerspectiveCamera(68, 16 / 9, 0.097, 4200);
  const lag = new T.Vector3();
  const projected = new T.Vector3();
  for (const [id, theme] of MULTIVERSE_THEMES.entries()) {
    p.applyArmor(ARMOR_PRESETS[id]);
    p.reset(new T.Vector3(115, 155, -130));
    p.respawnAnimTimer = 0;
    p.grounded = p.wasGrounded = false;
    p.jetFlight = true;
    assert.ok(multiverse.triggerShift(p.position));
    multiverse.update(1.5, 2, p.position, cam);
    assert.ok(u.themeWeights.value.equals(MULTIVERSE_THEMES[(id + 1) % 3].weights));
    for (const aspect of [16 / 9, 9 / 16]) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
      for (let i = 0; i < 135; i++) {
        p.pitch = Math.sin(i * 0.06) * 1.13;
        p.yaw = i * 0.055;
        if (i === 15) p.triggerMultiversePose();
        if (i === 92) p.triggerDodge({ right: true });
        p.fixedStep(1 / 60, { forward: i < 100, boost: i < 60, backward: i > 110 }, cam, []);
        p.applyInterpolation(1);
        frameFlight(cam, p, null, lag, 1 / 60, i / 60, 0);
        const parts = p.parts;
        let hi = -Infinity,
          lo = Infinity;
        for (const joint of [
          parts.head,
          parts.armL.palmGlow,
          parts.armR.palmGlow,
          parts.legL.foot,
          parts.legR.foot,
        ]) {
          joint.getWorldPosition(projected).project(cam);
          assert.ok(
            Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95 && projected.z < 1,
            theme.label,
          );
          hi = Math.max(hi, projected.y);
          lo = Math.min(lo, projected.y);
        }
        assert.ok((hi + lo) / 2 < 0.04 && (hi + lo) / 2 > -0.42);
      }
    }
  }
});

test('a wall immediately behind the suit redirects the flight camera to open space', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    const pw = new PhysicsWorld(world, scene, fx, fx);
    pw._addFixedBox(0, 10, 1.9, 20, 20, 0.5);
    world.step();
    const p = new IronManPlayer(scene, fx, fx);
    p.applyArmor(ARMOR_PRESETS[0]);
    p.reset(new T.Vector3(0, 10, 0));
    p.pitch = p.yaw = 0;
    const cam = new T.PerspectiveCamera(64, 16 / 9, 0.097, 4200);
    frameFlight(cam, p, pw, new T.Vector3(), 1 / 60, 0, 0);
    assert.ok(cam.position.z < 1.4);
    assert.ok(cam.position.distanceTo(p.position) > 3);
  } finally {
    world.free();
  }
});
