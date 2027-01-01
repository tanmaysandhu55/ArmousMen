import { coach, curbParking, traffic, drive, railZ, service, trainStep } from './mobility.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadFleet } from './fleet.js';
import { streetLife } from './streetLife.js';

// Load only installed clips. Route playback through the existing master volume.
function trainAudio(sound) {
  const clips = import.meta.env
    ? import.meta.glob('./sounds/*.wav', { query: '?url', import: 'default', eager: true })
    : {};
  let started = false,
    rolling,
    horn,
    gain;
  const load = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw Error('Metro audio ' + response.status);
    return sound.ctx.decodeAudioData(await response.arrayBuffer());
  };
  return (distance, m) => {
    if (!sound?.ctx) return;
    const ctx = sound.ctx;
    if (!started) {
      started = true;
      for (const [name, url] of Object.entries(clips)) {
        load(url)
          .then((buffer) => {
            if (name.endsWith('/horn.wav')) horn = buffer;
            if (name.endsWith('/rumble.wav')) {
              rolling = ctx.createBufferSource();
              rolling.buffer = buffer;
              rolling.loop = true;
              gain = ctx.createGain();
              gain.gain.value = 0;
              rolling.connect(gain);
              gain.connect(sound.master);
              rolling.start();
            }
          })
          .catch((err) => console.warn('Metro sound unavailable', err));
      }
    }
    const near = sound.muted ? 0 : Math.max(0, 1 - distance / 116) ** 2;
    if (gain) gain.gain.setTargetAtTime(((near * m.v) / 23) * 0.76, ctx.currentTime, 0.09);
    if (m.depart && horn && near) {
      const src = ctx.createBufferSource(),
        amp = ctx.createGain();
      src.buffer = horn;
      amp.gain.value = near;
      src.connect(amp);
      amp.connect(sound.master);
      src.start();
    }
  };
}

export const streetModels = ['courier', 'wardrobe', 'launch', 'cruiser', 'tug'];

async function loadStreetModels() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return Object.fromEntries(await Promise.all(streetModels.map(async name => [
    name, await loader.loadAsync(import.meta.env.BASE_URL + 'models/samples/' + name + '.glb'),
  ])));
}

export async function createTransit(scene, camera, sound, models, quality = () => 'high') {
  const [pool, assets] = await Promise.all([
    loadFleet(scene, camera, models?.vehicles, quality),
    models?.street ?? loadStreetModels(),
  ]);
  const life = streetLife(scene, camera, assets, quality),
    metro = service(),
    play = trainAudio(sound);
  const coaches = Array.from({ length: 4 }, () => ({ kind: coach.kind }));
  let cars = traffic(1);
  let depart = false;
  function positionCoaches() {
    for (const [i, c] of coaches.entries()) {
      c.x = metro.x + (i - 1.5) * coach.spacing;
      c.z = railZ(c.x);
      c.heading = Math.atan2(railZ(c.x + 4) - railZ(c.x - 4), 8);
      c.door = metro.door;
    }
  }
  positionCoaches();
  const parked = curbParking();
  let obstacles = cars.concat(parked, coaches);
  let roadTime = 0;
  function setDensity(n, protectedPos) {
    for (const c of cars) c.retired = true;
    cars = traffic(n);
    obstacles = cars.concat(parked, coaches);
    // Never spawn a replacement on top of the position saved by the armory.
    if (protectedPos)
      for (const c of cars) {
        if (Math.hypot(c.x - protectedPos.x, c.z - protectedPos.z) < 7) {
          c.d = (c.d + 12) % c.path.length;
          c.path.sample(c.d, c);
        }
      }
  }
  function alarm(pos, strength = 1, explosion = true) {
    life.frighten(pos, explosion ? 35 : 23);
    if (!explosion) return;
    for (const c of cars)
      if ((c.x - pos.x) ** 2 + (c.z - pos.z) ** 2 + pos.y ** 2 < (23 + 7 * strength) ** 2) c.wait = 2.75;
  }
  function roadStep(dt, feet, physics) {
    roadTime += dt;
    drive(cars, dt, roadTime, feet, physics?.capsuleRadius);
    trainStep(metro, dt);
    depart ||= metro.depart;
    positionCoaches();
    physics?.syncTraffic(obstacles, feet);
  }
  function update(dt, listener, fixedRoads = false, speed = 0) {
    if (!fixedRoads) {
      for (let remaining = dt; remaining > 0; ) {
        const step = Math.min(1 / 60, remaining);
        roadStep(step, listener);
        remaining -= step;
      }
    }
    pool.begin();
    const roadCount = obstacles.length - coaches.length;
    for (let i = 0; i < roadCount; i++) pool.add(obstacles[i], i);
    let distance = Infinity;
    for (const [index, c] of coaches.entries()) {
      pool.add(c, index);
      distance = Math.min(distance, Math.hypot(c.x - listener.x, 12 - listener.y, c.z - listener.z));
    }
    metro.depart = depart;
    depart = false;
    play(distance, metro);
    pool.end();
    life.update(roadTime, dt, listener, metro, speed);
  }
  return {
    update,
    roadStep,
    metro,
    platform(cars,line,t,dt) {
      pool.begin();
      cars.forEach((car,i)=>pool.add(car,i));
      pool.end();
      life.update(t,dt,null,line,0,cars[0].railHeight+1.03);
    },
    setDensity,
    alarm,
    get cars() {
      return cars;
    },
  };
}
