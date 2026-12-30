// Time values in seconds. Damage values are HP per hit unless marked otherwise.
export const GUARD = {
  damageReduction: 0.75,
  energyPerSecond: 18,
  parryWindow: 0.18,
  parryCooldown: 0.55,
  stunDuration: 1.25,
  slowDuration: 0.22,
  slowScale: 0.25,
  feedbackDuration: 0.32,
};

export const METEOR = {
  capacity: 100,
  perHit: 8,
  perParry: 25,
  cooldown: 10,
  riseTime: 0.55,
  riseSpeed: 42,
  lockTime: 0.52,
  diveSpeed: 98,
  maxDiveTime: 4,
  forwardDistance: 18,
  range: 42,
  radius: 38,
  damage: 260,
  waveTime: 0.44,
  shake: 1.25,
};

export const OVERLOAD = {
  charge: 0.5,
  release: 0.32,
  cooldown: 14,
  range: 280,
  radius: 4.8,
  damage: 240,
};

// Each power has a separate cooldown. Variants and their custom paint
// jobs resolve the same key so switching paint cannot bypass a cooldown.
export const SUIT_POWERS = {
  vanguard: { ...OVERLOAD, name: 'Overload Beam', icon: 'M12 1 22 7v10l-10 6-10-6V7zM5 12h14M7 8l10 8M7 16l10-8' },
  interceptor: { name: 'Chain Lightning', icon: 'M14 2 4 14h7l-1 8 10-13h-7z',
    charge: 0.22, cooldown: 12, damage: 125, range: 70, jump: 36, targets: 5, dash: 0.18, speed: 85, pitch: 850 },
  titan: { name: 'Quake Slam', icon: 'M3 4h18v7H3zM10 11v6h4v-6M2 18l5 3 2-2m6 0 2 2 5-3',
    charge: 0.45, cooldown: 13, damage: 185, range: 38, lift: 54, pitch: 82 },
  nighthawk: { name: 'Phase Cloak', icon: 'M4 18 6 8l6-6 6 6 2 10-8 4zM8 13l4 2 4-2',
    charge: 0.25, cooldown: 16, duration: 5, multiplier: 3, pitch: 340 },
  starburst: { name: 'Solar Nova', icon: 'M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
    charge: 0.4, cooldown: 15, damage: 75, range: 42, burn: 24, ticks: 4, interval: 0.5, pitch: 480 },
  sentinel: { name: 'Cryo Burst', icon: 'M12 1v22M3 6l18 12M3 18 21 6M8 3l4 4 4-4M8 21l4-4 4 4',
    charge: 0.36, cooldown: 17, damage: 25, range: 36, freeze: 3, bossFreeze: 1, bossShatter: 100, pitch: 1250 },
  Shogun: { name: 'Iaijutsu', icon: 'M3 21l7-7m-5-2 7 7M8 14 21 2q-1 7-11 14',
    charge: 0.28, cooldown: 9, damage: 245, dash: 0.2, speed: 110, radius: 6, reach: 7, pitch: 1050 },
  Oni: { name: 'Demon Roar', icon: 'M3 2l6 6h6l6-6-2 13-7 7-7-7zM6 11l4 2m8-2-4 2M9 17h6',
    charge: 0.42, cooldown: 14, damage: 110, range: 44, stun: 2.1, push: 32, cone: 0.42, pitch: 110 },
  Tsuru: { name: 'Crane Dance', icon: 'M12 20 2 5l8 4 2 5 2-5 8-4zM2 11l5 5m15-5-5 5',
    charge: 0.2, cooldown: 10, damage: 84, range: 32, beats: 3, interval: 0.19, pitch: 720 },
  Raijin: { name: 'Thunder Drums', icon: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M13 5l-5 8h4l-1 6 6-9h-5z',
    charge: 0.38, cooldown: 16, damage: 76, range: 56, targets: 3, beats: 3, interval: 0.34, pitch: 155 },
};

export function powerKey(armor) {
  const key = armor?.frame?.design || armor?.frame?.silhouette;
  return Object.hasOwn(SUIT_POWERS, key) ? key : null;
}

// Retain the existing V combo's damage and recovery for every stance.
export const SWORD = {
  Wind: { reach: 0.95, width: 1.14, angle: 0.12 },
  Mountain: { reach: 1.94, width: 0.74, angle: -1.38 },
  Moon: { reach: 1.12, width: 0.94, angle: 0.73, delayed: true },
};
export const GRAB = {
  range: 14, maxHold: 3.5, cooldown: 1.25,
  pullTime: 0.24, pullSpeed: 88, windTime: 0.2,
  speed: 90, flight: 1.4, impactDamage: 85, targetDamage: 105, knock: 36,
};

// Aerial follow-ups use the existing jab, cross and kick damage and cooldowns.
export const AERIAL = {
  startRange: 9, chaseRange: 16, contact: 3.4, speed: 54,
  lift: 7.2, relaunch: 3.6, drop: 16, window: 0.9, dropTime: 0.32,
};

export const COMBAT = {
  unibeamCooldown: 6.5,
  missileCooldown: 4.5,
  singularityCooldown: 5.5,
  singularityDamage: 210,
  skyDomeMultiplier: 1.15,
  boostShotMultiplier: 1.35,
  boostMeleeMultiplier: 1.3,
  missileMultiplier: 2.1,
  dodgeCooldown: 0.7,
  comboWindow: 1.05,
  landingDamageThreshold: 78,
  landingDamageOffset: 76,
  landingDamageScale: 0.4,
  melee: {
    jab: { damage: 36, cooldown: 0.24 },
    cross: { damage: 46, cooldown: 0.28 },
    heavy: { damage: 74, cooldown: 0.48 },
    spin: { damage: 95, cooldown: 0.56 },
    kick: { damage: 62, cooldown: 0.46 },
    slam: { damage: 105, cooldown: 0.65 },
  },
};

export const WEAPON_MODES = [
  { key: 'repulsor', label: 'REPULSOR', sub: 'RAPID PLASMA', color: '#5ce1ff', keyHint: '1' },
  { key: 'missile', label: 'SKY-DOME SWARM', sub: 'HOLD MULTI-LOCK', color: '#fbbf24', keyHint: '2' },
  { key: 'blade', label: 'NANOTECH BLADE', sub: '4-HIT COMBO', color: '#ff3366', keyHint: '3' },
  { key: 'singularity', label: 'SINGULARITY ORB', sub: 'GRAVITY VORTEX', color: '#a855f7', keyHint: '4' },
  { key: 'unibeam', label: 'ARC UNIBEAM', sub: 'CHEST OVERDRIVE', color: '#38bdf8', keyHint: '5' },
];

export const LANDING_TIERS = {
  mediumSpeed: 10.5,
  mediumHorizSpeed: 13.5,
  rollDuration: 0.44,
  slideDuration: 0.54,
  heroHitstop: 0.075,
};

export const MULTIVERSE = {
  poseDuration: 0.68,
};

// Preset stats are cloned when a custom suit is saved.
export const SUIT_STATS = {
  'mk4-vanguard': {
    maxHp: 120,
    speed: 62,
    boostSpeed: 112,
    fireRate: 0.14,
    damage: 24,
    unibeamDamage: 145,
    missiles: 4,
    energyRegen: 22,
  },
  'mk7-interceptor': {
    maxHp: 100,
    speed: 78,
    boostSpeed: 138,
    fireRate: 0.1,
    damage: 19,
    unibeamDamage: 125,
    missiles: 4,
    energyRegen: 28,
  },
  'mk10-titan': {
    maxHp: 195,
    speed: 50,
    boostSpeed: 92,
    fireRate: 0.19,
    damage: 34,
    unibeamDamage: 210,
    missiles: 6,
    energyRegen: 18,
  },
  'mk5-nighthawk': {
    maxHp: 110,
    speed: 72,
    boostSpeed: 126,
    fireRate: 0.12,
    damage: 29,
    unibeamDamage: 165,
    missiles: 5,
    energyRegen: 26,
  },
  'mk9-starburst': {
    maxHp: 125,
    speed: 68,
    boostSpeed: 122,
    fireRate: 0.13,
    damage: 26,
    unibeamDamage: 185,
    missiles: 5,
    energyRegen: 34,
  },
  'mk12-emerald': {
    maxHp: 145,
    speed: 64,
    boostSpeed: 115,
    fireRate: 0.15,
    damage: 25,
    unibeamDamage: 160,
    missiles: 6,
    energyRegen: 25,
  },
};

export const FINISH = {
  health: 0.30, range: 14, minDrop: 4,
  jab: 0.42, punchHit: 1.36, drive: 1.26, diveHit: 1.94, knock: 34,
};

export const SCENES = {
  breaker: 2.24,
  skyHammer: 2.82,
  entrance: 3.6,
  clash: 4.6,
  finisher: 4.2,
  tapStart: 0.62,
  tapEnd: 3.55,
  tapsToWin: 8,
  rivalPush: 11,
  rivalPushTime: 0.46,
  playerPushSpeed: 27,
};

// Obsidian's windups stay readable even at the faster second-phase cadence.
export const RIVAL = {
  waveInterval: 5,
  enrageMultiplier: 1.38,
  openingDelay: 1.25,
  recovery: 0.72,
  blockDuration: 1.05,
  blockedFraction: 0.80,
  dodgeDuration: 0.42,
  dodgeDistance: 13,
  blast: { warning: 0.72, speed: 78 },
  dash: { warning: 0.85, speed: 92, reach: 3.8, damage: 22 },
  beam: { warning: 1.18, lockTime: 0.48, range: 105, radius: 2.35, damage: 29 },
};

export const ENEMY_TYPES = {
  obsidian: {
    name: 'Obsidian',
    hp: 960,
    speed: 23,
    radius: 2.1,
    score: 2400,
    color: '#ff183e',
    bodyColor: '#131420',
    fireInterval: 1.1,
    damage: 15,
  },
  scout: {
    name: 'Vulture Drone',
    hp: 45,
    speed: 26,
    radius: 2.1,
    score: 120,
    color: '#ef4444',
    bodyColor: '#27272a',
    fireInterval: 2.4,
    damage: 7,
    spireDps: 2.2,
  },
  interceptor: {
    name: 'Razor Wing',
    hp: 70,
    speed: 38,
    radius: 2.4,
    score: 210,
    color: '#fb923c',
    bodyColor: '#312e81',
    fireInterval: 1.75,
    damage: 10,
    spireDps: 3.0,
  },
  gunship: {
    name: 'Siege Gunship',
    hp: 175,
    speed: 17,
    radius: 3.6,
    score: 420,
    color: '#facc15',
    bodyColor: '#3f3f46',
    fireInterval: 1.9,
    damage: 14,
    spireDps: 5.5,
  },
  dreadnought: {
    name: 'Dreadnought Carrier',
    hp: 580,
    speed: 12,
    radius: 6.4,
    score: 1500,
    color: '#f43f5e',
    bodyColor: '#18181b',
    fireInterval: 1.15,
    damage: 18,
    spireDps: 10.0,
  },
};
