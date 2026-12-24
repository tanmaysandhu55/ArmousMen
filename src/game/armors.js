import { SUIT_STATS } from './combatConfig.js';
const STORAGE_CUSTOM_KEY = 'ironmen_custom_armors_v1';
const STORAGE_SELECTED_KEY = 'ironmen_selected_armor_v3';

export const ARMOR_PRESETS = [
  {
    id: 'mk4-vanguard',
    name: 'MK-IV VANGUARD',
    role: 'Balanced Aerial Striker',
    colors: {
      primary: '#b91c1c',
      secondary: '#f5b82e',
      accent: '#2a2f3d',
      glow: '#5ce1ff',
    },
    frame: { bulk: 1.0, shoulderScale: 1.0, wingFins: true, crest: false, silhouette: 'vanguard' },
    stats: SUIT_STATS['mk4-vanguard'],
  },
  {
    id: 'mk7-interceptor',
    name: 'MK-VII INTERCEPTOR',
    role: 'Supersonic Rapid-Fire',
    colors: {
      primary: '#d8e1eb',
      secondary: '#2563eb',
      accent: '#1e293b',
      glow: '#38bdf8',
    },
    frame: { bulk: 0.92, shoulderScale: 0.95, wingFins: true, crest: true, silhouette: 'interceptor' },
    stats: SUIT_STATS['mk7-interceptor'],
  },
  {
    id: 'mk10-titan',
    name: 'MK-X TITANBUSTER',
    role: 'Heavy Siege Juggernaut',
    colors: {
      primary: '#991b1b',
      secondary: '#d97706',
      accent: '#374151',
      glow: '#fbbf24',
    },
    frame: { bulk: 1.24, shoulderScale: 1.38, wingFins: false, crest: false, silhouette: 'titan' },
    stats: SUIT_STATS['mk10-titan'],
  },
  {
    id: 'mk5-nighthawk',
    name: 'MK-V NIGHTHAWK',
    role: 'Stealth Precision Hunter',
    colors: {
      primary: '#1e2235',
      secondary: '#6d28d9',
      accent: '#0f172a',
      glow: '#c084fc',
    },
    frame: { bulk: 0.95, shoulderScale: 1.05, wingFins: true, crest: true, silhouette: 'nighthawk' },
    stats: SUIT_STATS['mk5-nighthawk'],
  },
  {
    id: 'mk9-starburst',
    name: 'MK-IX STARBURST',
    role: 'Solar Reactor Overdrive',
    colors: {
      primary: '#f59e0b',
      secondary: '#fef3c7',
      accent: '#451a03',
      glow: '#fff3a1',
    },
    frame: { bulk: 1.02, shoulderScale: 1.1, wingFins: true, crest: false, silhouette: 'starburst' },
    stats: SUIT_STATS['mk9-starburst'],
  },
  {
    id: 'mk12-emerald',
    name: 'MK-XII SENTINEL',
    role: 'City Shield & Missile Ops',
    colors: {
      primary: '#0f766e',
      secondary: '#eab308',
      accent: '#1e293b',
      glow: '#34d399',
    },
    frame: { bulk: 1.08, shoulderScale: 1.18, wingFins: true, crest: true, silhouette: 'sentinel' },
    stats: SUIT_STATS['mk12-emerald'],
  },
];

export function cloneArmor(armor) {
  return JSON.parse(JSON.stringify(armor));
}

export function loadCustomArmors() {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((suit) =>
      typeof suit?.id === 'string' && typeof suit.name === 'string' &&
      Object.keys(ARMOR_PRESETS[0].colors).every((key) =>
        /^#[0-9a-f]{6}$/i.test(suit.colors?.[key])) &&
      Object.keys(ARMOR_PRESETS[0].stats).every((key) => Number.isFinite(suit.stats?.[key]))
    );
  } catch (error) {
    console.warn('Could not load custom suits', error);
    return [];
  }
}

export function saveCustomArmors(list) {
  try {
    localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(list));
  } catch (error) {
    console.warn('Could not persist armor data', error);
  }
}

export function loadSelectedArmorId() {
  try {
    return localStorage.getItem(STORAGE_SELECTED_KEY) || ARMOR_PRESETS[0].id;
  } catch {
    return ARMOR_PRESETS[0].id;
  }
}

export function saveSelectedArmorId(id) {
  try {
    localStorage.setItem(STORAGE_SELECTED_KEY, id);
  } catch (error) {
    console.warn('Could not persist armor data', error);
  }
}
