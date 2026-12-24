import * as THREE from 'three';
import { RIVAL } from './combatConfig.js';

const BEST_SCORE_KEY = 'ironmen_best_score_v1';
const BEST_WAVE_KEY = 'ironmen_best_wave_v1';

function readRecord(key, fallback) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value >= fallback ? value : fallback;
  } catch (error) {
    console.warn('Could not read game record', key, error);
    return fallback;
  }
}

export class WaveManager {
  constructor(combat, sound, onBanner) {
    this.combat = combat;
    this.sound = sound;
    this.onBanner = onBanner;

    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.combo = 1.0;
    this.comboTimer = 0;

    this.coreMaxHp = 500;
    this.coreHp = 500;

    this.betweenWaveTimer = 0;
    this.waitingNextWave = false;

    this.bestScore = readRecord(BEST_SCORE_KEY, 0);
    this.bestWave = readRecord(BEST_WAVE_KEY, 1);
    this.coreCenter = new THREE.Vector3(0, 16.5, -20.5);
  }

  reset(coreCenter = this.coreCenter) {
    if (coreCenter) this.coreCenter.copy(coreCenter);
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.combo = 1.0;
    this.comboTimer = 0;
    this.coreHp = this.coreMaxHp;
    this.waitingNextWave = false;
    this.betweenWaveTimer = 0;
    this.spawnWave(1, this.coreCenter);
  }

  spawnWave(waveNum, coreCenter = this.coreCenter, player = null) {
    if (coreCenter) this.coreCenter.copy(coreCenter);
    this.wave = waveNum;
    this._saveRecords();
    const hpMult = 1 + (waveNum - 1) * 0.14;
    const scoutCount = 3 + waveNum * 2;
    const interceptorCount = waveNum >= 2 ? Math.floor(waveNum * 1.1) : 0;
    const gunshipCount = waveNum >= 2 ? Math.floor((waveNum - 1) / 2) + 1 : 0;
    const hasBoss = waveNum % 3 === 0;

    // Spawn around Sunset City's Arc Spire core & riverfront/avenue corridor
    const spawnRing = (type, count, minR, maxR, minRelY, maxRelY) => {
      for (let i = 0; i < count; i++) {
        const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
        const dist = minR + Math.random() * (maxR - minR);
        const pos = new THREE.Vector3(
          this.coreCenter.x + Math.cos(angle) * dist,
          this.coreCenter.y + minRelY + Math.random() * (maxRelY - minRelY),
          this.coreCenter.z + Math.sin(angle) * dist
        );
        this.combat.spawnEnemy(type, pos, hpMult);
      }
    };

    spawnRing('scout', scoutCount, 110, 195, 14, 48);
    spawnRing('interceptor', interceptorCount, 130, 215, 22, 56);
    spawnRing('gunship', gunshipCount, 140, 200, 26, 52);
    if (hasBoss) {
      spawnRing('dreadnought', 1, 165, 190, 42, 56);
    }

    const hasRival = waveNum % RIVAL.waveInterval === 0;
    if (hasRival) this.combat.spawnRival(player, this.coreCenter, 1 + (waveNum - RIVAL.waveInterval) * 0.06);
    this.sound.playWaveHorn();
    this.onBanner(
      hasRival ? 'OBSIDIAN INBOUND' : hasBoss ? 'DREADNOUGHT DETECTED' : 'SKYLINE BREACH INCOMING',
      `WAVE ${waveNum}`
    );
  }

  registerKill(enemy) {
    this.kills += 1;
    this.combo = Math.min(5.0, +(this.combo + 0.25).toFixed(2));
    this.comboTimer = 5.5;
    this.score += Math.round(enemy.cfg.score * this.combo);
    this._saveRecords();
  }

  damageCore(amount) {
    this.coreHp = Math.max(0, this.coreHp - amount);
  }

  _saveRecords() {
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch (error) {
        console.warn('Could not save best score', error);
      }
    }
    if (this.wave > this.bestWave) {
      this.bestWave = this.wave;
      try {
        localStorage.setItem(BEST_WAVE_KEY, String(this.bestWave));
      } catch (error) {
        console.warn('Could not save best wave', error);
      }
    }
  }

  update(dt, player, coreCenter = this.coreCenter) {
    if (coreCenter) this.coreCenter.copy(coreCenter);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1.0;
      }
    }

    // Combat resolves before the game-over check on this frame.
    if (this.coreHp <= 0 || player.hp <= 0 || player.isDying) return;
    if (this.combat.enemies.length === 0) {
      if (!this.waitingNextWave) {
        this.waitingNextWave = true;
        this.betweenWaveTimer = 3.2;
        // Reward wave clear with partial armor & core recharge
        player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.28));
        this.coreHp = Math.min(this.coreMaxHp, this.coreHp + 65);
        this.onBanner('SECTOR SECURED — SUIT RECHARGED', `WAVE ${this.wave} CLEAR`);
      } else {
        this.betweenWaveTimer -= dt;
        if (this.betweenWaveTimer <= 0) {
          this.waitingNextWave = false;
          this.spawnWave(this.wave + 1, this.coreCenter, player);
        }
      }
    }
  }
}
