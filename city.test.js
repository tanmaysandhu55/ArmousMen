import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { streetLife } from './src/arcCity/streetLife.js';
import { traffic } from './src/arcCity/mobility.js';
import { paveCourt } from './src/arcCity/court.js';
import { DestructibleManager } from './src/game/destructibles.js';
import { Batch } from './src/arcCity/geometry.js';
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
const lamps = [];
const ctx = {
  scene,
  tick() {},
  contact() {},
  light(x, y, z, radius, color, power, floorY) { lamps.push({x, y, z, radius, color, floorY}); },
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

test('district lanterns cover the far banks and cross streets with warm and cool pools', () => {
  const street = lamps.filter(l => l.y === 5.94 && l.radius === 18);
  assert.ok(street.some(l => l.x < -260));
  assert.ok(street.some(l => l.x > 260));
  assert.ok(street.some(l => l.z > 270));
  assert.ok(street.some(l => l.z < -270));
  assert.equal(new Set(street.map(l => l.color)).size, 2);
  assert.equal(new Set(street.map(l => [l.x,l.z].join(','))).size, street.length);
});

test('outer traffic loops follow the dry street grid and clear building walls', () => {
  const walls = shapes.filter((s) => s.tag === 'building' && s.y - s.h / 2 < 3.5);
  const routes = new Set(traffic(1).map((car) => car.path));
  const point = {};
  let east = false, west = false, north = false;
  for (const path of routes) {
    path.sample(0, point);
    if (Math.abs(point.x) < 180 && point.z > -200) continue;
    east ||= point.x > 200;
    west ||= point.x < -260;
    north ||= point.z < -250;
    assert.ok(path.stops.length >= 4);
    for (let d = 0; d < path.length; d += 1) {
      const { x, z } = path.sample(d, point);
      assert.ok(z < river.north - 2);
      const hit = walls.some((s) => Math.abs(s.x - x) < s.w / 2 + 1.3 && Math.abs(s.z - z) < s.d / 2 + 1.3);
      assert.ok(!hit, 'blocked lane at ' + x + ', ' + z);
    }
  }
  assert.ok(east && west && north);
});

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

test('camera rays see terrain, water or the deck throughout the playable area', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    const pw = new PhysicsWorld(world, scene, fx, fx);
    pw._buildCityShapes(shapes);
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
      [-260, 270],
      [-260, -270],
      [284, -68],
    ]) {
      assert.ok(Math.abs(down(x, z)) < 0.005, [x, z].join(','));
    }
    for (const [x, z] of [
      [390, 270],
      [340, 260],
      [0, 149],
      [0, 182],
    ]) {
      assert.ok(Math.abs(down(x, z) - river.level) < 0.005);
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
      for (const z of [149, 160, 171, 182]) assert.ok(Math.abs(down(x, z) - river.level) < 0.005);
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
  const u = { night: { value: 0 }, dusk: { value: 0 }, themeWeights: { value: new T.Vector3() }, curtainFx: { value: new T.Vector4() } };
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
    assert.equal(u.night.value, u.dusk.value);
    assert.ok(Math.abs(u.night.value - multiverse.currentTheme.dusk) < 0.001);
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

test('open water cannot support walking, but piers, the bridge and quays still support landing', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -32, z: 0 });
  try {
    const pw = new PhysicsWorld(world, scene, fx, fx);
    pw._buildCityShapes(shapes);
    pw.createPlayerController(new T.Vector3(0, 1, 180), 2.58, 1);
    const step = (x, z) => {
      pw.setPlayerFeetPosition(new T.Vector3(x, 1.5, z));
      world.step();
      let result;
      for (let n = 0; n < 18; n++) {
        result = pw.moveCharacter({ x: 0, y: -0.14, z: 0 });
        world.step();
      }
      return result;
    };
    for (const [x, z] of [
      [0, 180],
      [150, 225],
      [230, 234],
      [390, 270],
    ]) {
      const result = step(x, z);
      assert.ok(!result.grounded && result.nextFeetY < 0, 'invisible floor at ' + [x, z]);
    }
    for (const [x, z] of [
      [-214, 187],
      [246, 150],
      [0, 141],
      [25, 240],
      [205, 260],
      [284, -68],
    ]) {
      const result = step(x, z);
      assert.ok(result.grounded && result.nextFeetY >= 0, 'lost landing at ' + [x, z]);
    }
  } finally {
    world.free();
  }
});

test('the suit automatically hovers off the bank and cannot walk or slam on the river or bay', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -32, z: 0 });
  try {
    const pw = new PhysicsWorld(world, scene, fx, fx);
    pw._buildCityShapes(shapes);
    const p = new IronManPlayer(scene, fx, fx);
    const cam = new T.PerspectiveCamera();
    p.applyArmor(ARMOR_PRESETS[0]);
    const spawn = new T.Vector3(6, 0.25, 140);
    p.initPhysics(pw, spawn);
    p.reset(spawn);
    p.respawnAnimTimer = 0;
    p.yaw = Math.PI;
    world.step();
    function advance(frames, input = {}) {
      for (let i = 0; i < frames; i++) {
        p.fixedStep(1 / 60, input, cam, []);
        pw.step(1 / 60);
        assert.ok(pw.getPlayerFeetPosition().distanceTo(p.currPhysicsPos) < 0.001);
      }
    }
    advance(35, { forward: true });
    assert.ok(p.currPhysicsPos.z > 143 && p.jetFlight && !p.grounded);
    advance(100, { down: true });
    assert.ok(p.jetFlight && !p.grounded && p.currPhysicsPos.y > river.level + 0.5);
    const y = p.currPhysicsPos.y;
    p.toggleJetFlight();
    assert.equal(p.jetFlight, false);
    advance(60, { down: true });
    assert.ok(p.jetFlight && !p.grounded && Math.abs(p.currPhysicsPos.y - y) < 0.01);
    advance(30, { up: true });
    assert.ok(p.currPhysicsPos.y > y + 1);
    for (const [x, z] of [
      [90, 167],
      [356, 254],
    ]) {
      p.teleportTo(new T.Vector3(x, 12, z));
      p.jetFlight = false;
      p.velocity.y = -120;
      world.step();
      advance(20);
      assert.ok(p.jetFlight && !p.grounded && p.currPhysicsPos.y > river.level + 0.5);
      p.teleportTo(new T.Vector3(x, 8, z));
      world.step();
      assert.ok(p.triggerMelee({ down: true }));
      advance(60);
      assert.ok(p.jetFlight && !p.aerialSlamActive && !p.grounded);
      p.meteor.gain(1000);
      assert.ok(p.meteor.start(p));
      advance(180);
      assert.ok(p.meteor.ready && p.jetFlight && !p.grounded);
      assert.ok(!p.combatEvents.some((e) => e.type === 'meteor' || e.type === 'melee_slam'));
    }
    for (const [x, z] of [
      [-214, 187],
      [246, 150],
      [6, 140],
      [25, 240],
    ]) {
      p.teleportTo(new T.Vector3(x, 4, z));
      p.jetFlight = true;
      world.step();
      advance(60, { down: true });
      assert.ok(p.grounded && !p.jetFlight, 'landing failed at ' + [x, z]);
    }
    // Walk off the end of the east pier and fly back down onto the planks.
    p.teleportTo(new T.Vector3(246, 0.31, 174));
    p.yaw = Math.PI;
    world.step();
    advance(36, { forward: true });
    assert.ok(p.jetFlight && !p.grounded && p.currPhysicsPos.z > 175);
    p.yaw = 0;
    // Allow for the outward momentum before the suit turns back.
    advance(75, { forward: true, down: true });
    assert.ok(p.grounded && !p.jetFlight && p.currPhysicsPos.z < 175);
  } finally {
    world.free();
  }
});

test('the plaza arch is clear and the rendered spire, domes and station roofs are solid', async () => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  try {
    const pw = new PhysicsWorld(world, scene, fx, fx);
    pw._buildCityShapes(shapes);
    world.step();
    const cast = (x, y, z, dx, dy, dz, reach) =>
      world.castRay(new R.Ray({ x, y, z }, { x: dx, y: dy, z: dz }), reach, true);
    assert.equal(cast(0, 7, -8, 0, 0, -1, 8), null);
    assert.ok(cast(2.1, 7, -8, 0, 0, -1, 8));
    assert.ok(cast(0, 7, -30, 0, -1, 0, 2));
    assert.ok(cast(0, 144, -43, 0, 0, -1, 6));
    assert.equal(cast(1.8, 144, -43, 0, 0, -1, 6), null);
    for (const side of [-1, 1]) {
      assert.ok(cast(5.5 * side, 131, -48, 0, -1, 0, 2));
      const x = side * 131;
      const roof = cast(x, 16, -65, 0, -1, 0, 2);
      assert.ok(Math.abs(roof.timeOfImpact - 1.16) < 0.01);
      assert.equal(cast(x, 12, -65.5, 0, 1, 0, 2.5), null);
      assert.ok(cast(x, 10.4, -66.9, 0, 0, 1, 1));
    }
    const drums = shapes.filter(s => s.hull && s.w > 5 && s.h >= 12 && s.d > 5);
    assert.ok(drums.length);
    for (const s of drums) {
      const r = s.w / 2;
      assert.ok(cast(s.x, s.y, s.z + r + 1, 0, 0, -1, 2));
      assert.equal(cast(s.x + 0.84 * r, s.y, s.z + 0.84 * r, 0, 1, 0, 0.5), null);
    }
  } finally {
    world.free();
  }
});

test('the street tree batch retains the five linear RGB tints', () => {
  const leaves = batches.leaves;
  const colors = new Set();
  for (let i = 0; i < leaves.count; i += 4)
    colors.add(leaves.data.color.subarray(3 * i, 3 * i + 3).join(','));
  assert.equal(colors.size, 5);
});

test('walkers clear storefront columns, platform posts and kiosks along their entire path', () => {
  const { people } = streetLife(new T.Scene(), new T.PerspectiveCamera());
  assert.ok(people.length >= 160);
  const obstacles = shapes.filter(s => s.tag === 'building' || s.tag === 'prop');
  for (const p of people) {
    const floor = p.deck ?? 0.22;
    const hit = obstacles.find(s =>
      s.y + s.h / 2 > floor + 0.02 && s.y - s.h / 2 < floor + 1.8 &&
      Math.abs(s.z - p.z) < s.d / 2 + 0.30 &&
      s.x + s.w / 2 > p.left - 0.32 && s.x - s.w / 2 < p.right + 0.32);
    assert.ok(!hit, `Path z=${p.z} intersects ${hit?.x}, ${hit?.z}`);
  }
});

test('court paving covers the whole raised deck at the collision height', () => {
  const deck = shapes.find(s => s.w === 72 && s.d === 76 && s.tag === 'ground');
  const top = deck.y + deck.h/2;
  const b = new Batch();
  paveCourt(b,top);
  const g = b.geometry(), p = g.attributes.position;
  const a = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3();
  let area = 0;
  for (let i=0; i<g.index.count; i+=3) {
    a.fromBufferAttribute(p,g.index.getX(i));
    u.fromBufferAttribute(p,g.index.getX(i+1)).sub(a);
    v.fromBufferAttribute(p,g.index.getX(i+2)).sub(a);
    const projected = u.cross(v).y/2;
    if (!projected) continue;
    assert.ok(projected > 0 && Math.abs(a.y-top) < 1e-6);
    area += projected;
  }
  assert.ok(Math.abs(area - deck.w*deck.d) < 0.001);
  const pools = lamps.filter(l => l.floorY > top && l.floorY < top+0.025);
  assert.ok(pools.some(l => l.z < -30));
  for (const x of [-21,21]) assert.ok(pools.some(l => l.x === x));
  g.dispose();
});

test('both faces of the new directories clear passing pedestrians and rebuild together', () => {
  const scene = new T.Scene();
  const { people } = streetLife(scene, new T.PerspectiveCamera());
  const mgr = new DestructibleManager(scene);
  mgr.populateArcCity();
  for (const p of people.filter(p => p.deck === 0.35)) {
    for (const {pos,size} of mgr.props) {
      assert.ok(pos.x + size.x/2 < p.left-0.32 || pos.x - size.x/2 > p.right+0.32 ||
        Math.abs(pos.z-p.z) > size.z/2+0.32, 'blocked walk at z=' + p.z);
    }
  }
  const maps = mgr.props.filter(p => p.kind !== 'relay');
  assert.equal(maps.length,4);
  for (const p of maps) {
    const bounds = new T.Box3().setFromObject(p.mesh);
    assert.ok(bounds.getSize(new T.Vector3()).distanceTo(p.size) < 0.01);
    assert.equal(mgr.shatterAt(p.center, 1),1);
    assert.equal(p.mesh.visible,false);
    assert.equal(mgr.rebuildAll(),1);
    mgr.update(1);
    assert.ok(p.mesh.visible && p.mesh.scale.y === 1);
  }
});
