import { createQuality } from '../swingverse/quality.js';

export const QUALITY_PRESETS = {
  high: {
    key: 'high',
    label: 'HIGH',
    maxDpr: 1.25,
    renderScale: 0.95,
    msaaSamples: 0,
    bloomLevels: 5,
    surfaceDetail: 2,
    scatterEnabled: true,
    shaftDivisor: 3,
    shadowInterval: 1,
    swingverseLevel: 0,
    farClip: 4200,
    fallbackNext: 'medium',
    fallbackMinFps: 48,
  },
  medium: {
    key: 'medium',
    label: 'MEDIUM',
    maxDpr: 1.0,
    renderScale: 0.9,
    msaaSamples: 0,
    bloomLevels: 4,
    surfaceDetail: 1,
    scatterEnabled: true,
    shaftDivisor: 5,
    shadowInterval: 2,
    swingverseLevel: 2,
    farClip: 3200,
    fallbackNext: 'low',
    fallbackMinFps: 40,
  },
  low: {
    key: 'low',
    label: 'LOW',
    maxDpr: 1.0,
    renderScale: 0.75,
    msaaSamples: 0,
    bloomLevels: 3,
    surfaceDetail: 0,
    scatterEnabled: false,
    shaftDivisor: 6,
    shadowInterval: 4,
    swingverseLevel: 3,
    farClip: 2200,
    fallbackNext: null,
    fallbackMinFps: 0,
  },
};

export const QUALITY_ORDER = ['high', 'medium', 'low'];

export function createCityQuality(preset) {
  // A measurement pin would freeze the shadow filter at the startup preset.
  // The game applies its own sample count after each quality change.
  const quality = createQuality({ tier: 'high', mode: 'auto', limit: { samples: 0 } });
  quality.setLevel(preset.swingverseLevel);
  return quality;
}

const STORAGE_KEY = 'ironmen_quality_preset_v1';

export function getInitialQualityKey() {
  try {
    const param = new URLSearchParams(window.location.search).get('quality');
    if (param && QUALITY_PRESETS[param]) return param;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && QUALITY_PRESETS[saved]) return saved;
  } catch {
    // ignore storage errors
  }
  return 'high';
}

export function saveQualityKey(key) {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // ignore storage errors
  }
}

/**
 * Monitors sustained frame times during gameplay and automatically steps down
 * quality presets (HIGH -> MEDIUM -> LOW) when FPS drops below threshold.
 */
export class AutoQualityGovernor {
  constructor(initialKey = 'high', onStepDown = null) {
    this.key = QUALITY_PRESETS[initialKey] ? initialKey : 'high';
    this.onStepDown = onStepDown;
    this.manualLock = false;
    this.warmupRemaining = 2.0;
    this.lowFpsDuration = 0;
    this.sampleFrames = 0;
    this.sampleTime = 0;
  }

  setPreset(key, manual = false) {
    if (!QUALITY_PRESETS[key]) return;
    this.key = key;
    this.manualLock = manual;
    this.lowFpsDuration = 0;
    this.sampleFrames = 0;
    this.sampleTime = 0;
    this.warmupRemaining = 1.5;
    if (manual) saveQualityKey(key);
  }

  update(rawDt, isPlaying) {
    if (!isPlaying || this.manualLock || document.hidden || rawDt > 0.25) return;
    if (this.warmupRemaining > 0) {
      this.warmupRemaining -= rawDt;
      return;
    }

    const preset = QUALITY_PRESETS[this.key];
    if (!preset.fallbackNext) return;

    this.sampleFrames += 1;
    this.sampleTime += rawDt;

    if (this.sampleTime >= 0.75) {
      const avgFps = this.sampleFrames / this.sampleTime;
      if (avgFps < preset.fallbackMinFps) {
        this.lowFpsDuration += this.sampleTime;
      } else {
        this.lowFpsDuration = Math.max(0, this.lowFpsDuration - this.sampleTime * 0.5);
      }
      this.sampleFrames = 0;
      this.sampleTime = 0;

      if (this.lowFpsDuration >= 2.5) {
        const nextKey = preset.fallbackNext;
        this.setPreset(nextKey, false);
        this.onStepDown?.(nextKey, avgFps);
      }
    }
  }
}
