import { GUARD } from './combatConfig.js';

// The key edge arms one parry. Holding the key never renews the window.
export class Guard {
  constructor() {
    this.reset();
  }

  reset() {
    this.release();
    this.cooldown = 0;
    this.flash = 0;
    this.slow = 0;
  }

  release() {
    this.held = false;
    this.active = false;
    this.exhausted = false;
    this.window = 0;
  }

  // A quick tap keeps only the original parry window. A blur or pause
  // calls release() directly and cancels protection immediately.
  liftKey() {
    this.held = false;
    if (this.window <= 0) this.release();
  }

  press(player) {
    if (this.held || player.isDying || player.hp <= 0) return;
    this.held = true;
    this.sync(player);
    if (this.active && this.cooldown <= 0) {
      this.window = GUARD.parryWindow;
      this.cooldown = GUARD.parryCooldown;
    }
  }

  sync(player) {
    if (!this.held && this.window <= 0) return;
    if (player.energy <= 0) this.exhausted = true;
    this.active =
      !this.exhausted &&
      !player.isDying &&
      player.hp > 0 &&
      !player.meteor?.phase && !player.powers?.cast &&
      !player.aerialSlamActive &&
      player.meleeTimer <= 0 &&
      player.dodgeTimer <= 0 &&
      player.unibeamAnimTimer <= 0 &&
      player.missileAnimTimer <= 0;
    if (!this.active) this.window = 0;
  }

  // Projectiles report time of contact within the frame. Advance these clocks
  // only after all contacts for the frame have been resolved.
  advance(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.window = Math.max(0, this.window - dt);
    this.flash = Math.max(0, this.flash - dt);
    if (!this.held && this.window <= 0) this.release();
  }

  // Slow motion expires in real time, even at low frame rates.
  scaleDelta(dt) {
    const slowed = Math.min(dt, this.slow);
    this.slow -= slowed;
    return dt - slowed * (1 - GUARD.slowScale);
  }

  intercept(player, damage, contactTime) {
    if (!this.active || (!this.held && contactTime >= this.window) || player.hp <= 0 || player.isDying)
      return 'hit';
    if (this.window > contactTime) {
      this.window = 0;
      this.flash = GUARD.feedbackDuration;
      this.slow = GUARD.slowDuration;
      if (!this.held) this.active = false;
      return 'parry';
    }
    // Blocking absorbs the knockback and stagger, but not all of the damage.
    player.hp = Math.max(0, player.hp - damage * (1 - GUARD.damageReduction));
    return 'block';
  }
}
