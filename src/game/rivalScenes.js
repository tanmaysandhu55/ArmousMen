import { Vector3 } from 'three';
import { SCENES } from './combatConfig.js';
import { repelObsidian } from './obsidian.js';
import { RivalShot } from './rivalShot.js';

// Only this clock runs during a shot. The play loop returns before world,
// singularity, projectile, physics, AI, and wave updates.
export class RivalScenes {
  constructor(combat, player, camera) {
    this.combat = combat;
    this.player = player;
    this.camera = camera;
    this.shot = null;
    combat.cinematics = this;
  }

  get active() {
    return this.shot !== null;
  }

  beginIfNeeded() {
    const e = this.combat.rival;
    const p = this.player;
    if (this.active || !e || e.finished || p.hp <= 0 || p.isDying) return false;
    const kind = e.hp <= 0 ? 'finisher' : !e.introduced ? 'entrance' : e.clashPending ? 'clash' : null;
    if (!kind) return false;
    e.introduced = true;
    if (kind === 'clash') {
      e.clashed = true;
      e.clashPending = false;
    }
    this.kind = kind;
    this.time = this.taps = 0;
    this.result = null;
    this.skip = false;
    this.shot = new RivalShot(kind, p, e, this.camera, this.combat);
    return true;
  }

  get acceptingTaps() {
    return (
      this.active &&
      this.kind === 'clash' &&
      !this.skip &&
      this.time >= SCENES.tapStart &&
      this.time < SCENES.tapEnd
    );
  }

  key(code, repeat) {
    if (!this.active || repeat) return;
    if (code === 'Enter' || code === 'NumpadEnter') this.skip = true;
    if (code === 'KeyV' && this.acceptingTaps) {
      this.taps = Math.min(SCENES.tapsToWin, this.taps + 1);
    }
  }

  step(dt) {
    const e = this.shot.enemy;
    if (this.combat.rival !== e || this.player.isDying) {
      this.cancel();
      return;
    }
    if (!this.skip) this.time += dt;
    if (this.kind === 'clash' && (this.time >= SCENES.tapEnd || this.skip)) {
      // Skipping an undecided contest disengages both fighters.
      if (this.taps >= SCENES.tapsToWin) this.result = 'player';
      else if (this.time >= SCENES.tapEnd) this.result = 'rival';
    }
    if (this.skip || this.time >= SCENES[this.kind]) {
      const forward = this.shot.forward;
      this.cancel();
      if (this.kind === 'finisher') e.finished = true;
      if (this.result === 'player') {
        repelObsidian(e, new Vector3().copy(forward).negate(), this.combat.physics);
      } else if (this.result === 'rival') {
        const p = this.player;
        p.velocity.copy(forward).multiplyScalar(SCENES.playerPushSpeed);
        p.velocity.y = 7;
        p.stumbleTimer = 0.35;
        p.grounded = false;
        p.takeoffFrames = 3;
        p.cameraShake = Math.max(p.cameraShake, 0.48);
      }
      return;
    }
    this.shot.frame(this.time, this.result, this.taps);
  }

  cancel() {
    this.shot?.restore();
    this.shot = null;
  }
}
