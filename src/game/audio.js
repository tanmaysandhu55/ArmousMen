class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.thrusterGain = null;
    this.thrusterFilter = null;
    this.windGain = null;
    this.windFilter = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.28;
    this.master.connect(this.ctx.destination);

    // Continuous thruster rumble + wind rush noise buffer
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    this.noiseBuffer = buffer;
    noise.buffer = buffer;
    noise.loop = true;

    this.thrusterFilter = this.ctx.createBiquadFilter();
    this.thrusterFilter.type = 'bandpass';
    this.thrusterFilter.frequency.value = 180;
    this.thrusterFilter.Q.value = 1.4;

    this.thrusterGain = this.ctx.createGain();
    this.thrusterGain.gain.value = 0.0;

    noise.connect(this.thrusterFilter);
    this.thrusterFilter.connect(this.thrusterGain);
    this.thrusterGain.connect(this.master);

    // Separate wind rush channel driven by airspeed
    const windNoise = this.ctx.createBufferSource();
    windNoise.buffer = buffer;
    windNoise.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 0.7;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;

    windNoise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);

    noise.start();
    windNoise.start();
  }

  setThrusterLevel(speedRatio, boosting, airSpeed = 0) {
    if (!this.ctx || !this.thrusterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const clampedRatio = Math.max(0, Math.min(1.5, speedRatio));
    const targetGain = Math.min(0.34, clampedRatio * 0.22 + (boosting ? 0.12 : 0));
    const targetFreq = 140 + clampedRatio * 420 + (boosting ? 280 : 0);
    this.thrusterGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.thrusterFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);

    if (this.windGain && this.windFilter) {
      const windNorm = Math.max(0, Math.min(1, (airSpeed - 12) / 95));
      this.windGain.gain.setTargetAtTime(windNorm * 0.26, now, 0.1);
      this.windFilter.frequency.setTargetAtTime(260 + windNorm * 1150, now, 0.1);
    }
  }

  playRepulsor() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.11);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playSuitPower(cfg, charging, beat = 0) {
    const pitch = cfg.pitch * (1 + beat * 0.12);
    if (charging) {
      this._powerSweep('triangle', pitch * 0.4, pitch * 1.5, cfg.charge, 0.15);
    } else {
      this._powerSweep(pitch > 500 ? 'triangle' : 'sawtooth', pitch * 1.7, pitch * 0.36, 0.21, 0.19);
      this._powerSweep('sine', pitch * 0.78, pitch * 0.24, 0.33, 0.28);
    }
  }

  playOverloadCharge(duration) {
    this._powerSweep('sine', 95, 830, duration, 0.14);
    this._powerSweep('triangle', 105, 835, duration, 0.07);
  }

  playOverloadRelease() {
    this._powerSweep('sawtooth', 610, 68, 0.24, 0.16);
    this._powerSweep('sine', 156, 39, 0.48, 0.43);
  }

  _powerSweep(type, start, end, duration, volume) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const envelope = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(start, now);
    osc.frequency.exponentialRampToValueAtTime(end, now + duration);
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(volume, now + (start < end ? duration * 0.93 : 0.012));
    envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(envelope);
    envelope.connect(this.master);
    osc.start(now);
    osc.stop(now + duration);
  }

  playUnibeam() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(140, now);
    osc1.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    osc1.frequency.exponentialRampToValueAtTime(190, now + 0.55);
    osc2.frequency.setValueAtTime(280, now);
    osc2.frequency.exponentialRampToValueAtTime(840, now + 0.2);
    osc2.frequency.exponentialRampToValueAtTime(240, now + 0.55);

    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.master);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.6);
    osc2.stop(now + 0.6);
  }

  playMissile() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  // A short servo failure at the kill, then impact noise and resonant
  // plate rattles at contact. All voices expire on the audio clock.
  playBotDeath(stage, attack, weight = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const voice = (delay, from, to, level, duration, noise = false) => {
      const start = now + delay;
      const gain = ctx.createGain();
      const source = noise ? ctx.createBufferSource() : ctx.createOscillator();
      let filter = source;
      if (noise) {
        source.buffer = this.noiseBuffer;
        filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        source.connect(filter);
      } else {
        source.type = 'triangle';
      }
      // Larger chassis resonate lower, with the same contact timing.
      filter.frequency.setValueAtTime(from / weight, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(24, to / weight), start + duration);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(start);
      source.stop(start + duration + 0.01);
    };
    if (stage === 'failure') {
      voice(0, attack === 'laser' ? 2500 : 760, 72, 0.18, 0.42);
      voice(0, 7200, 390, 0.32, 0.24, true);
      voice(0.17, 980, 95, 0.07, 0.23);
    } else {
      voice(0, 162, 29, attack === 'missile' ? 0.65 : 0.45, 0.56);
      voice(0, 6200, 115, 0.84, 0.88, true);
      voice(0.13, 1470, 570, 0.12, 0.2);
      voice(0.24, 820, 310, 0.08, 0.23);
    }
  }

  playExplosion(big = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.55 : 0.28;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(big ? 130 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + dur);
    gain.gain.setValueAtTime(big ? 0.42 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playHit() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(300, now + 0.06);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playWaveHorn() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.setValueAtTime(293.66, now + 0.16);
    osc.frequency.setValueAtTime(440, now + 0.34);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  playServos() {
    this._powerSweep('triangle',240,920,.21,.067);
    this._powerSweep('sine',135,48,.34,.18);
  }

  playEquip() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playWeapon(design) {
    if (design === 'Oni') {
      this._powerSweep('sine', 164, 42, 0.23, 0.22);
      this._powerSweep('triangle', 570, 86, 0.09, 0.08);
    } else if (design === 'Tsuru') {
      this._powerSweep('triangle', 2450, 720, 0.085, 0.058);
      this._powerSweep('sine', 3940, 2890, 0.19, 0.024);
    } else {
      this._powerSweep('sine', 242, 72, 0.18, 0.16);
      this._powerSweep('sawtooth', 1220, 110, 0.066, 0.036);
    }
  }

  playSword(sheath = false) {
    if (sheath) {
      this._powerSweep('triangle', 920, 240, 0.052, 0.09);
      this._powerSweep('sine', 2870, 2510, 0.12, 0.035);
    } else {
      this._powerSweep('triangle', 1810, 405, 0.11, 0.082);
      this._powerSweep('sine', 3280, 2670, 0.18, 0.029);
    }
  }

  playMelee(heavy = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 185 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 48 : 90, now + (heavy ? 0.22 : 0.12));
    gain.gain.setValueAtTime(heavy ? 0.34 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.13));
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playDodge() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.16);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}

export const sound = new SoundEngine();
