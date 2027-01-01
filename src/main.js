import { landingLeaves } from './arcCity/leaves.js';
import { explorationKey, startOpening } from './portfolio/explore.js';
import { boostPulse } from './game/flightFlow.js';
import { finisherTarget } from './game/botFinisher.js';
import { resolveAirStrike } from './game/aerialCombo.js';
import { meleeInput } from './game/melee.js';
import { createHangar, powerDetails } from './game/hangar.js';
import { frameFlight } from './game/flightCamera.js';
import { rivalStatus } from './game/obsidian.js';
import { RivalScenes } from './game/rivalScenes.js';
import { resolvePower } from './game/powerCombat.js';
import { SUIT_POWERS, powerKey, COMBAT, METEOR, WEAPON_MODES, SCENES } from './game/combatConfig.js';
import {createTransit} from './arcCity/transit.js';
import { createControls, createHintTimer } from './game/controls.js';
import { MultiverseController } from './game/multiverse.js';
import { DestructibleManager } from './game/destructibles.js';
import * as THREE from 'three';
import './style.css';
import {
  ARMOR_PRESETS, SAMURAI_PRESETS,
  cloneArmor,
  loadCustomArmors,
  saveCustomArmors,
  loadSelectedArmorId,
  saveSelectedArmorId,
} from './game/armors.js';
import { createArcWorld } from './game/arcWorld.js';
import {
  QUALITY_PRESETS,
  QUALITY_ORDER,
  AutoQualityGovernor,
  getInitialQualityKey,
} from './game/qualitySettings.js';
import { loadVanguard } from './game/vanguard.js';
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
const hints = createHintTimer(hud);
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
const powerHud = document.getElementById('power-hud');
const powerStatus = document.getElementById('power-status');
const powerIcon = document.getElementById('power-icon');
const powerName = document.getElementById('power-name');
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
const cdSingularity = document.getElementById('cd-singularity');
const hudThemePill = document.getElementById('hud-theme-pill');
const hudDamagedPill = document.getElementById('hud-damaged-pill');
const styleFeedEl = document.getElementById('style-feed');
const reticleChargeArc = document.getElementById('reticle-charge-arc');
const airCue = document.getElementById('air-cue');
const reticleModeTag = document.getElementById('reticle-mode-tag');
const skydomeHud = document.getElementById('skydome-hud');
const skydomeLocksEl = document.getElementById('skydome-locks');
const weaponWheelOverlay = document.getElementById('weapon-wheel-overlay');
const wheelSlicesEl = document.getElementById('wheel-slices');
const wheelActiveName = document.getElementById('wheel-active-name');
const wheelActiveSub = document.getElementById('wheel-active-sub');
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

// Arc City Stage, Scene, Camera & Game Systems (initialized async in boot())
let renderer = null;
let scene = null;
let camera = null;
let city = null;
let hallOfArmor = null;
let hangar;
let vfx = null;
let player = null;
let combat = null;
let scenes = null;
let savedCurtain = false;
const app = document.getElementById('app');
const sceneOverlay = document.getElementById('rival-scene');
const clashText = document.getElementById('clash-text');
const clashCount = document.getElementById('clash-count');
const clashClock = document.getElementById('clash-clock');
const clashFill = document.getElementById('clash-fill');
let physics = null;
let multiverse = null;
let destructibles = null;

// Radial Weapon Wheel (Hold Tab -> 0.2x Slow-Mo), Sky-Dome Multi-Lock & Style Telemetry State
let activeWeaponMode = 'repulsor';
let hoveredWheelMode = 'repulsor';
let tabHeld = false;
let tabDownAt = 0;
let weaponWheelOpen = false;
let eHeld = false;
let eDownAt = 0;
let skyDomeHolding = false;
let swingChainCount = 0;
let swingChainTimer = 0;
let supersonicAnnounced = false;
let chargeFlashTimer = 0;
let pendingLmbBuffer = false;
let queuedMelee = null;
let skyDomeTargets = [];
let nextScan = 0;
const skyDomeLockPool = [];
const _tmpLockToE = new THREE.Vector3();
const _tmpLockProj = new THREE.Vector3();

function pushStylePopup(text, color = '#5ce1ff') {
  if (!styleFeedEl) return;
  const el = document.createElement('div');
  el.className = 'style-popup';
  el.textContent = text;
  el.style.borderRightColor = color;
  el.style.color = '#f0f9ff';
  styleFeedEl.prepend(el);
  while (styleFeedEl.children.length > 4) {
    styleFeedEl.lastElementChild?.remove();
  }
  setTimeout(() => {
    el.remove();
  }, 2600);
}

function setWeaponMode(modeKey, announce = true) {
  const found = WEAPON_MODES.find((m) => m.key === modeKey) || WEAPON_MODES[0];
  activeWeaponMode = found.key;
  hoveredWheelMode = found.key;
  if (reticleModeTag) {
    reticleModeTag.textContent = found.label;
    reticleModeTag.style.color = found.color;
  }
  if (announce) {
    pushStylePopup(`MODE: ${found.label}`, found.color);
    sound.playEquip();
  }
  wheelSlicesEl?.querySelectorAll('.wheel-slice').forEach((node) => {
    node.classList.toggle('active', node.dataset.mode === found.key);
  });
}

function initWeaponWheel() {
  if (!wheelSlicesEl) return;
  wheelSlicesEl.innerHTML = '';
  weaponWheelOverlay?.addEventListener('mousedown', (ev) => {
    if (ev.target === weaponWheelOverlay || ev.target.classList.contains('weapon-wheel-ring')) {
      pendingLmbBuffer = ev.button === 0 && ev.target === weaponWheelOverlay;
      closeWeaponWheel(true);
    }
  });
  const cx = 195;
  const cy = 195;
  const rad = 132;
  WEAPON_MODES.forEach((m, idx) => {
    const angle = -Math.PI / 2 + (idx / WEAPON_MODES.length) * Math.PI * 2;
    const x = cx + Math.cos(angle) * rad;
    const y = cy + Math.sin(angle) * rad;
    const slice = document.createElement('div');
    slice.className = `wheel-slice${m.key === activeWeaponMode ? ' active' : ''}`;
    slice.dataset.mode = m.key;
    slice.style.left = `${x}px`;
    slice.style.top = `${y}px`;
    slice.style.setProperty('--slice-color', m.color);
    slice.innerHTML = `<div class="w-key">[${m.keyHint}]</div><div class="w-name">${m.label}</div>`;
    slice.addEventListener('mouseenter', () => {
      hoveredWheelMode = m.key;
      if (wheelActiveName) wheelActiveName.textContent = m.label;
      if (wheelActiveSub) wheelActiveSub.textContent = m.sub;
      wheelSlicesEl.querySelectorAll('.wheel-slice').forEach((n) => n.classList.toggle('active', n === slice));
    });
    slice.addEventListener('click', (ev) => {
      ev.stopPropagation();
      setWeaponMode(m.key, true);
      closeWeaponWheel(true);
    });
    wheelSlicesEl.appendChild(slice);
  });
}
initWeaponWheel();

function openWeaponWheel() {
  if (weaponWheelOpen || gameState !== 'playing') return;
  weaponWheelOpen = player.weaponWheelOpen = true;
  input.firing = eHeld = false;
  cancelSkyDomeLocks();
  hoveredWheelMode = activeWeaponMode;
  const cur = WEAPON_MODES.find((m) => m.key === activeWeaponMode) || WEAPON_MODES[0];
  if (wheelActiveName) wheelActiveName.textContent = cur.label;
  if (wheelActiveSub) wheelActiveSub.textContent = cur.sub;
  weaponWheelOverlay?.classList.remove('hidden');
  document.exitPointerLock?.();
}

function closeWeaponWheel(relock = true) {
  tabHeld = false;
  if (!weaponWheelOpen) return;
  weaponWheelOpen = player.weaponWheelOpen = false;
  if (queuedMelee) {
    player.triggerMelee(queuedMelee, getNearestMeleeTarget());
    queuedMelee = null;
  }
  weaponWheelOverlay?.classList.add('hidden');
  if (hoveredWheelMode !== activeWeaponMode) {
    setWeaponMode(hoveredWheelMode, true);
  }
  if (relock && gameState === 'playing') {
    tryRequestPointerLock();
  }
  if (pendingLmbBuffer) {
    pendingLmbBuffer = false;
    fireActiveWeaponMode();
  }
}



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

const profile = document.getElementById('profile');
const guide = document.getElementById('flight-guide');
let exploring = false;
let advanceOpening;
let guidedTour;
let headquarters;
// Game State: 'opening' | 'menu' | 'playing' | 'gameover'
let gameState = 'menu';
let hasActiveRun = false;
let savedFlightPos = null;

// Armory Management
let customArmors = loadCustomArmors();
let selectedId = loadSelectedArmorId();
let workingArmor = null;

function getAllArmors() {
  return [...ARMOR_PRESETS, ...SAMURAI_PRESETS, ...customArmors];
}

function selectArmorById(id, playAssembly = true) {
  const all = getAllArmors();
  const found = all.find((a) => a.id === id) || ARMOR_PRESETS[0];
  selectedId = found.id;
  saveSelectedArmorId(selectedId);
  workingArmor = cloneArmor(found);
  syncArmorUI();
  player.applyArmor(workingArmor, false, playAssembly);
  if (gameState === 'menu') hangar.select(playAssembly);
  hallOfArmor.displayArmor(workingArmor);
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
  const power = powerDetails(workingArmor);
  const title = workingArmor.id.startsWith('custom-') ? workingArmor.name : workingArmor.name.replace(/^MK-[IVX]+ /, '');
  document.getElementById('suit-name').textContent = title;
  document.getElementById('suit-role').textContent = workingArmor.role;
  document.getElementById('power-detail').hidden = !power;
  powerHud.classList.toggle('hidden', !power);
  if (power) {
    powerName.textContent = power.name.toUpperCase();
    powerIcon.setAttribute('d', power.icon);
    document.getElementById('hangar-icon').setAttribute('d', power.icon);
    document.getElementById('hangar-power').textContent = power.name;
    document.getElementById('hangar-description').textContent = power.description;
    document.getElementById('hangar-timing').textContent = power.charge + 's charge   ·   ' + power.cooldown + 's cooldown';
  }

  const s = workingArmor.stats;
  armorStatsEl.innerHTML = `
    <div class="stat-box"><span>INTEGRITY</span><strong>${s.maxHp}</strong></div>
    <div class="stat-box"><span>BOOST</span><strong>${s.boostSpeed} m/s</strong></div>
    <div class="stat-box"><span>REPULSOR</span><strong>${s.damage}</strong></div>
    <div class="stat-box"><span>UNIBEAM</span><strong>${s.unibeamDamage}</strong></div>
    <div class="stat-box"><span>MISSILES</span><strong>x${s.missiles}</strong></div>
    <div class="stat-box"><span>ARC REGEN</span><strong>${s.energyRegen}/s</strong></div>
  `;

  renderArmorCards();
}

function renderArmorCards() {
  const all = getAllArmors();
  armorPresetsEl.replaceChildren();
  document.getElementById('suit-count').textContent = String(all.length).padStart(2, '0');
  for (const armor of all) {
    const isCustom = armor.id.startsWith('custom-');
    const row = document.createElement('div');
    row.className = 'armor-row';
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'armor-card';
    card.setAttribute('aria-pressed', String(armor.id === selectedId));
    card.innerHTML = '<span class="swatch"></span><span class="card-text"><span class="armor-card-name"></span><span class="armor-card-role"></span></span>';
    card.querySelector('.swatch').style.background = `linear-gradient(135deg, ${armor.colors.primary} 55%, ${armor.colors.secondary} 55%)`;
    card.querySelector('.armor-card-name').textContent = armor.name;
    row.appendChild(card);
    const power = SUIT_POWERS[powerKey(armor)];
    card.querySelector('.armor-card-role').textContent = power ? power.name : armor.role ?? '';
    card.title = armor.role ?? '';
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
      row.appendChild(del);
    }

    armorPresetsEl.appendChild(row);
  }
  if (gameState === 'menu') {
    armorPresetsEl.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function onLiveColorChange() {
  if (!workingArmor) return;
  workingArmor.colors.primary = pickPrimary.value;
  workingArmor.colors.secondary = pickSecondary.value;
  workingArmor.colors.accent = pickAccent.value;
  workingArmor.colors.glow = pickGlow.value;
  player.applyArmor(workingArmor);
  hallOfArmor.displayArmor(workingArmor);
}

pickPrimary.addEventListener('input', onLiveColorChange);
pickSecondary.addEventListener('input', onLiveColorChange);
pickAccent.addEventListener('input', onLiveColorChange);
pickGlow.addEventListener('input', onLiveColorChange);

btnResetArmor.addEventListener('click', () => {
  if (!workingArmor) return;
  selectArmorById(selectedId);
});

btnSaveCustom.addEventListener('click', () => {
  if (!workingArmor) return;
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
  if (scenes) scenes.pending = null;
  player?.guard.release();
  player?.grip.drop();
  tabHeld = false;
  eHeld = pendingLmbBuffer = false;
  queuedMelee = null;
  if (player) player.weaponWheelOpen = false;
  cancelSkyDomeLocks();
  weaponWheelOverlay?.classList.add('hidden');
  weaponWheelOpen = false;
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

function setStatePlaying(startFresh = false, automatic = false) {
  if (!city || !player || !combat || !vfx || btnLaunch.disabled) return;
  hangar.hide();
  city.stage.cut?.();
  if (!automatic) sound.ensureContext();
  if (startFresh || !hasActiveRun) {
    hints.show();
    hitStopTimer = landingFreeze = 0;
    swingChainCount = 0;
    swingChainTimer = chargeFlashTimer = 0;
    supersonicAnnounced = false;
    app.classList.remove('in-scene');
    combat.clear();
    vfx.clear();
    multiverse?.reset();
    styleFeedEl?.replaceChildren();
    destructibles?.rebuildAll();
    player.reset(hallOfArmor.launchPoint);
    if (!exploring) waves.reset(city.spireCenter);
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
  hud.classList.toggle('hidden', exploring);
  reticle.classList.toggle('hidden', exploring);
  guide.hidden = !exploring;
  btnLaunch.textContent = 'RESUME FLIGHT';
  btnRestart.classList.remove('hidden');
  if (!automatic) tryRequestPointerLock();
}

function openArmoryMenu(standOnPad = true) {
  if (!city || !player || !hallOfArmor) return;
  if (gameState === 'playing' && standOnPad) {
    savedFlightPos = player.position.clone();
    player.cancelOverload();
    player.powers.cancel(player);
    player.teleportTo(city.spawnPad);
    player.rig.rotation.set(0, 0, 0);
  }
  resetInput();
  gameState = 'menu';
  guide.hidden = true;
  document.exitPointerLock?.();
  sound.setThrusterLevel(0, false);
  hud.classList.add('hidden');
  reticle.classList.add('hidden');
  armoryBayPrompt.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  hangar.show();
  city.stage.cut?.();
  renderArmorCards();
  menuBestScore.textContent = waves.bestScore.toLocaleString();
  menuBestWave.textContent = String(waves.bestWave);
  hallOfArmor.triggerSwapPulse(workingArmor.colors.glow);
}

function triggerGameOver(reason) {
  resetInput();
  multiverse?.reset();
  styleFeedEl?.replaceChildren();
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

function triggerMultiverseShiftManual() {
  if (!multiverse || !player || gameState !== 'playing') return;
  const res = multiverse.triggerShift(player.position, null, 'manual');
  if (res) {
    player.triggerMultiversePose();
    pushStylePopup(`MULTIVERSE: ${res.theme.label}`, res.theme.curtainColor);
    sound.playEquip();
  }
}

function cycleSuitLive() {
  if (!player || player.isDying || gameState !== 'playing') return;
  const all = getAllArmors();
  if (all.length === 0) return;
  const idx = Math.max(0, all.findIndex((a) => a.id === selectedId));
  const next = all[(idx + 1) % all.length];
  selectArmorById(next.id, false);
  player.triggerVisorDrop();
  sound.playEquip();
  vfx.spawnRing(player.position.clone().add(new THREE.Vector3(0, 1.4, 0)), next.colors.glow, 4.8, 0.28);
  pushStylePopup(`VISOR LOCKED · ${next.name}`, player.vfxProfile?.blastColor || next.colors.glow);
}

function rebuildCityPropsManual() {
  if (!destructibles || gameState !== 'playing') return;
  const restored = destructibles.rebuildAll(
    vfx,
    sound,
    (liftY) => {
      if (player.currPhysicsPos.y < liftY) {
        player.currPhysicsPos.y = liftY;
        player.velocity.y = Math.max(player.velocity.y, 4.5);
        player.physics?.setPlayerFeetPosition(player.currPhysicsPos);
      }
    },
    player.currPhysicsPos
  );
  if (restored > 0) {
    pushStylePopup(`NANOTECH REBUILD x${restored}`, '#5ce1ff');
    vfx.spawnAnamorphicFlare(player.position.clone().add(new THREE.Vector3(0, 1.6, 0)), '#5ce1ff', 10, 0.25);
  } else {
    pushStylePopup('CITY STRUCTURES INTACT', '#7dd3fc');
  }
}

function getSkyDomeLockedTargets() {
  if (!combat || !camera) return [];
  const camDir = player.getAimDirection(camera);
  const scored = [];
  for (const e of combat.enemies) {
    if (e.hp <= 0) continue;
    _tmpLockToE.subVectors(e.mesh.position, camera.position);
    const dist = _tmpLockToE.length();
    if (dist > 340 || dist < 0.01) continue;
    const dot = _tmpLockToE.divideScalar(dist).dot(camDir);
    _tmpLockProj.copy(e.mesh.position).project(camera);
    if (Math.abs(_tmpLockProj.z) <= 1 && Math.abs(_tmpLockProj.x) <= 1 && Math.abs(_tmpLockProj.y) <= 1) {
      scored.push({ e, score: dot * 40 - dist * 0.08 });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 8).map((s) => s.e);
}

function cancelSkyDomeLocks() {
  skyDomeHolding = false;
  skyDomeTargets = [];
  nextScan = 0;
  if (player) player.skyDomeLockActive = false;
  vfx?.setSkyDomeLock?.(false);
  skydomeHud?.classList.add('hidden');
}

function releaseSkyDomeBarrage() {
  const targets = skyDomeTargets.filter((e) => e.hp > 0);
  cancelSkyDomeLocks();
  if (gameState === 'playing' && !weaponWheelOpen) player?.triggerMissiles(targets);
}

function updateSkyDomeLocks(rawDt) {
  const canLock =
    player && !player.isDying && player.missileCooldown <= 0 && !player.guard.active && !player.meteor.phase;
  const wantsLock =
    gameState === 'playing' &&
    canLock &&
    !weaponWheelOpen &&
    ((eHeld && performance.now() - eDownAt >= 150) ||
      (input.firing && activeWeaponMode === 'missile'));
  if (!wantsLock) {
    if (skyDomeHolding) cancelSkyDomeLocks();
    return;
  }

  skyDomeHolding = player.skyDomeLockActive = true;
  vfx?.setSkyDomeLock?.(true, player.position, '#5ce1ff', rawDt);
  skydomeHud?.classList.remove('hidden');
  nextScan -= rawDt;
  if (nextScan <= 0) {
    skyDomeTargets = getSkyDomeLockedTargets();
    nextScan = 0.075;
  }
  if (skydomeLocksEl && camera) {
    const targets = skyDomeTargets;
    const w = window.innerWidth;
    const h = window.innerHeight;
    let poolIdx = 0;
    for (const e of targets) {
      _tmpLockProj.copy(e.mesh.position).project(camera);
      if (e.hp <= 0 || Math.abs(_tmpLockProj.z) > 1) continue;
      let node = skyDomeLockPool[poolIdx];
      if (!node) {
        node = document.createElement('div');
        node.className = 'skydome-lock-tri';
        skydomeLocksEl.appendChild(node);
        skyDomeLockPool.push(node);
      }
      node.style.display = 'block';
      node.style.left = `${(_tmpLockProj.x * 0.5 + 0.5) * w}px`;
      node.style.top = `${(-_tmpLockProj.y * 0.5 + 0.5) * h}px`;
      poolIdx++;
    }
    for (let i = poolIdx; i < skyDomeLockPool.length; i++) {
      skyDomeLockPool[i].style.display = 'none';
    }
  }
}

function fireActiveWeaponMode() {
  if (!player || !player.armor || player.isDying) return;
  if (activeWeaponMode === 'repulsor') tryFireRepulsor();
  else if (activeWeaponMode === 'blade') player.triggerMelee(input, getNearestMeleeTarget());
  else if (activeWeaponMode === 'singularity') player.triggerSingularity(camera);
  else if (activeWeaponMode === 'unibeam') tryFireUnibeam();
  // 'missile' handles Hold-LMB Sky-Dome lock & release directly
}

function suspendFlight() {
  resetInput();
  document.exitPointerLock?.();
  sound.setThrusterLevel(0, false);
}

function readPortfolio() {
  suspendFlight();
  if (!profile.open) profile.showModal();
}
guide.querySelector('[data-profile]').addEventListener('click', readPortfolio);

window.addEventListener('keydown', (e) => {
  if (profile.open || headquarters?.aura.active) return;
  if (exploring && e.key==='/' && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey &&
      !e.target.matches?.('input,textarea,select')) {
    const launcher = document.querySelector('dialog[open] .ask-aura, #flight-guide:not([hidden]) .ask-aura');
    if (launcher) {
      e.preventDefault();
      launcher.click();
      return;
    }
  }
  if (headquarters?.active || gameState === 'opening') return;
  if (exploring && gameState === 'playing' && e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
    headquarters.cycleRoute();
    return;
  }
  if (exploring && gameState === 'playing' && e.code === 'KeyE' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
    headquarters.open();
    return;
  }
  if (exploring && gameState === 'playing' && e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
    readPortfolio();
    return;
  }
  if (scenes?.active) {
    if (['Enter', 'NumpadEnter', 'Tab', 'Space', 'KeyV'].includes(e.code)) e.preventDefault();
    scenes.key(e.code, e.repeat);
    return;
  }
  if (e.code === 'Tab') {
    if (gameState === 'menu' && document.getElementById('hangar-help').open) return;
    if (exploring && gameState === 'playing') {
      e.preventDefault();
      if (!e.repeat) openArmoryMenu(true);
      return;
    }
    e.preventDefault();
    if (e.repeat) return;
    if (gameState === 'menu') {
      setStatePlaying(false);
      return;
    }
    if (gameState === 'playing' && !player?.isDying) {
      tabHeld = true;
      tabDownAt = performance.now();
    }
    return;
  }
  if (gameState !== 'playing') return;

  if (weaponWheelOpen && e.code === 'KeyV') {
    if (!e.repeat) queuedMelee = meleeInput(input);
    return;
  }
  if (weaponWheelOpen && e.code === 'KeyE') return;
  if (weaponWheelOpen && ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
    const idx = Number(e.code.slice(5)) - 1;
    if (WEAPON_MODES[idx]) {
      setWeaponMode(WEAPON_MODES[idx].key, true);
      closeWeaponWheel(true);
    }
    return;
  }

  if (e.code==='BracketRight' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const name=city.weather.next();
    if(!exploring) showBanner('WEATHER',name.toUpperCase());
    return;
  }
  if (e.code==='BracketLeft' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const enabled=city.weather.toggleAudio(sound);
    if(!exploring) showBanner('CITY SOUND', enabled?'ON':'OFF');
    return;
  }
  if (controls.key(e.code, true)) {
    if (e.code === 'Space' && !e.repeat) player.onSpacePressed();
    return;
  }
  if (exploring && !explorationKey(e.code)) return;
  switch (e.code) {
    case 'KeyH':
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) hints.show();
      break;
    case 'KeyF':
      if (!e.repeat) player.toggleJetFlight();
      break;
    case 'KeyN':
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !weaponWheelOpen) {
        const stance = player.sword.cycle(player);
        if (stance) pushStylePopup(stance.toUpperCase() + ' STANCE', '#ffcf57');
      }
      break;
    case 'KeyY':
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !weaponWheelOpen) scenes.requestFinish();
      break;
    case 'KeyJ':
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !weaponWheelOpen) {
        if (!player.grip.start(player, combat, camera)) {
          pushStylePopup(player.grip.cooldown > 0 ? 'GRIP RECHARGING' : 'GRIP UNAVAILABLE');
        }
      }
      break;
    case 'KeyG':
      if (!e.repeat) player.guard.press(player);
      break;
    case 'KeyZ':
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !weaponWheelOpen) player.powers.start(player);
      break;
    case 'KeyX':
      if (!e.repeat) player.meteor.start(player);
      break;
    case 'KeyT':
      if (!e.repeat) triggerMultiverseShiftManual();
      break;
    case 'KeyU':
      if (!e.repeat) cycleSuitLive();
      break;
    case 'KeyL':
      if (!e.repeat) rebuildCityPropsManual();
      break;
    case 'KeyK':
      if (!e.repeat) player.triggerSingularity(camera);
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
      if (!e.repeat && e.shiftKey && !player.grounded && !weaponWheelOpen) {
        player.triggerMelee({ down: true });
        break;
      }
      if (!e.repeat) {
        eHeld = true;
        eDownAt = performance.now();
      }
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (e) => {
  if (profile.open || headquarters?.aura.active || headquarters?.active || scenes?.active || gameState === 'opening') return;
  if (e.code === 'Tab') {
    e.preventDefault();
    if (tabHeld) {
      tabHeld = false;
      if (weaponWheelOpen) {
        closeWeaponWheel(true);
      } else if (gameState === 'playing' && performance.now() - tabDownAt < 145) {
        openArmoryMenu(true);
      }
    }
    return;
  }
  if (e.code === 'KeyE') {
    if (!eHeld) return;
    const heldMs = performance.now() - eDownAt;
    eHeld = false;
    if (skyDomeHolding) {
      releaseSkyDomeBarrage();
    } else if (gameState === 'playing' && heldMs < 150) {
      tryFireMissiles();
    }
  }
  if (e.code === 'KeyJ' && gameState === 'playing' && player.grip.target && !scenes.pending) {
    player.grip.release(getAssistedAimPoint());
  }
  if (e.code === 'KeyG') player?.guard.liftKey();
  controls.key(e.code, false);
});

canvas.addEventListener('mousedown', (e) => {
  if (scenes?.active) return;
  if (gameState !== 'playing') return;
  sound.ensureContext();
  if (weaponWheelOpen) {
    if (e.button === 0) pendingLmbBuffer = true;
    closeWeaponWheel(true);
    return;
  }
  if (document.pointerLockElement !== canvas) {
    tryRequestPointerLock();
  }
  if (exploring) return;
  if (e.button === 0) {
    input.firing = true;
    if (activeWeaponMode === 'blade' || activeWeaponMode === 'singularity' || activeWeaponMode === 'unibeam') {
      fireActiveWeaponMode();
    }
  }
  if (e.button === 2) tryFireUnibeam();
});

window.addEventListener('mouseup', (e) => {
  if (scenes?.active) return;
  if (e.button === 0) {
    input.firing = false;
    if (skyDomeHolding && !eHeld) {
      releaseSkyDomeBarrage();
    }
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (profile.open || headquarters?.aura.active || headquarters?.active || scenes?.active) return;
  if (gameState !== 'playing') return;
  if (weaponWheelOpen) return;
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
  if (!locked) {
    input.firing = false;
    player?.grip.drop();
  }
});

function getAssistedAimPoint() {
  const camOrigin = camera.position.clone();
  const camDir = player.getAimDirection(camera);
  let bestEnemy = null;
  let bestScore = 0.965;

  for (const e of combat.enemies) {
    if (e.hp <= 0 || e.grippedBy) continue;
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
    if (e.hp <= 0) continue;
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
  const muzzle = player.getMuzzleWorldPos(false, true);
  const palm = (player.alternateHand ? player.parts.armL : player.parts.armR).palmGlow;
  const aimPoint = getAssistedAimPoint();
  const dir = aimPoint.sub(muzzle).normalize();
  const chainBoost = player.consumeBoostStrikeCharge();
  const col = player.vfxProfile?.blastColor || player.armor.colors.glow;
  const dmg = chainBoost ? Math.round(player.armor.stats.damage * COMBAT.boostShotMultiplier) : player.armor.stats.damage;
  combat.fireRepulsor(muzzle, dir, col, dmg, chainBoost, palm);
  player.triggerCameraShake(0.105, dir);
}

function recordStyleHit(color) {
  chargeFlashTimer = 0.24;
  reticleChargeArc?.classList.add('flash');
  swingChainCount++;
  swingChainTimer = 3.2;
  pushStylePopup(swingChainCount > 1 ? 'SWING CHAIN x' + swingChainCount : 'BOOST STRIKE!', color);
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

  const suitFxColor = player.vfxProfile?.blastColor || player.armor.colors.glow;

  for (const ev of events) {
    if (ev.hitstop) landingFreeze = Math.max(landingFreeze, ev.hitstop);
    if (ev.type === 'meteor') {
      combat.startShockwave(ev.origin, suitFxColor);
      vfx.spawnShockwaveDome(ev.origin, suitFxColor, 16.5, 0.54);
      vfx.spawnAnamorphicFlare(ev.origin.clone().add(new THREE.Vector3(0, 1.0, 0)), suitFxColor, 16.0, 0.28, camera.position);
      destructibles?.shatterAt?.(ev.origin, 22, new THREE.Vector3(0, 1, 0), vfx, sound);
      landingFreeze = 0.085;
    } else if (ev.type === 'hero_landing') {
      destructibles?.shatterAt?.(ev.origin, 14, new THREE.Vector3(0, 1, 0), vfx, sound);
      pushStylePopup('SUPERHERO SLAM', suitFxColor);
    } else if (ev.type === 'medium_landing') {
      pushStylePopup(ev.mode === 'slide' ? 'HEEL-SPARK SLIDE' : 'MOMENTUM ROLL', '#7dd3fc');
    } else if (ev.type === 'singularity') {
      vfx.spawnSingularity(ev.origin, ev.dir, ev.color, (detPos, rad) => {
        destructibles?.shatterAt?.(detPos, rad * 0.72, null, vfx, sound);
        player.triggerCameraShake(0.65, new THREE.Vector3(0, -1, 0));
        hitStopTimer = Math.max(hitStopTimer, 0.068);
      });
      pushStylePopup('SINGULARITY VORTEX', ev.color);
    } else if (ev.type === 'suitPower') {
      const count = resolvePower(combat, player, ev);
      if (!ev.beat) pushStylePopup(SUIT_POWERS[ev.key].name.toUpperCase() + (count > 1 ? ' x' + count : ''), ev.color);
    } else if (ev.type === 'overload') {
      const dir = getAssistedAimPoint().sub(ev.muzzle).normalize();
      const count = combat.fireOverload(ev.muzzle, dir, player.armor.colors.glow);
      if (count > 1) pushStylePopup('OVERLOAD x' + count, player.armor.colors.glow);
    } else if (ev.type === 'unibeam') {
      const aimPoint = getAssistedAimPoint();
      const dir = aimPoint.sub(ev.muzzle).normalize();
      const hits = combat.fireUnibeam(
        ev.muzzle,
        dir,
        suitFxColor,
        player.armor.stats.unibeamDamage
      );
      vfx.spawnAnamorphicFlare(ev.muzzle, suitFxColor, 3.2, 0.13, camera.position);
      if (hits > 0) hitStopTimer = Math.max(hitStopTimer, 0.065);
    } else if (ev.type === 'missiles') {
      const dir = player.getAimDirection(camera);
      combat.fireMissileSalvo(
        ev.origins,
        dir,
        Math.max(player.armor.stats.missiles, ev.targets?.length || 0),
        suitFxColor,
        Math.round(player.armor.stats.damage * COMBAT.missileMultiplier),
        ev.targets,
        Boolean(ev.targets)
      );
      if (ev.targets) pushStylePopup('SKY-DOME BARRAGE · ' + ev.targets.length + ' LOCKED', '#5ce1ff');
    } else if (ev.type.startsWith('melee_')) {
      const aimFwd = ev.forward ?? new THREE.Vector3(-Math.sin(player.facingYaw), 0, -Math.cos(player.facingYaw));
      const isSlam = ev.type === 'melee_slam';
      const isSpin = ev.type === 'melee_spin';
      const isHeavy = ev.type === 'melee_heavy' || isSpin || isSlam;
      const isKick = ev.type === 'melee_kick';
      const chainBonus = player.consumeBoostStrikeCharge();
      const baseDmg = COMBAT.melee[ev.type.slice(6)].damage;
      const dmg = chainBonus ? Math.round(baseDmg * COMBAT.boostMeleeMultiplier) : baseDmg;
      const bladeCol = ev.weapon ? player.armor.colors.glow : player.vfxProfile?.bladeColor || suitFxColor;
      if (ev.weapon) sound.playWeapon(ev.weapon);
      else if (ev.cut) sound.playSword();
      else sound.playMelee(isHeavy);
      const range = isSlam ? 2.0 : isKick ? 7.2 : isSpin ? 6.8 : 5.8;
      const radius = isSlam ? 13.0 : isSpin ? 8.2 : isHeavy ? 6.2 : 5.0;
      const knock = isSlam ? 56 : isSpin ? 52 : isHeavy ? 48 : isKick ? 42 : 26;
      const strikeDir = isKick && !ev.air ? player.getAimDirection(camera) : aimFwd;
      const vfxPos = ev.limbPos || ev.origin.clone().addScaledVector(strikeDir, 1.3);

      if (!isSlam) {
        vfx.spawnMuzzleFlash(vfxPos, bladeCol, isHeavy || isKick ? 1.3 : 0.85);
        vfx.spawnRing(
          vfxPos,
          bladeCol,
          isHeavy || isKick ? 4.4 : 2.6,
          0.22,
          vfxPos.clone().add(strikeDir)
        );
      }

      if (isHeavy || isSlam) {
        destructibles?.shatterAt?.(ev.origin, isSlam ? 16 : 9, strikeDir, vfx, sound);
      }

      const hitCount = ev.air
        ? resolveAirStrike(combat, player, ev, dmg, bladeCol)
        : combat.performMeleeStrike(ev.origin, strikeDir, range, radius, dmg, knock, bladeCol, camera, ev.cut).hitCount;
      if (hitCount > 0) {
        if (ev.cut?.delayed && !ev.cut.sheathed) {
          if (chainBonus) recordStyleHit(bladeCol);
          continue;
        }
        hitStopTimer = Math.max(hitStopTimer, isHeavy || isKick ? 0.068 : 0.042);
        player.triggerCameraShake(isHeavy || isKick ? 0.56 : 0.3, strikeDir);
        sound.playExplosion(isSlam || isHeavy);
        if (ev.label) pushStylePopup(ev.label, bladeCol);
        if (chainBonus) recordStyleHit(bladeCol);
      } else if (!isSlam) {
        vfx.spawnSpark(vfxPos, bladeCol, isHeavy ? 9 : 5);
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

  // Sunset bearing tick toward Arc City sun direction (.26, -.94)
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

function updateCooldown(fill, remaining, duration) {
  fill.parentElement.classList.toggle('cooling', remaining > 0);
  fill.style.width = ((1 - remaining / duration) * 100) + '%';
}

function updateHUD() {
  const chain = player.airCombo;
  const ready = finisherTarget(combat, player, camera);
  const cue = ready ? 'Y · FINISH ' + ready.cfg.name.toUpperCase()
    : player.grip.target ? (player.grip.released ? 'THROW' : 'RELEASE J · THROW')
    : chain?.connected && chain.target.hp > 0 && chain.target.airMotion && !player.meleeBufferedInput
    ? (chain.mode === 'launch' ? 'V · CHASE' : 'V · AXE KICK') : '';
  if (airCue.textContent !== cue) airCue.textContent = cue;
  airCue.classList.toggle('finish-ready', Boolean(ready));
  updateRivalHud(combat.rival?.hp > 0 ? combat.rival : null);
  hudHpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
  hudHpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;

  const guard = player.guard;
  const status = guard.flash > 0 ? 'PARRY!' : guard.exhausted ? 'RELEASE G' :
    guard.active ? (guard.window > 0 ? 'PARRY WINDOW' : 'BLOCKING') :
    player.sword.active ? 'N · ' + player.sword.stance.toUpperCase() : 'G · GUARD';
  if (hudGuard.textContent !== status) hudGuard.textContent = status;
  hudGuard.classList.toggle('idle-hint', !player.sword.active && !guard.active && !guard.exhausted && guard.flash <= 0);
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

  const key = powerKey(player.armor);
  const remaining = player.hasOverload ? player.overloadCooldown : player.powers.cooldowns.get(key) || 0;
  const charging = player.hasOverload ? player.overloadActive && !player.unibeamFired : player.powers.cast?.beat === 0;
  const needsGround = key === 'titan' && !player.grounded;
  const powerLabel = charging ? 'CHARGING' : player.powers.cloak ? 'CLOAK ' + Math.ceil(player.powers.cloak) + 's'
    : remaining ? Math.ceil(remaining) + 's' : needsGround ? 'LAND FIRST' : 'READY';
  if (powerStatus.textContent !== powerLabel) powerStatus.textContent = powerLabel;
  powerHud.classList.toggle('ready', !remaining && !needsGround);
  powerHud.classList.toggle('charging', charging);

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

  updateCooldown(cdUnibeam, player.unibeamCooldown, player.unibeamMaxCd);
  updateCooldown(cdMissiles, player.missileCooldown, player.missileMaxCd);
  if (cdSingularity) updateCooldown(cdSingularity, player.singularityCooldown, player.singularityMaxCd);
  if (hudThemePill && multiverse) {
    hudThemePill.textContent = multiverse.currentTheme.label;
  }
  if (hudDamagedPill && destructibles) {
    const dmgCnt = destructibles.damagedCount;
    hudDamagedPill.classList.toggle('hidden', dmgCnt <= 0);
    if (dmgCnt > 0) hudDamagedPill.textContent = `${dmgCnt} DAMAGED · L REBUILD`;
  }
  if (reticleChargeArc) {
    reticleChargeArc.style.setProperty('--chain', Math.min(8, swingChainCount) / 8);
    reticleChargeArc.classList.toggle('charged', player.boostChainTimer > 0);
    if (chargeFlashTimer <= 0) reticleChargeArc.classList.remove('flash');
  }
  drawRadar();
}

window.addEventListener('resize', () => {
  if (!city) return;
  city.resize(window.innerWidth, window.innerHeight);
});

// Initialize Arc City, Physics & Armory, then start Fixed-Timestep Loop
const clock = new THREE.Clock();
let elapsed = 0;
let accumulator = 0;
let fpsFrames = 0;
let fpsTimer = 0;
let currentFps = 60;
let hitStopTimer = 0;
let landingFreeze = 0;
let boostDashWeight = 0;
let ultCamWeight = 0;
const camLagVec = new THREE.Vector3();

function renderRivalScene(dt) {
  if (scenes.beginIfNeeded()) {
    const restoreLock = weaponWheelOpen;
    resetInput();
    if (restoreLock) tryRequestPointerLock();
    app.classList.add('in-scene');
    city.stage.cut?.();
    sceneOverlay.dataset.kind = scenes.kind;
    // These screen-space passes are driven again on the first gameplay frame.
    city.stage.u.wind.value = 0;
    city.stage.u.curtainFx?.value.set(0.5, 0.5, 0, 0);
    savedCurtain = multiverse.curtainShell.visible;
    multiverse.curtainShell.visible = false;
    sound.setThrusterLevel(0, false);
  }
  if (!scenes.active) return false;
  scenes.step(dt);
  if (!scenes.active) {
    app.classList.remove('in-scene');
    multiverse.curtainShell.visible = savedCurtain;
    city.stage.cut?.();
    return false;
  }
  const { kind, time, taps, result } = scenes;
  const fade = Math.min(1, time / 0.18, (SCENES[kind] - time) / 0.22);
  sceneOverlay.style.setProperty('--caption', String(fade));
  if (kind === 'clash') {
    const text = result ? (result === 'player' ? 'BREAKTHROUGH' : 'OVERPOWERED') :
      scenes.acceptingTaps ? (taps === SCENES.tapsToWin ? 'LOCK BROKEN' : 'TAP V RAPIDLY') : 'FIST CLASH';
    if (clashText.textContent !== text) clashText.textContent = text;
    const count = taps + ' / ' + SCENES.tapsToWin;
    if (clashCount.textContent !== count) clashCount.textContent = count;
    clashFill.style.transform = `scaleX(${taps / SCENES.tapsToWin})`;
    const left = THREE.MathUtils.clamp((SCENES.tapEnd-time)/(SCENES.tapEnd-SCENES.tapStart), 0, 1);
    clashClock.style.transform = `scaleX(${left})`;
  }
  vfx.effects.batch.mesh.visible = false;
  city.stage.holdImpact = false;
  combat.wrecks.group.visible = false;
  combat.palmLaser.group.visible = false;
  city.render(elapsed, 0, scenes.shot.focus, player.rig);
  return true;
}

function animate() {
  requestAnimationFrame(animate);
  if (!city || !player) return;
  const rawDt = clock.getDelta();
  if (profile.open || headquarters?.aura.active) {
    city.weather.listen(city.transit,true);
    return;
  }
  if (guidedTour) {
    guidedTour(rawDt);
    return;
  }
  if (headquarters?.active) {
    headquarters.render(rawDt,elapsed);
    return;
  }
  const dt = Math.min(rawDt, CHARACTER_PHYSICS_CONFIG.maxFrameDelta);

  // Do not advance even passive damage sources (singularities, shockwaves)
  // or the fixed physics accumulator while the shot owns the camera.
  if (gameState === 'playing' && renderRivalScene(dt)) return;

  if (gameState === 'playing' && !weaponWheelOpen && !document.hidden) hints.advance(Math.min(rawDt, 0.25));

  if (gameState === 'playing' && landingFreeze > 0) {
    landingFreeze = Math.max(0, landingFreeze - rawDt);
    if (landingFreeze > 0) return;
  }

  if (tabHeld && !weaponWheelOpen && gameState === 'playing' && performance.now() - tabDownAt >= 145) {
    openWeaponWheel();
  }
  if (swingChainTimer > 0 && !weaponWheelOpen && gameState === 'playing') {
    swingChainTimer = Math.max(0, swingChainTimer - dt);
    if (swingChainTimer <= 0) swingChainCount = 0;
  }
  if (chargeFlashTimer > 0) {
    chargeFlashTimer = Math.max(0, chargeFlashTimer - dt);
  }

  let simDt = gameState === 'playing' ? player.guard.scaleDelta(dt) : dt;
  if (weaponWheelOpen && gameState === 'playing') {
    simDt *= 0.2;
  }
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


  hallOfArmor.update(simDt, elapsed, selectedId, camera);
  multiverse?.update(simDt, elapsed, gameState === 'playing' ? player.position : null, camera, (theme) => {
    player.triggerMultiversePose();
    pushStylePopup(`PORTAL SHIFT: ${theme.label}`, theme.curtainColor);
    sound.playEquip();
  });
  city.update(simDt, elapsed, waves.coreHp / waves.coreMaxHp, multiverse);
  destructibles?.update(simDt);
  // Menu particles can fade while a live gravity trap stays suspended.
  vfx.effects.quality = city.getQualityKey();
  vanguard.setQuality(vfx.effects.quality);
  vfx.update(simDt, physics, combat.enemies, combat, gameState === 'playing');

  const fixedDt = CHARACTER_PHYSICS_CONFIG.fixedTimestep;

  if (gameState === 'playing') {
    if (!exploring) updateSkyDomeLocks(rawDt);
    if (!exploring && !player.isDying) {
      if (input.firing && !weaponWheelOpen && activeWeaponMode === 'repulsor') {
        tryFireRepulsor();
      } else {
        getAssistedAimPoint();
      }
    }
    if (player.boosting && !supersonicAnnounced) {
      supersonicAnnounced = true;
      pushStylePopup('SUPERSONIC', '#5ce1ff');
    } else if (!player.boosting) {
      supersonicAnnounced = false;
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

    if (exploring) player.consumeCombatEvents();
    else processPlayerCombatEvents();

    const alpha = accumulator / fixedDt;
    player.applyInterpolation(alpha);

    if (!exploring) {
      combat.update(simDt, player, city.spireCenter, camera, {
        onBoostHit: recordStyleHit,
        onEnemyKilled: (enemy) => waves.registerKill(enemy),
        onEnemyBroken: (_enemy, isBig) => {
          hitStopTimer = Math.max(hitStopTimer, isBig ? 0.065 : 0.032);
          player.cameraShake = Math.max(player.cameraShake, isBig ? 0.55 : 0.22);
        },
        onSpireHit: (dmg) => waves.damageCore(dmg),
      });
      waves.update(simDt, player, city.spireCenter);
      updateHUD();
    }

    const speed = player.velocity.length();
    const speedFovRatio = Math.min(1, speed / CHARACTER_PHYSICS_CONFIG.cameraFovSpeedRef);
    const surge = boostPulse(player.boostAge);
    const boostBonus = (player.boosting ? 7.5 : 0) + surge * 5.5;
    const braking = player.jetFlight ? THREE.MathUtils.smoothstep(-player.accelAlongVel, 30, 125) : 0;
    const dashBonus = player.dashFovPulse * 6.5;
    const diveBonus = !player.grounded && player.velocity.y < -18 ? Math.min(5.0, (-player.velocity.y - 18) * 0.14) : 0;
    const targetUltCam = player.unibeamAnimTimer > 0 || player.meteor.phase === 'lock' ? 1 : 0;
    ultCamWeight = THREE.MathUtils.lerp(ultCamWeight, targetUltCam, 1 - Math.exp(-9 * dt));

    const targetFov = Math.min(
      CHARACTER_PHYSICS_CONFIG.cameraFovMax + 4,
      THREE.MathUtils.lerp(58, 68, speedFovRatio) + boostBonus - 2.4 * braking + dashBonus + diveBonus + ultCamWeight * 3.5
    );
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8.5 * dt));
    camera.updateProjectionMatrix();

    // Drive Arc City radial screen-edge speed lines smoothly during supersonic boost, dives & dashes
    const rush = THREE.MathUtils.smoothstep(speed, 32, 109);
    const wantsSpeedLines = Math.max(0.72 * player.dashFovPulse, surge,
      rush * (player.boosting ? 0.96 : 0.57));
    boostDashWeight = THREE.MathUtils.lerp(
      boostDashWeight,
      wantsSpeedLines,
      1 - Math.exp(-10 * dt)
    );
    city.stage.u.wind.value = boostDashWeight;

    // Smooth velocity-based camera lag
    if (!player.grounded || player.jetFlight || player.meteor.phase || player.airCombo) {
      frameFlight(camera, player, physics, camLagVec, dt, elapsed, ultCamWeight);
    } else {
      const desiredLag = player.velocity.clone().multiplyScalar(-0.016);
      desiredLag.clampLength(0, 1.35);
      camLagVec.lerp(desiredLag, 1 - Math.exp(-10.5 * dt));

      const pivotPos = player.position
        .clone()
        .add(new THREE.Vector3(0, CHARACTER_PHYSICS_CONFIG.cameraPivotHeight, 0));
      const distBack = CHARACTER_PHYSICS_CONFIG.cameraDistGround;
      const slamWeight = player.meteor.cameraWeight;
      const viewPitch = THREE.MathUtils.lerp(player.pitch + player.skyDomePitchKick, player.meteor.cameraPitch, slamWeight);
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
      camera.rotateZ(player.cameraBankRoll);
    }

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
    boostDashWeight = THREE.MathUtils.lerp(boostDashWeight, 0, 1 - Math.exp(-10 * dt));
    city.stage.u.wind.value = boostDashWeight;
    if (gameState === 'opening') {
      advanceOpening(document.hidden ? 0 : Math.min(rawDt, 0.5));
    } else if (gameState === 'menu') {
      hangar.update(dt);
    } else {
      // Keep the original wide shot behind the game-over overlay.
      const sway = Math.sin(elapsed * 0.42) * 1.45;
      camera.fov = THREE.MathUtils.lerp(camera.fov, 54, 1 - Math.exp(-6 * dt));
      camera.updateProjectionMatrix();
      camera.position.set(player.position.x + sway, player.position.y + 2.45, player.position.z + 7.4);
      camera.lookAt(player.position.x, player.position.y + 1.75, player.position.z - 1.5);
      player.rig.rotation.set(0, Math.sin(elapsed * 0.5) * 0.16, 0);
    }
  }

  city.transit.update(simDt, player.position, gameState === 'playing' || hasActiveRun, player.velocity.length());
  const slam = player.meteor;
  const showLock = gameState === 'playing' && (slam.phase === 'lock' || slam.phase === 'dive');
  vfx.showSlamTarget(showLock ? slam.target : null, player.armor.colors.glow,
    slam.phase === 'lock' ? slam.remaining / METEOR.lockTime : 0);
  combat.wrecks.group.visible = gameState === 'playing';
  combat.palmLaser.group.visible = gameState === 'playing';
  if (gameState === 'playing') vfx.effects.present(player, combat, vfx, simDt);
  else if (gameState !== 'menu' && gameState !== 'opening') vfx.effects.batch.mesh.visible = false;
  if (exploring && gameState === 'playing') headquarters.approach(dt);
  city.stage.holdImpact = vfx.effects.holdFrame(rawDt) && gameState === 'playing';
  city.render(elapsed, dt, player.position, player.rig);
}

let vanguard;

export async function boot(mode, report) {
  exploring = mode === 'explore' || mode === 'tour';
  app.classList.toggle('exploring', exploring);
  app.hidden = false;
  menuOverlay.classList.toggle('hidden', exploring);
  report(0.05);
  btnLaunch.disabled = true;
  btnLaunch.textContent = 'LOADING CITY...';
  showBanner('LOADING SUNSET CITY', 'BUILDING ARC CITY');
  [city, vanguard] = await Promise.all([
    createArcWorld(canvas, (frac) => {
      report(0.05 + 0.65 * frac);
      waveBannerTitle.textContent = `BUILDING CITY ${Math.round(frac * 100)}%`;
    }),
    loadVanguard(null, Object.fromEntries(SAMURAI_PRESETS.map(({ frame }) => [
      frame.design, import.meta.env.BASE_URL + 'models/samurai/' + frame.design + '.glb',
    ]))),
  ]);
  bannerTimer = 0.8;

  renderer = city.renderer;
  scene = city.scene;
  camera = city.camera;
  if (hudQualityBtn) {
    hudQualityBtn.textContent = QUALITY_PRESETS[city.getQualityKey()]?.label ?? 'HIGH';
  }

  hallOfArmor = buildHallOfArmor(scene, city.spawnPad, vanguard);
  city.transit = await createTransit(scene,camera,sound,undefined,city.getQualityKey)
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
  report(0.82);
  vfx = new VFXManager(scene);
  vfx.onLanding=landingLeaves(city.stage);
  vfx.onStreetIncident=city.transit.alarm;
  multiverse = new MultiverseController(scene, city.lights, city.stage.u, vfx);
  player = new IronManPlayer(scene, vfx, sound, null, vanguard);
  player.exploring = exploring;
  if (exploring) {
    const { createHeadquarters } = await import('./portfolio/headquarters.js');
    headquarters = createHeadquarters(city,player,suspendFlight);
  }
  combat = new CombatManager(scene, vfx, sound, null, player.meteor, city.stage);
  waves.combat = combat;
  scenes = new RivalScenes(combat, player, camera);

  const facades = DestructibleManager.facadeAnchors(city.shapes);
  try {
    physics = await PhysicsWorld.create(city, hallOfArmor, scene, vfx, sound, { looseCrates: !exploring });
    player.initPhysics(physics, city.spawnPad);
    combat.physics = physics;
  } catch (err) {
    console.warn('Rapier3D init failed, using fallback collision solver:', err);
  }
  destructibles = new DestructibleManager(scene, physics);
  destructibles.populateArcCity(city.rooftopPads, facades);
  combat.destructibles = destructibles;
  setWeaponMode('repulsor', false);
  hangar = createHangar(player, camera, hallOfArmor, sound);
  selectArmorById(selectedId, false);
  player.reset(city.spawnPad);
  hangar.show();
  menuBestScore.textContent = waves.bestScore.toLocaleString();
  menuBestWave.textContent = String(waves.bestWave);
  btnLaunch.disabled = false;
  btnLaunch.textContent = 'LAUNCH FLIGHT';
  if (!exploring) {
    hangar.select(true);
  } else {
    const finish = () => {
      setStatePlaying(true, true);
      camera.position.copy(hallOfArmor.launchPoint).add(new THREE.Vector3(1.75,2.59,5.26));
      camera.lookAt(player.position.x,player.position.y+2.76,player.position.z-13.95);
    };
    if (mode === 'tour') {
      const { startGuidedTour } = await import('./portfolio/guided.js');
      gameState = 'opening';
      waveBanner.classList.add('hidden');
      guidedTour = startGuidedTour({
        city, player, hangar, hall: hallOfArmor, selectedId, headquarters,
        finish(position,pose) {
          guidedTour = null;
          const url = new URL(location.href);
          url.searchParams.set('mode','explore');
          history.replaceState(history.state,'',url);
          document.title = 'Arc City — Free flight';
          finish();
          if (!pose.grounded) {
            player.teleportTo(position);
            player.jetFlight = true;
            player.grounded = player.wasGrounded = false;
            player.yaw = player.prevFacingYaw = player.facingYaw = pose.yaw;
            player.rig.rotation.y = pose.yaw+Math.PI;
            camera.position.copy(position).add(new THREE.Vector3(5*Math.sin(pose.yaw),2.6,5*Math.cos(pose.yaw)));
            camera.lookAt(position.x,position.y+1.45,position.z);
          }
        },
      });
    } else if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else {
      gameState = 'opening';
      advanceOpening = startOpening({camera,player,hall:hallOfArmor,hangar,finish});
    }
  }
  report(1);
  animate();
}
