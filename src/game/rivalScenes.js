import { finishDrop, finisherTarget } from './botFinisher.js';
import { breakCombo } from './melee.js';
import { Vector3 } from 'three';
import { FINISH, SCENES } from './combatConfig.js';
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

  requestFinish() {
    this.pending = finisherTarget(this.combat, this.player, this.camera);
  }

  beginIfNeeded() {
    let e = this.combat.rival;
    const p = this.player;
    const requested = this.pending;
    this.pending = null;
    if (this.active || p.hp <= 0 || p.isDying) return false;
    // A scheduled boss sequence always takes precedence over a manual finish.
    let kind = !e || e.finished ? null :
      e.hp <= 0 ? 'finisher' : !e.introduced ? 'entrance' : e.clashPending ? 'clash' : null;
    let drop = 0;
    if (kind) {
      e.introduced = true;
      if (kind === 'clash') {
        e.clashed = true;
        e.clashPending = false;
      }
    } else {
      if (!requested || requested !== finisherTarget(this.combat, p, this.camera)) return false;
      e = requested;
      drop = finishDrop(this.combat, p, e);
      kind = drop ? 'skyHammer' : 'breaker';
      p.grip.drop();
      breakCombo(p);
    }
    this.kind = kind;
    this.time = this.taps = 0;
    this.result = null;
    this.skip = false;
    this.shot = new RivalShot(kind, p, e, this.camera, this.combat, drop);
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
    const lostTarget = e.bot ? !this.combat.enemies.includes(e) || e.hp <= 0 : this.combat.rival !== e;
    if (lostTarget || this.player.isDying || this.player.hp <= 0) {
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
      const { forward, drop } = this.shot;
      const finalY = this.shot.center.y + drop;
      this.shot.restore(Boolean(e.bot && !this.skip));
      this.shot = null;
      if (e.bot) {
        // Commit only after releasing the cinematic clock. Skip and natural
        // completion share the same damage, wreckage, pickup and score paths.
        e.mesh.position.y = finalY;
        e.airMotion = null;
        e.vel.set(0, 0, 0);
        const impulse = drop ? new Vector3(0, -FINISH.knock, 0) : forward.clone().multiplyScalar(-FINISH.knock);
        this.combat.damageEnemy(e, e.hp, e.mesh.position.clone(), this.player.armor.colors.glow, impulse, true, 'punch');
        return;
      }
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
    this.pending = null;
    this.shot?.restore();
    this.shot = null;
  }
}
