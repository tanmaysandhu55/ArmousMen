import { rivalStatus } from './game/obsidian.js';
import { COMBAT, METEOR } from './game/combatConfig.js';
import {createTransit} from './arcCity/transit.js';
import { createControls } from './game/controls.js';
import * as THREE from 'three';
import './style.css';
import {
  ARMOR_PRESETS,
  cloneArmor,
  loadCustomArmors,
  saveCustomArmors,
  loadSelectedArmorId,
  saveSelectedArmorId,
} from './game/armors.js';
import { createSwingverseWorld } from './game/swingverseWorld.js';
import {
  QUALITY_PRESETS,
  QUALITY_ORDER,
  AutoQualityGovernor,
  getInitialQualityKey,
} from './game/qualitySettings.js';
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
const rivalHud = document.getElementById('rival-hud');
const rivalHp = document.getElementById('rival-hp');
const rivalHealth = document.getElementById('rival-health');
const rivalWarning = document.getElementById('rival-warning');
const rivalAction = document.getElementById('rival-status');
const meteorBar = document.getElementById('meteor-bar');
const meteorStatus = document.getElementById('meteor-status');
const hudGuard = document.getElementById('hud-guard');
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
const hudQualityBtn = document.getElementById('hud-quality-btn');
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

// Swingverse Stage, Scene, Camera & Game Systems (initialized async in boot())
let renderer = null;
let scene = null;
let camera = null;
let city = null;
let hallOfArmor = null;
let vfx = null;
let player = null;
let combat = null;
let physics = null;

const swingActorFeet = [new THREE.Vector3(), new THREE.Vector3()];
const swingActorAction = { mode: 'ground' };
const swingActor = { root: null, feet: swingActorFeet, action: swingActorAction };

let bannerTimer = 0;
function showBanner(kicker, title) {
  waveBannerKicker.textContent = kicker;
  waveBannerTitle.textContent = title;
  waveBanner.classList.remove('hidden');
  bannerTimer = 2.8;
}

const waves = new WaveManager(null, sound, showBanner);

function applyQualityPreset(key, manual = false, avgFps = null) {
  if (!city) return;
  const activeKey = city.applyQuality(key);
  const preset = QUALITY_PRESETS[activeKey];
  if (hudQualityBtn && preset) {
    hudQualityBtn.textContent = preset.label;
  }
  if (!manual && avgFps !== null) {
    showBanner(`AUTO QUALITY ADJUSTED (${Math.round(avgFps)} FPS)`, `GRAPHICS: ${preset.label}`);
  } else if (manual && preset) {
    showBanner('GRAPHICS PRESET', `QUALITY: ${preset.label}`);
  }
}

const qualityGovernor = new AutoQualityGovernor(getInitialQualityKey(), (nextKey, avgFps) => {
  applyQualityPreset(nextKey, false, avgFps);
});

function cycleQualityPreset() {
  const idx = QUALITY_ORDER.indexOf(qualityGovernor.key);
  const nextKey = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
  qualityGovernor.setPreset(nextKey, true);
  applyQualityPreset(nextKey, true);
}

hudQualityBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  cycleQualityPreset();
});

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

function selectArmorById(id, playAssembly = true) {
  const all = getAllArmors();
  const found = all.find((a) => a.id === id) || ARMOR_PRESETS[0];
  selectedId = found.id;
  saveSelectedArmorId(selectedId);
  workingArmor = cloneArmor(found);
  syncArmorUI();
  player.applyArmor(workingArmor, playAssembly);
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
        <span class="armor-card-name"></span>
      </div>
      <div class="armor-card-role"></div>
    `;
    card.querySelector('.armor-card-name').textContent = armor.name;
    card.querySelector('.armor-card-role').textContent = armor.role ?? '';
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
  const customName = inputArmorName.value.trim().toUpperCase() || 'CUSTOM MK-X';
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
const controls = createControls();
const { input } = controls;
function resetInput() {
  controls.reset();
  player?.guard.release();
}
window.addEventListener('blur', resetInput);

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
  if (!city || !player || !combat || !vfx) return;
  sound.ensureContext();
  if (startFresh || !hasActiveRun) {
    hitStopTimer = 0;
    combat.clear();
    vfx.clear();
    player.reset(city.spawnPad);
    waves.reset(city.spireCenter);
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
  if (!city || !player || !hallOfArmor) return;
  if (gameState === 'playing' && standOnPad) {
    savedFlightPos = player.position.clone();
    player.teleportTo(city.spawnPad);
    player.rig.rotation.set(0, 0, 0);
  }
  resetInput();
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
  resetInput();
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
    if (e.repeat) return;
    if (gameState === 'playing') openArmoryMenu(true);
    else if (gameState === 'menu') setStatePlaying(false);
    return;
  }
  if (gameState !== 'playing') return;

  if (controls.key(e.code, true)) {
    if (e.code === 'Space' && !e.repeat) player.onSpacePressed();
    return;
  }
  switch (e.code) {
    case 'KeyF':
      if (!e.repeat) player.toggleJetFlight();
      break;
    case 'KeyG':
      if (!e.repeat) player.guard.press(player);
      break;
    case 'KeyX':
      if (!e.repeat) player.meteor.start(player);
      break;
    case 'KeyO':
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !player.isDying && !combat.rival) {
        combat.spawnRival(player, city.spireCenter, 1, true);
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
    case 'KeyP':
      if (!e.repeat) cycleQualityPreset();
      break;
    case 'KeyV':
      if (!e.repeat) player.triggerMelee(input, getNearestMeleeTarget());
      break;
    case 'KeyR':
      if (!e.repeat) player.triggerDodge(input);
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
  if (e.code === 'KeyG') player?.guard.liftKey();
  controls.key(e.code, false);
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

function getNearestMeleeTarget() {
  if (!combat || !player) return null;
  const pPos = player.position.clone().add(new THREE.Vector3(0, 1.35, 0));
  const camDir = player.getAimDirection(camera);
  let best = null;
  let bestScore = -Infinity;
  for (const e of combat.enemies) {
    const toE = e.mesh.position.clone().sub(pPos);
    const dist = toE.length();
    if (dist > 22 + e.cfg.radius) continue;
    const dot = dist > 0.01 ? toE.divideScalar(dist).dot(camDir) : 1;
    if (dot < 0.2 && dist > 9) continue;
    const score = dot * 14 - dist * 0.45;
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

function tryFireRepulsor() {
  if (player.meteor.phase || player.guard.active || player.repulsorCooldown > 0 || !player.armor || player.isDying) return;
  player.repulsorCooldown = player.armor.stats.fireRate;
  player.aimArmTimer = 0.28;
  const muzzle = player.getMuzzleWorldPos(false);
  const aimPoint = getAssistedAimPoint();
  const dir = aimPoint.sub(muzzle).normalize();
  combat.fireRepulsor(muzzle, dir, player.armor.colors.glow, player.armor.stats.damage);
}

function tryFireUnibeam() {
  if (!player.armor) return;
  player.triggerUnibeam();
}

function tryFireMissiles() {
  if (!player.armor) return;
  player.triggerMissiles();
}

function processPlayerCombatEvents() {
  const events = player.consumeCombatEvents();
  if (events.length === 0 || !player.armor) return;

  for (const ev of events) {
    if (ev.type === 'meteor') {
      combat.startShockwave(ev.origin, player.armor.colors.glow);
      vfx.spawnShockwaveDome(ev.origin, player.armor.colors.glow, 16.5, 0.54);
      vfx.spawnAnamorphicFlare(ev.origin.clone().add(new THREE.Vector3(0, 1.0, 0)), player.armor.colors.glow, 16.0, 0.28, camera.position);
      hitStopTimer = Math.max(hitStopTimer, 0.085);
    } else if (ev.type === 'hero_landing') {
      hitStopTimer = Math.max(hitStopTimer, 0.055);
    } else if (ev.type === 'unibeam') {
      const aimPoint = getAssistedAimPoint();
      const dir = aimPoint.sub(ev.muzzle).normalize();
      const hits = combat.fireUnibeam(
        ev.muzzle,
        dir,
        player.armor.colors.glow,
        player.armor.stats.unibeamDamage
      );
      vfx.spawnAnamorphicFlare(ev.muzzle, player.armor.colors.glow, 10.5, 0.22, camera.position);
      if (hits > 0) hitStopTimer = Math.max(hitStopTimer, 0.065);
    } else if (ev.type === 'missiles') {
      const dir = player.getAimDirection(camera);
      combat.fireMissileSalvo(
        ev.origins,
        dir,
        player.armor.stats.missiles,
        player.armor.colors.glow,
        Math.round(player.armor.stats.damage * COMBAT.missileMultiplier)
      );
    } else if (ev.type.startsWith('melee_')) {
      const aimFwd = new THREE.Vector3(-Math.sin(player.facingYaw), 0, -Math.cos(player.facingYaw));
      const isSlam = ev.type === 'melee_slam';
      const isSpin = ev.type === 'melee_spin';
      const isHeavy = ev.type === 'melee_heavy' || isSpin || isSlam;
      const isKick = ev.type === 'melee_kick';
      const dmg = COMBAT.melee[ev.type.slice(6)].damage;
      sound.playMelee(isHeavy);
      const range = isSlam ? 2.0 : isKick ? 7.2 : isSpin ? 6.8 : 5.8;
      const radius = isSlam ? 13.0 : isSpin ? 8.2 : isHeavy ? 6.2 : 5.0;
      const knock = isSlam ? 56 : isSpin ? 52 : isHeavy ? 48 : isKick ? 42 : 26;
      const strikeDir = isKick ? player.getAimDirection(camera) : aimFwd;
      const vfxPos = ev.limbPos || ev.origin.clone().addScaledVector(strikeDir, 1.3);

      if (!isSlam) {
        vfx.spawnMuzzleFlash(vfxPos, player.armor.colors.glow, isHeavy || isKick ? 1.3 : 0.85);
        vfx.spawnRing(
          vfxPos,
          player.armor.colors.glow,
          isHeavy || isKick ? 4.4 : 2.6,
          0.22,
          vfxPos.clone().add(strikeDir)
        );
      } else {
        hitStopTimer = Math.max(hitStopTimer, 0.072);
      }

      const { hitCount } = combat.performMeleeStrike(
        ev.origin,
        strikeDir,
        range,
        radius,
        dmg,
        knock,
        player.armor.colors.glow,
        camera
      );
      if (hitCount > 0) {
        hitStopTimer = Math.max(hitStopTimer, isHeavy || isKick ? 0.068 : 0.042);
        player.triggerCameraShake(isHeavy || isKick ? 0.56 : 0.3, strikeDir);
        sound.playExplosion(isSlam || isHeavy);
      } else if (!isSlam) {
        vfx.spawnSpark(vfxPos, player.armor.colors.glow, isHeavy ? 9 : 5);
      }
    }
  }
}

function drawRadar() {
  const size = 140;
  const r = size / 2;
  radarCtx.clearRect(0, 0, size, size);

  radarCtx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  radarCtx.beginPath();
  radarCtx.arc(r, r, r - 2, 0, Math.PI * 2);
  radarCtx.fill();

  // Concentric range rings (~165m and ~330m across Sunset City waterfront & skyline)
  radarCtx.strokeStyle = 'rgba(92, 225, 255, 0.2)';
  radarCtx.lineWidth = 1;
  radarCtx.beginPath();
  radarCtx.arc(r, r, r * 0.5, 0, Math.PI * 2);
  radarCtx.stroke();

  radarCtx.strokeStyle = 'rgba(92, 225, 255, 0.14)';
  radarCtx.beginPath();
  radarCtx.moveTo(r, 6);
  radarCtx.lineTo(r, size - 6);
  radarCtx.moveTo(6, r);
  radarCtx.lineTo(size - 6, r);
  radarCtx.stroke();

  const scale = 0.19;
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

  // Sunset bearing tick toward Swingverse sun direction (.26, -.94)
  const sunDir = city.stage.u.sun.value;
  const srx = sunDir.x * cos - sunDir.z * sin;
  const sry = sunDir.x * sin + sunDir.z * cos;
  const sLen = Math.hypot(srx, sry) || 1;
  const sunX = r + (srx / sLen) * (r - 4);
  const sunY = r + (sry / sLen) * (r - 4);
  radarCtx.fillStyle = '#ffb570';
  radarCtx.beginPath();
  radarCtx.arc(sunX, sunY, 3, 0, Math.PI * 2);
  radarCtx.fill();

  // Arc Spire Core diamond & outer aura
  const [sx, sy] = toRadar(city.spireCenter.x, city.spireCenter.z);
  radarCtx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  radarCtx.beginPath();
  radarCtx.arc(sx, sy, 6.5, 0, Math.PI * 2);
  radarCtx.stroke();
  radarCtx.fillStyle = '#38bdf8';
  radarCtx.beginPath();
  radarCtx.moveTo(sx, sy - 4.5);
  radarCtx.lineTo(sx + 4.5, sy);
  radarCtx.lineTo(sx, sy + 4.5);
  radarCtx.lineTo(sx - 4.5, sy);
  radarCtx.closePath();
  radarCtx.fill();

  for (const e of combat.enemies) {
    const [ex, ey] = toRadar(e.mesh.position.x, e.mesh.position.z);
    if (e === combat.rival) {
      radarCtx.strokeStyle = '#fff0ec';
      radarCtx.save();
      radarCtx.lineWidth = 1.5;
      radarCtx.beginPath();
      radarCtx.moveTo(ex, ey - 6);
      radarCtx.lineTo(ex + 5, ey);
      radarCtx.lineTo(ex, ey + 6);
      radarCtx.lineTo(ex - 5, ey);
      radarCtx.closePath();
      radarCtx.fillStyle = e.cfg.color;
      radarCtx.fill();
      radarCtx.stroke();
      radarCtx.restore();
      continue;
    }
    radarCtx.fillStyle = e.type === 'dreadnought' ? '#f43f5e' : e.type === 'gunship' ? '#facc15' : '#fb923c';
    radarCtx.beginPath();
    radarCtx.arc(ex, ey, e.type === 'dreadnought' ? 4.5 : e.type === 'gunship' ? 3.5 : 2.8, 0, Math.PI * 2);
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

function updateRivalHud(rival) {
  rivalHud.classList.toggle('hidden', !rival);
  if (!rival) return;
  const b = rival.brain;
  const hp = Math.ceil(rival.hp) + ' / ' + rival.maxHp;
  const label = rivalStatus(rival);
  if (rivalHp.textContent !== hp) {
    rivalHp.textContent = hp;
    rivalHealth.style.transform = `scaleX(${rival.hp / rival.maxHp})`;
  }
  if (rivalAction.textContent !== label) rivalAction.textContent = label;
  rivalHud.classList.toggle('enraged', b.enraged);
  const charge = rival.warningActive ? 1 - b.time / b.duration : 0;
  rivalWarning.style.transform = `scaleX(${charge})`;
}

function updateHUD() {
  updateRivalHud(combat.rival);
  hudHpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  hudHpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;

  const guard = player.guard;
  const status = guard.flash > 0 ? 'PARRY!' : guard.exhausted ? 'RELEASE G' :
    guard.active ? (guard.window > 0 ? 'PARRY WINDOW' : 'BLOCKING') : 'G · GUARD';
  if (hudGuard.textContent !== status) hudGuard.textContent = status;
  hudGuard.classList.toggle('guard-active', guard.active);
  hudGuard.classList.toggle('guard-parry', guard.flash > 0);
  hudEnergyText.textContent = `${Math.round(player.energy)}%`;
  hudEnergyBar.style.width = `${player.energy}%`;

  const meteor = player.meteor;
  const pct = Math.floor(meteor.charge / METEOR.capacity * 100);
  const label = meteor.blocked > 0 ? 'NO CLEARANCE' : meteor.phase ? meteor.phase.toUpperCase() :
    meteor.cooldown > 0 ? Math.ceil(meteor.cooldown) + 's' :
    meteor.ready ? 'READY' : pct + '%';
  if (meteorStatus.textContent !== label) meteorStatus.textContent = label;
  meteorStatus.classList.toggle('ready', meteor.ready && !meteor.blocked);
  meteorBar.style.width = pct + '%';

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
  if (!city) return;
  city.resize(window.innerWidth, window.innerHeight);
});

// Initialize Swingverse City, Physics & Armory, then start Fixed-Timestep Loop
const clock = new THREE.Clock();
let elapsed = 0;
let accumulator = 0;
let fpsFrames = 0;
let fpsTimer = 0;
let currentFps = 60;
let hitStopTimer = 0;
let boostDashWeight = 0;
let ultCamWeight = 0;
const camLagVec = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  if (!city || !player) return;
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, CHARACTER_PHYSICS_CONFIG.maxFrameDelta);
  let simDt = gameState === 'playing' ? player.guard.scaleDelta(dt) : dt;
  if (hitStopTimer > 0) {
    hitStopTimer = Math.max(0, hitStopTimer - dt);
    simDt = Math.min(simDt, dt * 0.08);
  }
  elapsed += simDt;

  fpsFrames += 1;
  fpsTimer += rawDt;
  if (fpsTimer >= 0.4) {
    currentFps = Math.round(fpsFrames / fpsTimer);
    fpsFrames = 0;
    fpsTimer = 0;
  }
  qualityGovernor.update(rawDt, gameState === 'playing');

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) waveBanner.classList.add('hidden');
  }


  city.update(simDt, elapsed, waves.coreHp / waves.coreMaxHp);
  hallOfArmor.update(simDt, elapsed, selectedId);
  vfx.update(simDt);

  const fixedDt = CHARACTER_PHYSICS_CONFIG.fixedTimestep;

  if (gameState === 'playing') {
    if (player.armorAssemblyTimer > 0) {
      player.armorAssemblyTimer = 0;
      player.stepArmorAssembly(0);
    }
    if (!player.isDying) {
      if (input.firing) {
        tryFireRepulsor();
      } else {
        getAssistedAimPoint();
      }
    }

    accumulator += simDt;
    while (accumulator >= fixedDt) {
      player.fixedStep(fixedDt, input, camera, combat.enemies);
      city.transit.roadStep(fixedDt, player.currPhysicsPos, physics);
      if (physics) {
        physics.step(fixedDt);
      }
      accumulator -= fixedDt;
    }

    processPlayerCombatEvents();

    const alpha = accumulator / fixedDt;
    player.applyInterpolation(alpha);

    combat.update(simDt, player, city.spireCenter, camera, {
      onEnemyKilled: (enemy) => waves.registerKill(enemy),
      onEnemyBroken: (_enemy, isBig) => {
        hitStopTimer = Math.max(hitStopTimer, isBig ? 0.065 : 0.032);
        player.cameraShake = Math.max(player.cameraShake, isBig ? 0.55 : 0.22);
      },
      onSpireHit: (dmg) => waves.damageCore(dmg),
    });
    waves.update(simDt, player, city.spireCenter);
    updateHUD();

    const speed = player.velocity.length();
    const speedFovRatio = Math.min(1, speed / CHARACTER_PHYSICS_CONFIG.cameraFovSpeedRef);
    const boostBonus = player.boosting ? 10.5 : 0;
    const dashBonus = player.dashFovPulse * 6.5;
    const diveBonus = !player.grounded && player.velocity.y < -18 ? Math.min(5.0, (-player.velocity.y - 18) * 0.14) : 0;
    const targetUltCam = player.unibeamAnimTimer > 0 || player.meteor.phase === 'lock' ? 1 : 0;
    ultCamWeight = THREE.MathUtils.lerp(ultCamWeight, targetUltCam, 1 - Math.exp(-9 * dt));

    const targetFov = Math.min(
      CHARACTER_PHYSICS_CONFIG.cameraFovMax + 4,
      THREE.MathUtils.lerp(58, 68, speedFovRatio) + boostBonus + dashBonus + diveBonus + ultCamWeight * 3.5
    );
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8.5 * dt));
    camera.updateProjectionMatrix();

    // Drive Swingverse radial screen-edge speed lines smoothly during supersonic boost, dives & dashes
    const wantsSpeedLines = player.boosting ? 0.96 : player.dashFovPulse > 0.25 ? 0.72 : speed > 58 ? 0.42 : 0.0;
    boostDashWeight = THREE.MathUtils.lerp(
      boostDashWeight,
      wantsSpeedLines,
      1 - Math.exp(-10 * dt)
    );
    if (city.stage?.u?.extra && city.stage?.u?.dash) {
      city.stage.u.extra.value.x = boostDashWeight > 0.02 ? 1.0 : 0.0;
      city.stage.u.dash.value.set(0.5, 0.5, 1.0, boostDashWeight);
    }

    // Smooth velocity-based camera lag behind rapid lateral/vertical movement
    const desiredLag = player.velocity.clone().multiplyScalar(-0.016);
    desiredLag.clampLength(0, 1.35);
    camLagVec.lerp(desiredLag, 1 - Math.exp(-10.5 * dt));

    const pivotPos = player.position
      .clone()
      .add(new THREE.Vector3(0, CHARACTER_PHYSICS_CONFIG.cameraPivotHeight, 0));
    const distBack = player.jetFlight
      ? CHARACTER_PHYSICS_CONFIG.cameraDistFlight
      : CHARACTER_PHYSICS_CONFIG.cameraDistGround;
    const slamWeight = player.meteor.cameraWeight;
    const viewPitch = THREE.MathUtils.lerp(player.pitch, player.meteor.cameraPitch, slamWeight);
    const camOffset = new THREE.Vector3(
      CHARACTER_PHYSICS_CONFIG.cameraSideOffset,
      CHARACTER_PHYSICS_CONFIG.cameraUpOffset + 0.55 * ultCamWeight,
      distBack + 3.5 * slamWeight + 1.85 * ultCamWeight + player.dashFovPulse * 0.75
    ).applyEuler(new THREE.Euler(viewPitch * (0.72 + 0.28 * slamWeight), player.yaw, 0, 'YXZ'));
    const rawCamPos = pivotPos.clone().add(camOffset).add(camLagVec);
    rawCamPos.y = Math.max(-21.0, rawCamPos.y);

    // Sphere-cast follow camera prevents clipping into buildings/floors/bridges
    const safeCamPos = physics
      ? physics.castCameraSphere(pivotPos, rawCamPos)
      : rawCamPos;

    if (player.cameraShake > 0) {
      const pulse = Math.sin(elapsed * 58) * 0.55 + 0.45;
      safeCamPos.addScaledVector(player.cameraShakeDir, player.cameraShake * pulse * 0.65);
      safeCamPos.x += (Math.random() - 0.5) * player.cameraShake * 0.72;
      safeCamPos.y += (Math.random() - 0.5) * player.cameraShake * 0.72;
    }

    camera.position.lerp(safeCamPos, 1 - Math.exp(-18 * dt));
    const lookTarget = pivotPos
      .clone()
      .addScaledVector(
        new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(viewPitch, player.yaw, 0, 'YXZ')),
        14
      );
    camera.lookAt(lookTarget);

    if (player.hp <= 0 && !player.isDying) {
      player.startDeathSequence();
      vfx.spawnSpark(
        player.position.clone().add(new THREE.Vector3(0, 1.35, 0)),
        '#ff6b4a',
        14
      );
    }

    if (player.isDying && player.dyingTimer <= 0 && !player.ragdollSpawned) {
      player.ragdollSpawned = true;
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
    if (gameState === 'menu') {
      player.animator.updateIdle(dt, player.parts, player.rig, player.materials);
      player.stepArmorAssembly(dt);
    }
    boostDashWeight = THREE.MathUtils.lerp(boostDashWeight, 0, 1 - Math.exp(-10 * dt));
    if (city.stage?.u?.extra && city.stage?.u?.dash) {
      city.stage.u.dash.value.set(0.5, 0.5, 1.0, boostDashWeight);
      if (boostDashWeight <= 0.02) city.stage.u.extra.value.x = 0.0;
    }
    // Hall of Armor Showroom Camera framing hero + Swingverse skyline behind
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

  const rigYaw = player.rig.rotation.y;
  const footDx = Math.cos(rigYaw) * 0.18;
  const footDz = -Math.sin(rigYaw) * 0.18;
  swingActorFeet[0].set(player.position.x - footDx, player.position.y, player.position.z - footDz);
  swingActorFeet[1].set(player.position.x + footDx, player.position.y, player.position.z + footDz);
  swingActorAction.mode = player.grounded || gameState !== 'playing' ? 'ground' : 'air';
  swingActor.root = player.rig;

  city.transit.update(simDt, player.position, gameState === 'playing' || hasActiveRun);
  const slam = player.meteor;
  const showLock = gameState === 'playing' && (slam.phase === 'lock' || slam.phase === 'dive');
  vfx.showSlamTarget(showLock ? slam.target : null, player.armor.colors.glow,
    slam.phase === 'lock' ? slam.remaining / METEOR.lockTime : 0);
  city.render(elapsed, dt, player.position, swingActor);
}

async function boot() {
  btnLaunch.disabled = true;
  btnLaunch.textContent = 'LOADING CITY...';
  showBanner('LOADING SUNSET CITY', 'BUILDING SWINGVERSE WORLD');
  city = await createSwingverseWorld(canvas, (frac) => {
    waveBannerTitle.textContent = `BUILDING CITY ${Math.round(frac * 100)}%`;
  });
  bannerTimer = 0.8;

  renderer = city.renderer;
  scene = city.scene;
  camera = city.camera;
  if (hudQualityBtn) {
    hudQualityBtn.textContent = QUALITY_PRESETS[city.getQualityKey()]?.label ?? 'HIGH';
  }

  hallOfArmor = buildHallOfArmor(scene, city.spawnPad);
  city.transit = await createTransit(scene,camera,sound)
  const density=document.getElementById('traffic-density')
  try {
    const saved=localStorage.getItem('arc-density')
    if(['0','1','2'].includes(saved))density.value=saved
  } catch(error){console.warn('Cannot read traffic preference',error)}
  city.transit.setDensity(Number(density.value), savedFlightPos)
  density.addEventListener('change',()=>{
    city.transit.setDensity(Number(density.value), savedFlightPos)
    try {localStorage.setItem('arc-density',density.value)}
    catch(error){console.warn('Cannot save traffic preference',error)}
  })
  vfx = new VFXManager(scene);
  vfx.onStreetIncident=city.transit.alarm;
  player = new IronManPlayer(scene, vfx, sound);
  combat = new CombatManager(scene, vfx, sound, null, player.meteor);
  waves.combat = combat;

  try {
    physics = await PhysicsWorld.create(city, hallOfArmor, scene, vfx, sound);
    player.initPhysics(physics, city.spawnPad);
    combat.physics = physics;
  } catch (err) {
    console.warn('Rapier3D init failed, using fallback collision solver:', err);
  }
  selectArmorById(selectedId, false);
  player.reset(city.spawnPad);
  menuBestScore.textContent = waves.bestScore.toLocaleString();
  menuBestWave.textContent = String(waves.bestWave);
  btnLaunch.disabled = false;
  btnLaunch.textContent = 'LAUNCH FLIGHT';
  animate();
}

boot().catch((err) => {
  console.error('Failed to boot Swingverse stage:', err);
});
