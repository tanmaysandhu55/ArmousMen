import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import R from '@dimforge/rapier3d-compat';
import { botDeathTrial } from './botDeathScene.js';
import { sound } from '../src/game/audio.js';

async function run() {
  await R.init();
  const ui = (id) => document.getElementById(id);
  const demo = botDeathTrial(sound);
  const { scene, camera } = demo;
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(1.25, devicePixelRatio));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  ui('view').append(renderer.domElement);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new T.Vector2(800, 500), 0.42, 0.28, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  function resize() {
    const { clientWidth: w, clientHeight: h } = ui('view');
    camera.aspect = w / h;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();
  scene.background = new T.Color(0x354369);
  scene.fog = new T.FogExp2(0x4b537b, 0.023);
  scene.add(new T.HemisphereLight(0xe1ebff, 0x847594, 1.65));
  const sun = new T.DirectionalLight(0xffdbb4, 3.6);
  sun.position.set(-6, 12, 7);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -14, right: 14, bottom: -12, top: 12, near: 0.4, far: 42 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const rim = new T.DirectionalLight(0x70c9ff, 3.8);
  rim.position.set(4, 5, -6);
  scene.add(rim);
  function slab(x, y, z, w, h, d, c) {
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color: c, roughness: 0.65 }),
    );
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
  }
  slab(0, -1, 0, 80, 2, 80, 0x465473);
  slab(8, 9, 0, 2, 20, 80, 0x303b52);
  const grid = new T.GridHelper(80, 40, 0x7b8bad, 0x627194);
  grid.position.y = 0.012;
  scene.add(grid);
  for (let i = -9; i < 10; i++) {
    slab(6.97, 9, i * 4, 0.05, 20, 0.1, 0x1a243a);
    slab(6.94, 1.4, i * 4, 0.06, 0.15, 3.65, 0xfab44c);
    slab(i * 4, 3, -20, 3.8, 7 + Math.sin(i * 4) * 4, 5, 0x3b4260);
  }
  const type = ui('type');
  let size, spawnX, spawnY;
  let mode = 'laser',
    low = false,
    acc = 0,
    last = 0,
    paused = false;
  function reset() {
    demo.reset(mode, low, type.value);
    const enemy = demo.combat.enemies[0];
    size = enemy.bot.group.scale.x;
    spawnX = enemy.mesh.position.x;
    spawnY = enemy.mesh.position.y;
    acc = 0;
    paused = false;
    ui('play').textContent = 'Pause';
    bloom.enabled = !low;
  }
  for (const btn of document.querySelectorAll('[data-kind]'))
    btn.onclick = () => {
      mode = btn.dataset.kind;
      document.querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('active', b === btn));
      reset();
    };
  type.onchange = reset;
  ui('audio').onclick = () => {
    sound.ensureContext();
    sound.muted = !sound.muted;
    ui('audio').textContent = sound.muted ? 'Sound off' : 'Sound on';
    if (!sound.muted) reset();
  };
  sound.muted = true;
  ui('tier').onclick = () => {
    low = !low;
    ui('tier').textContent = low ? 'Low' : 'High';
    reset();
  };
  ui('replay').onclick = reset;
  ui('play').onclick = () => {
    paused = !paused;
    ui('play').textContent = paused ? 'Play' : 'Pause';
  };
  reset();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.07, (now - last) / 1000);
    last = now;
    if (paused) return;
    if (demo.time > 7.96) reset();
    acc += dt;
    let held = false;
    while (acc >= 1 / 60) {
      held = demo.step(1 / 60);
      acc -= 1 / 60;
      if (demo.vfx.effects.hold === 0.06) break;
    }
    if (held || (demo.vfx.effects.hold > 0 && demo.vfx.effects.hold < 0.06)) return;
    const w = demo.combat.wrecks.pool[0];
    const phase = !w
      ? 'Approach'
      : !w.active
        ? 'Clear'
        : w.broken
          ? w.age < 0.42
            ? 'Impact'
            : 'Wreckage'
          : w.age < 0.4
            ? 'Core failure'
            : 'Descent';
    ui('status').textContent = phase + '   /   ' + demo.time.toFixed(2) + ' s';
    ui('progress').value = demo.time;
    const t = T.MathUtils.smoothstep(demo.time, 1.17, 2.25),
      shake = demo.player.shake;
    const framing = Math.max(1, 1.15 / camera.aspect);
    const distance = (10 * size + (16 * Math.sqrt(size) - 10 * size) * t) * framing;
    camera.position.set(spawnX * (1 - t) - distance * 0.33, spawnY + 2, distance);
    camera.lookAt(
      spawnX + (mode === 'punch' ? 3.7 - spawnX : 1.3) * t + shake * Math.sin(now * 0.054),
      T.MathUtils.lerp(spawnY, 1.1 * size, t) + shake * Math.cos(now * 0.07),
      0,
    );
    const bot = w?.bot ?? demo.combat.enemies[0]?.bot;
    if (bot) bot.armor.castShadow = true;
    composer.render();
  });
}
run().catch((err) => {
  document.querySelector('#status').textContent = err.message;
  console.error(err);
});
