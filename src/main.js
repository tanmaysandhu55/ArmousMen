import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
import {
  ARMOR_PRESETS,
  cloneArmor,
  loadCustomArmors,
  saveCustomArmors,
  loadSelectedArmorId,
  saveSelectedArmorId,
} from './game/armors.js';
import { buildPainterlyDuskCity, generateDuskEnvironment } from './game/city.js';
import { buildHallOfArmor } from './game/hallOfArmor.js';
import { PhysicsWorld, CHARACTER_PHYSICS_CONFIG } from './game/physics.js';
import { VFXManager } from './game/vfx.js';
import { IronManPlayer } from './game/player.js';
import { CombatManager } from './game/enemies.js';
import { WaveManager } from './game/waves.js';
import { sound } from './game/audio.js';

// DOM Elements
const canvas = document.getElementById('game-canvas');
const hud = document.getElementById('hud');
const reticle = document.getElementById('hud-reticle');
const menuOverlay = document.getElementById('menu-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');
const pointerHint = document.getElementById('pointer-hint');
const armoryBayPrompt = document.getElementById('armory-bay-prompt');
const waveBanner = document.getElementById('wave-banner');
const waveBannerKicker = document.getElementById('wave-banner-kicker');
const waveBannerTitle = document.getElementById('wave-banner-title');

const hudArmorName = document.getElementById('hud-armor-name');
const hudFlightMode = document.getElementById('hud-flight-mode');
const hudHpText = document.getElementById('hud-hp-text');
const hudHpBar = document.getElementById('hud-hp-bar');
const hudEnergyText = document.getElementById('hud-energy-text');
const hudEnergyBar = document.getElementById('hud-energy-bar');
const hudCoreText = document.getElementById('hud-core-text');
const hudCoreBar = document.getElementById('hud-core-bar');
const hudWave = document.getElementById('hud-wave');
const hudEnemiesLeft = document.getElementById('hud-enemies-left');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudSpeedVal = document.getElementById('hud-speed-val');
const hudFpsVal = document.getElementById('hud-fps-val');
const cdUnibeam = document.getElementById('cd-unibeam');
const cdMissiles = document.getElementById('cd-missiles');
const radarCtx = document.getElementById('radar-canvas').getContext('2d');

const armorPresetsEl = document.getElementById('armor-presets');
const armorStatsEl = document.getElementById('armor-stats');
const pickPrimary = document.getElementById('pick-primary');
const pickSecondary = document.getElementById('pick-secondary');
const pickAccent = document.getElementById('pick-accent');
const pickGlow = document.getElementById('pick-glow');
const inputArmorName = document.getElementById('input-armor-name');
const btnSaveCustom = document.getElementById('btn-save-custom');
const btnResetArmor = document.getElementById('btn-reset-armor');
const btnLaunch = document.getElementById('btn-launch');
const btnRestart = document.getElementById('btn-restart');
const btnRetry = document.getElementById('btn-retry');
const btnOpenArmory = document.getElementById('btn-open-armory');
const menuBestScore = document.getElementById('menu-best-score');
const menuBestWave = document.getElementById('menu-best-wave');
const goReason = document.getElementById('gameover-reason');
const goScore = document.getElementById('go-score');
const goWave = document.getElementById('go-wave');
const goKills = document.getElementById('go-kills');

// Three.js Renderer, HDR Environment & Post-Processing Bloom
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.environment = generateDuskEnvironment(renderer);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.4, 1400);

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.42, // crisp glow strength
  0.45, // radius
  0.86 // high threshold so only reactors/lasers/lights bloom
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

const city = buildPainterlyDuskCity(scene);
const hallOfArmor = buildHallOfArmor(scene, city.spawnPad);
const vfx = new VFXManager(scene);
const player = new IronManPlayer(scene, vfx, sound);
const combat = new CombatManager(scene, vfx, sound);
let physics = null;

let bannerTimer = 0;
function showBanner(kicker, title) {
  waveBannerKicker.textContent = kicker;
  waveBannerTitle.textContent = title;
  waveBanner.classList.remove('hidden');
  bannerTimer = 2.8;
}

const waves = new WaveManager(combat, sound, showBanner);

// Game State: 'menu' | 'playing' | 'gameover'
let gameState = 'menu';
let hasActiveRun = false;
let savedFlightPos = null;

// Armory Management
let customArmors = loadCustomArmors();
let selectedId = loadSelectedArmorId();
let workingArmor = null;

function getAllArmors() {
  return [...ARMOR_PRESETS, ...customArmors];
}

function selectArmorById(id) {
  const all = getAllArmors();
  const found = all.find((a) => a.id === id) || ARMOR_PRESETS[0];
  selectedId = found.id;
  saveSelectedArmorId(selectedId);
  workingArmor = cloneArmor(found);
  syncArmorUI();
  player.applyArmor(workingArmor);
  hallOfArmor.triggerSwapPulse(workingArmor.colors.glow);
}

function syncArmorUI() {
  if (!workingArmor) return;
  pickPrimary.value = workingArmor.colors.primary;
  pickSecondary.value = workingArmor.colors.secondary;
  pickAccent.value = workingArmor.colors.accent;
  pickGlow.value = workingArmor.colors.glow;
  inputArmorName.value = workingArmor.name;
  hudArmorName.textContent = workingArmor.name;

  const s = workingArmor.stats;
  armorStatsEl.innerHTML = `
    <div class="stat-box"><span>INTEGRITY</span><strong>${s.maxHp}</strong></div>
    <div class="stat-box"><span>TOP SPEED</span><strong>${s.boostSpeed * 3}</strong></div>
    <div class="stat-box"><span>REPULSOR</span><strong>${s.damage}</strong></div>
    <div class="stat-box"><span>UNIBEAM</span><strong>${s.unibeamDamage}</strong></div>
    <div class="stat-box"><span>MISSILES</span><strong>x${s.missiles}</strong></div>
    <div class="stat-box"><span>ARC REGEN</span><strong>${s.energyRegen}/s</strong></div>
  `;

  renderArmorCards();
}

function renderArmorCards() {
  const all = getAllArmors();
  armorPresetsEl.innerHTML = '';
  for (const armor of all) {
    const isCustom = armor.id.startsWith('custom-');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `armor-card${armor.id === selectedId ? ' active' : ''}`;
    card.innerHTML = `
      <div class="armor-card-top">
        <span class="swatch" style="background: linear-gradient(135deg, ${armor.colors.primary} 55%, ${armor.colors.secondary} 55%)"></span>
        <span class="armor-card-name">${armor.name}</span>
      </div>
      <div class="armor-card-role">${armor.role}</div>
    `;
    card.addEventListener('click', () => {
      sound.ensureContext();
      sound.playEquip();
      selectArmorById(armor.id);
    });

    if (isCustom) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'armor-delete';
      del.title = 'Delete custom suit';
      del.textContent = '×';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        customArmors = customArmors.filter((c) => c.id !== armor.id);
        saveCustomArmors(customArmors);
        if (selectedId === armor.id) {
          selectArmorById(ARMOR_PRESETS[0].id);
        } else {
          renderArmorCards();
        }
      });
      card.appendChild(del);
    }

    armorPresetsEl.appendChild(card);
  }
}

function onLiveColorChange() {
  if (!workingArmor) return;
  workingArmor.colors.primary = pickPrimary.value;
  workingArmor.colors.secondary = pickSecondary.value;
  workingArmor.colors.accent = pickAccent.value;
  workingArmor.colors.glow = pickGlow.value;
  player.applyArmor(workingArmor);
}

pickPrimary.addEventListener('input', onLiveColorChange);
pickSecondary.addEventListener('input', onLiveColorChange);
pickAccent.addEventListener('input', onLiveColorChange);
pickGlow.addEventListener('input', onLiveColorChange);

btnResetArmor.addEventListener('click', () => {
  selectArmorById(selectedId);
});

btnSaveCustom.addEventListener('click', () => {
  sound.ensureContext();
  sound.playEquip();
  const base = cloneArmor(workingArmor);
  const customName = (inputArmorName.value || 'CUSTOM MK-X').trim().toUpperCase();
  const newArmor = {
    ...base,
    id: `custom-${Date.now()}`,
    name: customName,
    role: 'Custom Forged Suit',
  };
  customArmors.push(newArmor);
  saveCustomArmors(customArmors);
  selectArmorById(newArmor.id);
});

// Input Handling
const input = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  boost: false,
  firing: false,
};

function tryRequestPointerLock() {
  try {
    const res = canvas.requestPointerLock?.();
    if (res && typeof res.catch === 'function') {
      res.catch(() => {});
    }
  } catch {
    // Pointer lock unsupported or blocked in embedded iframe
  }
}

function setStatePlaying(startFresh = false) {
  sound.ensureContext();
  if (startFresh || !hasActiveRun) {
    combat.clear();
    vfx.clear();
    player.reset(city.spawnPad);
    waves.reset();
    hasActiveRun = true;
    savedFlightPos = null;
  } else if (savedFlightPos) {
    player.teleportTo(savedFlightPos);
    savedFlightPos = null;
  }
  accumulator = 0;
  gameState = 'playing';
  menuOverlay.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  reticle.classList.remove('hidden');
  btnLaunch.textContent = 'RESUME FLIGHT';
  btnRestart.classList.remove('hidden');
  tryRequestPointerLock();
}

function openArmoryMenu(standOnPad = true) {
  if (gameState === 'playing' && standOnPad) {
    savedFlightPos = player.position.clone();
    player.teleportTo(city.spawnPad);
    player.rig.rotation.set(0, 0, 0);
  }
  gameState = 'menu';
  document.exitPointerLock?.();
  sound.setThrusterLevel(0, false);
  hud.classList.add('hidden');
  reticle.classList.add('hidden');
  armoryBayPrompt.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  menuBestScore.textContent = waves.bestScore.toLocaleString();
  menuBestWave.textContent = String(waves.bestWave);
  hallOfArmor.triggerSwapPulse(workingArmor.colors.glow);
}

function triggerGameOver(reason) {
  gameState = 'gameover';
  hasActiveRun = false;
  savedFlightPos = null;
  document.exitPointerLock?.();
  sound.setThrusterLevel(0, false);
  hud.classList.add('hidden');
  reticle.classList.add('hidden');
  armoryBayPrompt.classList.add('hidden');
  gameoverOverlay.classList.remove('hidden');
  goReason.textContent = reason;
  goScore.textContent = waves.score.toLocaleString();
  goWave.textContent = String(waves.wave);
  goKills.textContent = String(waves.kills);
}

btnLaunch.addEventListener('click', () => setStatePlaying(false));
btnRestart.addEventListener('click', () => setStatePlaying(true));
btnRetry.addEventListener('click', () => setStatePlaying(true));
btnOpenArmory.addEventListener('click', () => {
  hasActiveRun = false;
  btnLaunch.textContent = 'LAUNCH FLIGHT';
  btnRestart.classList.add('hidden');
  player.reset(city.spawnPad);
  openArmoryMenu(false);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab') {
    e.preventDefault();
    if (gameState === 'playing') openArmoryMenu(true);
    else if (gameState === 'menu') setStatePlaying(false);
    return;
  }
  if (gameState !== 'playing') return;

  switch (e.code) {
    case 'KeyW':
    case 'ArrowUp':
      input.forward = true;
      break;
    case 'KeyS':
    case 'ArrowDown':
      input.backward = true;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      input.left = true;
      break;
    case 'KeyD':
    case 'ArrowRight':
      input.right = true;
      break;
    case 'Space':
      if (!e.repeat) player.onSpacePressed();
      input.up = true;
      break;
    case 'KeyC':
    case 'ControlLeft':
      input.down = true;
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      input.boost = true;
      break;
    case 'KeyF':
      if (!e.repeat) player.toggleJetFlight();
      break;
    case 'KeyG':
      if (player.position.distanceTo(hallOfArmor.padWorldPos) <= 26) {
        openArmoryMenu(true);
      }
      break;
    case 'KeyB':
      if (!e.repeat && physics) {
        const active = physics.toggleDebugMode();
        showBanner(
          active ? 'DEBUG WIREFRAME & TEST COURSE' : 'DEBUG OVERLAY HIDDEN',
          active ? 'PHYSICS DEBUG ON' : 'PHYSICS DEBUG OFF'
        );
      }
      break;
    case 'KeyQ':
      tryFireUnibeam();
      break;
    case 'KeyE':
      tryFireMissiles();
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'KeyW':
    case 'ArrowUp':
      input.forward = false;
      break;
    case 'KeyS':
    case 'ArrowDown':
      input.backward = false;
      break;
    case 'KeyA':
    case 'ArrowLeft':
      input.left = false;
      break;
    case 'KeyD':
    case 'ArrowRight':
      input.right = false;
      break;
    case 'Space':
      input.up = false;
      break;
    case 'KeyC':
    case 'ControlLeft':
      input.down = false;
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      input.boost = false;
      break;
    default:
      break;
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (gameState !== 'playing') return;
  sound.ensureContext();
  if (document.pointerLockElement !== canvas) {
    tryRequestPointerLock();
  }
  if (e.button === 0) input.firing = true;
  if (e.button === 2) tryFireUnibeam();
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) input.firing = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (gameState !== 'playing') return;
  const locked = document.pointerLockElement === canvas;
  const dragging = (e.buttons & 1) !== 0 || (e.buttons & 2) !== 0;
  if (!locked && !dragging) return;
  const sens = 0.0022;
  player.yaw -= e.movementX * sens;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * sens, -1.15, 1.15);
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  pointerHint.classList.toggle('hidden', locked);
  if (!locked) input.firing = false;
});

function getAssistedAimPoint() {
  const camOrigin = camera.position.clone();
  const camDir = player.getAimDirection(camera);
  let bestEnemy = null;
  let bestScore = 0.965;

  for (const e of combat.enemies) {
    const toE = e.mesh.position.clone().sub(camOrigin);
    const dist = toE.length();
    if (dist > 320) continue;
    const dot = toE.normalize().dot(camDir);
    if (dot > bestScore) {
      bestScore = dot;
      bestEnemy = e;
    }
  }

  reticle.classList.toggle('locked', Boolean(bestEnemy));
  if (bestEnemy) {
    return bestEnemy.mesh.position.clone();
  }
  return camOrigin.addScaledVector(camDir, 220);
}

function tryFireRepulsor() {
  if (player.repulsorCooldown > 0 || !player.armor) return;
  player.repulsorCooldown = player.armor.stats.fireRate;
  player.aimArmTimer = 0.25;
  const muzzle = player.getMuzzleWorldPos(false);
  const aimPoint = getAssistedAimPoint();
  const dir = aimPoint.sub(muzzle).normalize();
  combat.fireRepulsor(muzzle, dir, player.armor.colors.glow, player.armor.stats.damage);
}

function tryFireUnibeam() {
  if (player.unibeamCooldown > 0 || !player.armor) return;
  player.unibeamCooldown = player.unibeamMaxCd;
  player.aimArmTimer = 0.32;
  player.cameraShake = Math.max(player.cameraShake, 0.45);
  const muzzle = player.getMuzzleWorldPos(true);
  const aimPoint = getAssistedAimPoint();
  const dir = aimPoint.sub(muzzle).normalize();
  combat.fireUnibeam(muzzle, dir, player.armor.colors.glow, player.armor.stats.unibeamDamage);
}

function tryFireMissiles() {
  if (player.missileCooldown > 0 || !player.armor) return;
  player.missileCooldown = player.missileMaxCd;
  player.aimArmTimer = 0.25;
  const muzzle = player.position.clone().add(new THREE.Vector3(0, 2.2, 0));
  const dir = player.getAimDirection(camera);
  combat.fireMissileSalvo(
    muzzle,
    dir,
    player.armor.stats.missiles,
    player.armor.colors.glow,
    Math.round(player.armor.stats.damage * 2.1)
  );
}

function drawRadar() {
  const size = 140;
  const r = size / 2;
  radarCtx.clearRect(0, 0, size, size);

  radarCtx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  radarCtx.beginPath();
  radarCtx.arc(r, r, r - 2, 0, Math.PI * 2);
  radarCtx.fill();

  radarCtx.strokeStyle = 'rgba(92, 225, 255, 0.24)';
  radarCtx.lineWidth = 1;
  radarCtx.beginPath();
  radarCtx.arc(r, r, r * 0.5, 0, Math.PI * 2);
  radarCtx.stroke();

  const scale = 0.24;
  const cos = Math.cos(player.yaw);
  const sin = Math.sin(player.yaw);

  const toRadar = (wx, wz) => {
    const dx = wx - player.position.x;
    const dz = wz - player.position.z;
    const rx = (dx * cos - dz * sin) * scale;
    const ry = (dx * sin + dz * cos) * scale;
    const len = Math.hypot(rx, ry);
    const maxR = r - 7;
    const clamped = len > maxR ? maxR / len : 1;
    return [r + rx * clamped, r + ry * clamped];
  };

  const [sx, sy] = toRadar(city.spireCenter.x, city.spireCenter.z);
  radarCtx.fillStyle = '#38bdf8';
  radarCtx.beginPath();
  radarCtx.arc(sx, sy, 4, 0, Math.PI * 2);
  radarCtx.fill();

  for (const e of combat.enemies) {
    const [ex, ey] = toRadar(e.mesh.position.x, e.mesh.position.z);
    radarCtx.fillStyle = e.type === 'dreadnought' ? '#f43f5e' : '#fb923c';
    radarCtx.beginPath();
    radarCtx.arc(ex, ey, e.type === 'dreadnought' ? 4.5 : 2.8, 0, Math.PI * 2);
    radarCtx.fill();
  }

  radarCtx.fillStyle = '#facc15';
  radarCtx.beginPath();
  radarCtx.moveTo(r, r - 5);
  radarCtx.lineTo(r - 4, r + 4);
  radarCtx.lineTo(r + 4, r + 4);
  radarCtx.closePath();
  radarCtx.fill();
}

function updateHUD() {
  hudHpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  hudHpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;

  hudEnergyText.textContent = `${Math.round(player.energy)}%`;
  hudEnergyBar.style.width = `${player.energy}%`;

  const corePct = Math.round((waves.coreHp / waves.coreMaxHp) * 100);
  hudCoreText.textContent = `${corePct}%`;
  hudCoreBar.style.width = `${corePct}%`;

  hudWave.textContent = String(waves.wave);
  hudEnemiesLeft.textContent = String(combat.enemies.length);
  hudScore.textContent = waves.score.toLocaleString();
  hudCombo.textContent = `x${waves.combo.toFixed(1)}`;
  hudSpeedVal.textContent = player.velocity.length().toFixed(1);
  hudFpsVal.textContent = String(currentFps);

  if (player.boosting) {
    hudFlightMode.textContent = 'SUPERSONIC';
    hudFlightMode.classList.add('jet');
  } else if (player.jetFlight) {
    hudFlightMode.textContent = 'JET FLIGHT';
    hudFlightMode.classList.add('jet');
  } else if (player.grounded) {
    hudFlightMode.textContent = 'GROUNDED';
    hudFlightMode.classList.remove('jet');
  } else {
    hudFlightMode.textContent = 'HOVER';
    hudFlightMode.classList.remove('jet');
  }

  const nearBay = player.position.distanceTo(hallOfArmor.padWorldPos) <= 26;
  armoryBayPrompt.classList.toggle('hidden', !nearBay);

  cdUnibeam.style.width = `${(1 - player.unibeamCooldown / player.unibeamMaxCd) * 100}%`;
  cdMissiles.style.width = `${(1 - player.missileCooldown / player.missileMaxCd) * 100}%`;
  drawRadar();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// Initialize Physics, Armory & Player, then start Fixed-Timestep Loop
const clock = new THREE.Clock();
let elapsed = 0;
let accumulator = 0;
let fpsFrames = 0;
let fpsTimer = 0;
let currentFps = 60;

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, CHARACTER_PHYSICS_CONFIG.maxFrameDelta);
  elapsed += dt;

  fpsFrames += 1;
  fpsTimer += rawDt;
  if (fpsTimer >= 0.4) {
    currentFps = Math.round(fpsFrames / fpsTimer);
    fpsFrames = 0;
    fpsTimer = 0;
  }

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) waveBanner.classList.add('hidden');
  }

  city.update(dt, elapsed, waves.coreHp / waves.coreMaxHp);
  hallOfArmor.update(dt, elapsed, selectedId);
  vfx.update(dt);

  const fixedDt = CHARACTER_PHYSICS_CONFIG.fixedTimestep;

  if (gameState === 'playing') {
    if (input.firing) {
      tryFireRepulsor();
    } else {
      getAssistedAimPoint();
    }

    accumulator += dt;
    while (accumulator >= fixedDt) {
      player.fixedStep(fixedDt, input, camera);
      if (physics) {
        physics.step(fixedDt);
      }
      accumulator -= fixedDt;
    }

    const alpha = accumulator / fixedDt;
    player.applyInterpolation(alpha);

    combat.update(dt, player, city.spireCenter, camera, {
      onEnemyKilled: (enemy) => waves.registerKill(enemy),
      onSpireHit: (dmg) => waves.damageCore(dmg),
    });
    waves.update(dt, player);
    updateHUD();

    const speed = player.velocity.length();
    const speedFovRatio = Math.min(1, speed / CHARACTER_PHYSICS_CONFIG.cameraFovSpeedRef);
    const targetFov = THREE.MathUtils.lerp(
      CHARACTER_PHYSICS_CONFIG.cameraFovBase,
      CHARACTER_PHYSICS_CONFIG.cameraFovMax,
      speedFovRatio
    );
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-6 * dt));
    camera.updateProjectionMatrix();

    const pivotPos = player.position
      .clone()
      .add(new THREE.Vector3(0, CHARACTER_PHYSICS_CONFIG.cameraPivotHeight, 0));
    const distBack = player.jetFlight
      ? CHARACTER_PHYSICS_CONFIG.cameraDistFlight
      : CHARACTER_PHYSICS_CONFIG.cameraDistGround;
    const camOffset = new THREE.Vector3(
      CHARACTER_PHYSICS_CONFIG.cameraSideOffset,
      CHARACTER_PHYSICS_CONFIG.cameraUpOffset,
      distBack
    ).applyEuler(new THREE.Euler(player.pitch * 0.72, player.yaw, 0, 'YXZ'));
    const rawCamPos = pivotPos.clone().add(camOffset);
    rawCamPos.y = Math.max(0.85, rawCamPos.y);

    // Sphere-cast follow camera prevents clipping into buildings/floors/bridges
    const safeCamPos = physics
      ? physics.castCameraSphere(pivotPos, rawCamPos)
      : rawCamPos;

    if (player.cameraShake > 0) {
      safeCamPos.x += (Math.random() - 0.5) * player.cameraShake;
      safeCamPos.y += (Math.random() - 0.5) * player.cameraShake;
    }

    camera.position.lerp(safeCamPos, 1 - Math.exp(-18 * dt));
    const lookTarget = pivotPos
      .clone()
      .addScaledVector(
        new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ')),
        14
      );
    camera.lookAt(lookTarget);

    if (player.hp <= 0) {
      player.rig.visible = false;
      physics?.spawnPlayerRagdoll(player.position, player.velocity, player.armor.colors);
      triggerGameOver('ARMOR INTEGRITY CRITICAL');
    } else if (waves.coreHp <= 0) {
      triggerGameOver('ARC SPIRE CORE DESTROYED');
    }
  } else {
    if (gameState === 'gameover' && physics) {
      accumulator += dt;
      while (accumulator >= fixedDt) {
        physics.step(fixedDt);
        accumulator -= fixedDt;
      }
    }
    // Hall of Armor Showroom Camera framing hero + illuminated suit bays behind
    const sway = Math.sin(elapsed * 0.42) * 1.45;
    const heroTarget = player.position.clone().add(new THREE.Vector3(0, 1.75, -1.5));
    camera.fov = THREE.MathUtils.lerp(camera.fov, 54, 1 - Math.exp(-6 * dt));
    camera.updateProjectionMatrix();
    camera.position.set(
      player.position.x + sway,
      player.position.y + 2.45,
      player.position.z + 7.4
    );
    camera.lookAt(heroTarget);
    player.rig.rotation.set(0, Math.sin(elapsed * 0.5) * 0.16, 0);
  }

  composer.render();
}

async function boot() {
  try {
    physics = await PhysicsWorld.create(city, hallOfArmor, scene, vfx, sound);
    player.initPhysics(physics, city.spawnPad);
    combat.physics = physics;
  } catch (err) {
    console.warn('Rapier3D init failed, using fallback collision solver:', err);
  }
  selectArmorById(selectedId);
  player.reset(city.spawnPad);
  menuBestScore.textContent = waves.bestScore.toLocaleString();
  menuBestWave.textContent = String(waves.bestWave);
  animate();
}

boot();
