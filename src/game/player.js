import { ASSEMBLY_TIME, createPlateAssembly } from './plateAssembly.js';
import { SuitPowers } from './suitPowers.js';
import { MeteorSlam } from './meteor.js';
import { Guard } from './guard.js';
import { COMBAT, OVERLOAD, GUARD, LANDING_TIERS, MULTIVERSE } from './combatConfig.js';
import * as THREE from 'three';
import {
  buildSculptedSuitRig,
  applySuitAppearance,
  setInspectionStance,
  getSuitVfxProfile,
} from './suitModel.js';
import { CHARACTER_PHYSICS_CONFIG } from './physics.js';
import { ProceduralAnimator } from './proceduralAnimator.js';

function wrapAngle(a) {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function lerpAngle(a, b, t) {
  return a + wrapAngle(b - a) * t;
}

function moveToward(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export class IronManPlayer {
  constructor(scene, vfx, sound, physics = null, vanguard = null) {
    this.scene = scene;
    this.vfx = vfx;
    this.sound = sound;
    this.physics = physics;

    this.root = new THREE.Group();
    const built = buildSculptedSuitRig(
      {
        primary: '#b91c1c',
        secondary: '#f5b82e',
        accent: '#2a2f3d',
        glow: '#5ce1ff',
      },
      {},
      true
    );

    this.rig = built.rig;
    this.rig.rotation.order = 'YXZ';
    this.materials = built.materials;
    this.parts = built.parts;
    this.root.add(this.rig);

    // Measure true physical suit height (excluding hidden thruster/aura/weapon FX) for capsule sizing
    this.parts.legL.bootFlame.visible = false;
    this.parts.legR.bootFlame.visible = false;
    this.parts.armL.palmFlame.visible = false;
    this.parts.armR.palmFlame.visible = false;
    this.rig.updateMatrixWorld(true);
    const rigBox = new THREE.Box3();
    const meshBox = new THREE.Box3();
    this.rig.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      for (let p = obj; p; p = p.parent) {
        if (!p.visible) return;
      }
      obj.geometry.computeBoundingBox();
      meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      rigBox.union(meshBox);
    });
    this.baseRigHeight = Math.max(2.0, rigBox.max.y - rigBox.min.y);

    // Fit the render skin only after measuring the original collision envelope.
    this.vanguard = vanguard?.attach(built);

    // Dedicated hero key & rim lights mounted on the rig so armor pops against any dusk backdrop
    this.coreLight = new THREE.PointLight('#fff6eb', 2.2, 13, 1.4);
    this.coreLight.position.set(1.2, 2.3, -1.6);
    this.rig.add(this.coreLight);

    this.backLight = new THREE.PointLight('#ffc894', 2.4, 12, 1.4);
    this.backLight.position.set(-1.3, 2.4, 1.7);
    this.rig.add(this.backLight);

    scene.add(this.root);

    this.animator = new ProceduralAnimator();

    // State & physics
    this.position = this.root.position;
    this.prevPhysicsPos = new THREE.Vector3();
    this.currPhysicsPos = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.spawnPos = new THREE.Vector3();

    this.yaw = 0; // Camera / aim yaw
    this.facingYaw = 0; // Smoothly turned lower-body movement yaw
    this.prevFacingYaw = 0;
    this.pitch = 0.08;
    this.jetFlight = false;
    this.grounded = false;
    this.wasGrounded = true;
    this.boosting = false;

    // Coyote time, jump buffer & takeoff snap suppression
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.takeoffFrames = 0;

    this.armor = null;
    this.powers = new SuitPowers();
    this.hp = 120;
    this.maxHp = 120;
    this.energy = 100;
    this.maxEnergy = 100;
    this.guard = new Guard();
    this.meteor = new MeteorSlam();

    this.repulsorCooldown = 0;
    this.unibeamCooldown = 0;
    this.unibeamMaxCd = COMBAT.unibeamCooldown;
    this.overloadCooldown = 0;
    this.overloadActive = false;
    this.missileCooldown = 0;
    this.missileMaxCd = COMBAT.missileCooldown;
    this.aimArmTimer = 0;
    this.alternateHand = false;
    this.trailTimer = 0;
    this.hurtFlash = 0;
    this.cameraShake = 0;
    this.cameraShakeDir = new THREE.Vector3();
    this.dashFovPulse = 0;
    this.lastSpaceTime = 0;
    this.prevVel = new THREE.Vector3();

    // Landing, takeoff, hit reaction, death, respawn & combat animation timers
    this.landingSquat = 0;
    this.landingSquatVel = 0;
    this.superheroCrouch = 0;
    this.stumbleTimer = 0;
    this.hitImpulseLocal = { x: 0, z: 0 };
    this.turnRate = 0;
    this.takeoffAnimTimer = 0;
    this.takeoffPendingLift = false;
    this.respawnAnimTimer = 0;
    this.assembly = createPlateAssembly(this.parts, this.materials, this.vanguard?.model);
    this.armorAssemblyTimer = 0;
    this.isDying = false;
    this.dyingTimer = 0;
    this.ragdollSpawned = false;
    this.accelAlongVel = 0;

    // Phase 3 combat action sequences & sync queue
    this.repulsorSide = 'R';
    this.repulsorRecoilL = 0;
    this.repulsorRecoilR = 0;
    this.repulsorWhipL = 0;
    this.repulsorWhipR = 0;
    this.unibeamAnimTimer = 0;
    this.unibeamFired = false;
    this.missileAnimTimer = 0;
    this.missilesLaunched = false;
    this.meleeCooldown = 0;
    this.meleeTimer = 0;
    this.meleeDuration = 0.3;
    this.meleeHitAt = 0.12;
    this.meleeHitTriggered = false;
    this.meleeMode = 'none'; // 'jab' | 'cross' | 'heavy' | 'spin' | 'kick' | 'slam'
    this.meleeComboStep = 0;
    this.meleeComboWindow = 0;
    this.meleeBufferTimer = 0;
    this.meleeBufferedInput = null;
    this.meleeBufferedTarget = null;
    this.aerialSlamActive = false;
    this.dodgeCooldown = 0;
    this.dodgeTimer = 0;
    this.dodgeDuration = 0.4;
    this.dodgeDir = 1;
    this.dodgeMode = 'ground_roll'; // 'ground_roll' | 'barrel_roll'
    this.dodgeInvulnTimer = 0;
    this.dodgeDashVec = new THREE.Vector3();
    this.combatEvents = [];

    // 7 Spellscape systems state
    this.vfxProfile = getSuitVfxProfile(null);
    this.visorDropTimer = 0;
    this.visorDropDuration = 0.62;
    this.visorLockedEmitted = true;
    this.multiversePoseTimer = 0;
    this.skyDomeLockActive = false;
    this.barrageTargets = null;
    this.weaponWheelOpen = false;
    this.skyDomePitchKick = 0;
    this.singularityCooldown = 0;
    this.singularityMaxCd = COMBAT.singularityCooldown;
    this.mediumLandingMode = 'none';
    this.mediumLandingTimer = 0;
    this.mediumLandingDuration = LANDING_TIERS.rollDuration;
    this.mediumLandingVel = new THREE.Vector3();
    this.microJetDirX = 0;
    this.microJetBraking = false;
    this.microJetSparkTimer = 0;
    this.prevMoveX = this.microJetHold = this.brakeHold = 0;
    this.cameraBankRoll = 0;
    this.boostChainTimer = 0;
    this.airTime = 0;
  }

  initPhysics(physics, spawnPos) {
    this.physics = physics;
    this.spawnPos.copy(spawnPos);
    const bulk = this.armor?.frame?.bulk ?? 1.0;
    this.physics.createPlayerController(spawnPos, this.baseRigHeight, bulk);
    this.prevPhysicsPos.copy(spawnPos);
    this.currPhysicsPos.copy(spawnPos);
  }

  applyArmor(armor, playAssembly = false, playVisor = false) {
    if (this.armor?.id !== armor.id) {
      this.finishArmorAssembly();
      this.cancelOverload();
      this.powers.cancel(this);
    }
    this.armor = armor;
    this.vfxProfile = getSuitVfxProfile(armor);
    applySuitAppearance(this.rig, this.materials, this.parts, armor.colors, armor.frame);
    this.vanguard?.select(armor.frame?.silhouette === 'vanguard', armor.frame?.design);
    this.coreLight.color.set('#fff6eb');
    this.backLight.color.set(this.vfxProfile.blastColor || armor.colors.glow);

    const bulk = armor.frame?.bulk ?? 1.0;
    this.physics?.rebuildPlayerCapsule(this.baseRigHeight, bulk);

    const prevRatio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.maxHp = armor.stats.maxHp;
    this.hp = Math.max(1, Math.round(this.maxHp * prevRatio));

    if (playAssembly) this.startArmorAssembly();
    if (playVisor || playAssembly) {
      this.triggerVisorDrop();
    }
  }

  triggerVisorDrop(duration = 0.62) {
    this.visorDropDuration = duration;
    this.visorDropTimer = duration;
    this.visorLockedEmitted = false;
  }

  triggerMultiversePose(duration = MULTIVERSE.poseDuration) {
    this.multiversePoseTimer = Math.max(this.multiversePoseTimer, duration);
  }

  consumeBoostStrikeCharge() {
    if (this.boostChainTimer <= 0) return false;
    this.boostChainTimer = 0;
    return true;
  }

  stepArmoryIdle(dt) {
    this.animator.updateIdle(dt, this.parts, this.rig, this.materials);
    if (this.armor?.frame?.design) setInspectionStance(this.parts);
    this.stepArmorAssembly(dt);
  }

  startArmorAssembly(duration = ASSEMBLY_TIME) {
    const sequence = this.assembly.begin(this.armor);
    this.assemblyDuration = duration;
    this.assemblyLock = duration * (1 - sequence.lock);
    this.armorAssemblyTimer = duration;
  }

  finishArmorAssembly() {
    this.assembly.finish();
    this.armorAssemblyTimer = 0;
  }

  stepArmorAssembly(dt) {
    if (!this.armorAssemblyTimer) return;
    const before = this.armorAssemblyTimer;
    this.armorAssemblyTimer = Math.max(0, before - dt);
    const lock = this.assemblyLock;
    if (before > lock && this.armorAssemblyTimer <= lock) this.sound.playEquip();
    this.assembly.sample(1 - this.armorAssemblyTimer / this.assemblyDuration);
  }

  reset(spawnPos) {
    this.powers.cancel(this);
    this.powers.cooldowns.clear();
    this.spawnPos.copy(spawnPos);
    this.rig.visible = true;
    this.position.copy(spawnPos);
    this.prevPhysicsPos.copy(spawnPos);
    this.currPhysicsPos.copy(spawnPos);
    this.velocity.set(0, 0, 0);
    this.prevVel.set(0, 0, 0);
    this.yaw = 0;
    this.facingYaw = 0;
    this.prevFacingYaw = 0;
    this.pitch = 0.08;
    this.jetFlight = false;
    this.grounded = true;
    this.wasGrounded = true;
    this.boosting = false;
    this.coyoteTimer = CHARACTER_PHYSICS_CONFIG.coyoteTime;
    this.jumpBufferTimer = 0;
    this.takeoffFrames = 0;
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.guard.reset();
    this.meteor.reset();
    this.repulsorCooldown = 0;
    this.unibeamCooldown = 0;
    this.overloadCooldown = 0;
    this.overloadActive = false;
    this.missileCooldown = 0;
    this.aimArmTimer = 0;
    this.hurtFlash = 0;
    this.cameraShake = 0;
    this.cameraShakeDir.set(0, 0, 0);
    this.dashFovPulse = 0;
    this.landingSquat = 0;
    this.landingSquatVel = 0;
    this.superheroCrouch = 0;
    this.stumbleTimer = 0;
    this.hitImpulseLocal.x = 0;
    this.hitImpulseLocal.z = 0;
    this.turnRate = 0;
    this.takeoffAnimTimer = 0;
    this.takeoffPendingLift = false;
    this.respawnAnimTimer = 0.85;
    this.finishArmorAssembly();
    this.isDying = false;
    this.dyingTimer = 0;
    this.ragdollSpawned = false;
    this.accelAlongVel = 0;
    this.repulsorRecoilL = 0;
    this.repulsorRecoilR = 0;
    this.repulsorWhipL = 0;
    this.repulsorWhipR = 0;
    this.unibeamAnimTimer = 0;
    this.unibeamFired = false;
    this.missileAnimTimer = 0;
    this.missilesLaunched = false;
    this.meleeCooldown = 0;
    this.meleeTimer = 0;
    this.meleeHitTriggered = false;
    this.meleeMode = 'none';
    this.meleeComboStep = 0;
    this.meleeComboWindow = 0;
    this.meleeBufferTimer = 0;
    this.meleeBufferedInput = null;
    this.meleeBufferedTarget = null;
    this.aerialSlamActive = false;
    this.dodgeCooldown = 0;
    this.dodgeTimer = 0;
    this.dodgeInvulnTimer = 0;
    this.visorDropTimer = 0.62;
    this.visorDropDuration = 0.62;
    this.visorLockedEmitted = false;
    this.multiversePoseTimer = 0;
    this.skyDomeLockActive = false;
    this.barrageTargets = null;
    this.weaponWheelOpen = false;
    this.skyDomePitchKick = 0;
    this.singularityCooldown = 0;
    this.mediumLandingMode = 'none';
    this.mediumLandingTimer = 0;
    this.cameraBankRoll = 0;
    this.boostChainTimer = 0;
    this.microJetDirX = this.microJetHold = this.brakeHold = this.prevMoveX = 0;
    this.airTime = 0;
    this.combatEvents.length = 0;
    this.rig.rotation.set(0, Math.PI, 0);
    this.animator.reset();

    if (this.physics) {
      this.physics.clearRagdoll();
      this.physics.setPlayerEnabled(true);
      this.physics.setPlayerFeetPosition(spawnPos);
    }
  }

  startDeathSequence() {
    if (this.isDying) return;
    this.cancelOverload();
    this.powers.cancel(this);
    this.isDying = true;
    this.guard.reset();
    this.meteor.reset();
    this.dyingTimer = 0.65;
    this.ragdollSpawned = false;
    this.jetFlight = false;
    this.boosting = false;
    this.takeoffPendingLift = false;
    this.mediumLandingTimer = 0;
    this.mediumLandingMode = 'none';
    this.skyDomeLockActive = false;
    this.barrageTargets = null;
    this.weaponWheelOpen = false;
    this.multiversePoseTimer = 0;
    this.cameraBankRoll = 0;
    this.cameraShake = Math.max(this.cameraShake, 0.75);
    this.hurtFlash = 0.35;
  }

  _beginJetTakeoff() {
    this.coyoteTimer = 0;
    this.mediumLandingTimer = 0;
    this.mediumLandingMode = 'none';
    if (this.grounded) {
      // Brief ground crouch coil before upward thruster ignition & lift
      this.takeoffAnimTimer = 0.36;
      this.takeoffPendingLift = true;
      this.takeoffFrames = 5;
    } else {
      this.takeoffAnimTimer = 0.22;
      this.takeoffPendingLift = false;
      this.takeoffFrames = 4;
    }
  }

  teleportTo(pos) {
    this.position.copy(pos);
    this.prevPhysicsPos.copy(pos);
    this.currPhysicsPos.copy(pos);
    this.velocity.set(0, 0, 0);
    this.prevVel.set(0, 0, 0);
    this.physics?.setPlayerFeetPosition(pos);
  }

  onSpacePressed() {
    if (this.meteor.phase) return false;
    if (this.isDying) return;
    const now = performance.now();
    if (now - this.lastSpaceTime < 290) {
      // Double-tap toggles flight AND clears any buffered jump
      this.jetFlight = !this.jetFlight;
      this.jumpBufferTimer = 0;
      if (this.jetFlight) {
        this._beginJetTakeoff();
      } else {
        this.takeoffPendingLift = false;
      }
      this.lastSpaceTime = 0;
      return;
    }

    this.lastSpaceTime = now;
    if (!this.jetFlight) {
      this.jumpBufferTimer = CHARACTER_PHYSICS_CONFIG.jumpBufferTime;
    }
  }

  toggleJetFlight() {
    if (this.meteor.phase) return false;
    if (this.isDying) return;
    this.jetFlight = !this.jetFlight;
    this.jumpBufferTimer = 0;
    if (this.jetFlight) {
      this._beginJetTakeoff();
    } else {
      this.takeoffPendingLift = false;
    }
  }

  triggerCameraShake(amount, dir = null) {
    if (amount >= this.cameraShake) {
      this.cameraShake = amount;
      if (dir) this.cameraShakeDir.copy(dir).normalize();
      else this.cameraShakeDir.set(0, -1, 0);
    } else {
      this.cameraShake = Math.max(this.cameraShake, amount);
    }
  }

  takeDamage(amount, impulseDir = null) {
    if (this.isDying) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hurtFlash = 0.28;
    this.triggerCameraShake(0.55, impulseDir || new THREE.Vector3(0, 0, 1));
    this.stumbleTimer = 0.36;
    if (impulseDir) {
      const rightX = Math.cos(this.facingYaw);
      const rightZ = -Math.sin(this.facingYaw);
      const fwdX = -Math.sin(this.facingYaw);
      const fwdZ = -Math.cos(this.facingYaw);
      this.hitImpulseLocal.x = THREE.MathUtils.clamp(
        impulseDir.x * rightX + impulseDir.z * rightZ,
        -1,
        1
      );
      this.hitImpulseLocal.z = THREE.MathUtils.clamp(
        impulseDir.x * fwdX + impulseDir.z * fwdZ,
        -1,
        1
      );
      this.velocity.x += impulseDir.x * 24;
      this.velocity.y = Math.max(this.velocity.y, 7.5);
      this.velocity.z += impulseDir.z * 24;
      this.takeoffFrames = 3;
      this.grounded = false;
    } else {
      this.hitImpulseLocal.x = 0;
      this.hitImpulseLocal.z = -1;
    }
  }

  getAimDirection(camera) {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  }

  getMuzzleWorldPos(useChest = false, palmLaser = false) {
    const v = new THREE.Vector3();
    if (useChest) {
      this.parts.reactorCore.getWorldPosition(v);
      return v;
    }
    this.alternateHand = !this.alternateHand;
    this.repulsorSide = this.alternateHand ? 'L' : 'R';
    if (this.alternateHand) {
      this.repulsorRecoilL = 1.0;
      this.repulsorWhipL = 1.0;
    } else {
      this.repulsorRecoilR = 1.0;
      this.repulsorWhipR = 1.0;
    }
    const arm = this.alternateHand ? this.parts.armL : this.parts.armR;
    arm.palmGlow.getWorldPosition(v);
    if (this.armor && !palmLaser) {
      const fxCol = this.vfxProfile?.blastColor || this.armor.colors.glow;
      this.vfx.spawnChargeSwirl(v, fxCol, 4);
      this.vfx.spawnAnamorphicFlare(v, fxCol, 3.2, 0.11);
    }
    return v;
  }

  getMissilePodWorldPositions() {
    const pods = this.parts.missilePods;
    if (pods && pods.length >= 2) {
      return pods.map((item) => {
        const p = new THREE.Vector3();
        item.pod.getWorldPosition(p);
        return p;
      });
    }
    return [
      this.currPhysicsPos.clone().add(new THREE.Vector3(-0.35, 2.0, 0)),
      this.currPhysicsPos.clone().add(new THREE.Vector3(0.35, 2.0, 0)),
    ];
  }

  get hasOverload() {
    return this.armor?.frame?.silhouette === 'vanguard' && !this.armor.frame.design;
  }

  cancelOverload() {
    if (!this.overloadActive) return;
    this.overloadActive = false;
    this.unibeamAnimTimer = 0;
    this.aimArmTimer = 0;
  }

  triggerOverload() {
    if (!this.hasOverload || this.overloadCooldown > 0 || this.unibeamAnimTimer > 0 ||
        this.isDying || this.hp <= 0 || this.respawnAnimTimer > 0 || this.guard.active ||
        this.weaponWheelOpen || this.meteor.phase || this.aerialSlamActive || this.dodgeTimer > 0 ||
        this.meleeTimer > 0 || this.missileAnimTimer > 0) return false;

    // Both chest weapons occupy the same pose, but have independent cooldowns.
    this.overloadActive = true;
    this.overloadCooldown = OVERLOAD.cooldown;
    this.unibeamAnimTimer = OVERLOAD.charge + OVERLOAD.release;
    this.unibeamFired = false;
    this.aimArmTimer = this.unibeamAnimTimer;
    this.facingYaw = this.yaw;
    this.sound.playOverloadCharge(OVERLOAD.charge);
    this.vfx.spawnChargeSwirl(this.getMuzzleWorldPos(true), this.armor.colors.glow, 14);
    return true;
  }

  get chestProgress() {
    if (!this.unibeamAnimTimer) return 0;
    if (!this.overloadActive) return 1 - this.unibeamAnimTimer / 0.56;
    // The animator reaches its open-chest pose at 40% of the clip.
    const left = this.unibeamAnimTimer - OVERLOAD.release;
    return left > 0 ? 0.4 * (1 - left / OVERLOAD.charge) : 0.4 - 0.6 * left / OVERLOAD.release;
  }

  triggerUnibeam() {
    if (this.meteor.phase || this.powers.cast) return false;
    if (this.guard.active) return false;
    if (this.isDying || this.unibeamCooldown > 0 || this.unibeamAnimTimer > 0) return false;
    this.unibeamCooldown = this.unibeamMaxCd;
    this.unibeamAnimTimer = 0.56;
    this.unibeamFired = false;
    this.aimArmTimer = 0.6;
    this.facingYaw = this.yaw;
    this.sound.playEquip();
    if (this.armor) {
      const corePos = this.getMuzzleWorldPos(true);
      this.vfx.spawnChargeSwirl(corePos, this.armor.colors.glow, 10);
      this.vfx.spawnRing(corePos, '#ffd166', 4.5, 0.34);
    }
    return true;
  }

  triggerMissiles(targets = null) {
    if (this.meteor.phase || this.powers.cast) return false;
    if (this.guard.active) return false;
    if (this.isDying || this.missileCooldown > 0 || this.missileAnimTimer > 0) return false;
    this.missileCooldown = this.missileMaxCd;
    this.barrageTargets = targets;
    this.missileAnimTimer = 0.46;
    this.missilesLaunched = false;
    return true;
  }

  triggerSingularity(camera) {
    if (this.meteor.phase || this.powers.cast) return false;
    if (this.guard.active) return false;
    if (this.isDying || this.singularityCooldown > 0) return false;
    this.singularityCooldown = this.singularityMaxCd;
    this.aimArmTimer = 0.38;
    const origin = this.getMuzzleWorldPos(false);
    const dir = camera ? this.getAimDirection(camera) : new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.sound.playUnibeam();
    this.combatEvents.push({
      type: 'singularity',
      origin,
      dir,
      color: '#9254ff',
    });
    return true;
  }

  getMeleeLimbWorldPos(mode, v = new THREE.Vector3()) {
    if (mode === 'jab') {
      this.parts.armL.palmGlow.getWorldPosition(v);
      return v;
    }
    if (mode === 'cross' || mode === 'heavy' || mode === 'spin') {
      this.parts.armR.palmGlow.getWorldPosition(v);
      return v;
    }
    if (mode === 'kick') {
      (this.parts.legR.foot || this.parts.legR.bootFlame).getWorldPosition(v);
      return v;
    }
    v.copy(this.currPhysicsPos);
    v.y += 1.35;
    return v;
  }

  triggerMelee(input, targetEnemy = null) {
    if (this.meteor.phase || this.powers.cast) return false;
    if (this.guard.active) return false;
    if (this.isDying || !this.armor) return false;
    if (this.aerialSlamActive || this.dodgeTimer > 0.08) return false;
    if (this.meleeCooldown > 0) {
      // Buffer melee press cleanly for fluid 4-hit combos without losing clicks
      this.meleeBufferTimer = 0.28;
      this.meleeBufferedInput = { down: Boolean(input.down) };
      this.meleeBufferedTarget = targetEnemy;
      return false;
    }

    this.meleeBufferTimer = 0;
    this.mediumLandingTimer = 0;
    this.mediumLandingMode = 'none';
    const playerCenter = this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.35, 0));
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    let targetDir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));

    if (targetEnemy && targetEnemy.hp > 0) {
      targetDir = targetEnemy.mesh.position.clone().sub(playerCenter);
      const dist = targetDir.length();
      if (dist > 0.1) targetDir.divideScalar(dist);
      this.facingYaw = Math.atan2(-targetDir.x, -targetDir.z);
    } else {
      this.facingYaw = this.yaw;
    }

    const fwdX = -Math.sin(this.facingYaw);
    const fwdZ = -Math.cos(this.facingYaw);

    if (!this.grounded && (input.down || horizSpeed < 10)) {
      // Aerial Ground Slam from the air
      this.meleeMode = 'slam';
      this.meleeDuration = 0.7;
      this.meleeTimer = 0.7;
      this.meleeHitAt = 0;
      this.meleeHitTriggered = true; // triggers on ground impact
      this.meleeCooldown = COMBAT.melee[this.meleeMode].cooldown;
      this.aerialSlamActive = true;
      this.jetFlight = false;
      this.boosting = false;
      this.takeoffPendingLift = false;
      this.velocity.y = Math.min(this.velocity.y, -56);
      this.velocity.x *= 0.35;
      this.velocity.z *= 0.35;
      return true;
    }

    if (!this.grounded) {
      // Flying Kick with soft lock-on homing burst toward enemy
      this.meleeMode = 'kick';
      this.meleeDuration = 0.42;
      this.meleeTimer = 0.42;
      this.meleeHitAt = 0.14;
      this.meleeHitTriggered = false;
      this.meleeCooldown = COMBAT.melee[this.meleeMode].cooldown;
      const lungeSpeed = targetEnemy ? 34 : 26;
      this.velocity.copy(targetDir).multiplyScalar(lungeSpeed);
      return true;
    }

    // Grounded 4-Hit Energy-Blade Combo ('jab' -> 'cross' -> 'heavy' -> 'spin')
    this.meleeComboStep = this.meleeComboWindow > 0 ? (this.meleeComboStep % 4) + 1 : 1;
    this.meleeComboWindow = COMBAT.comboWindow;
    this.meleeHitTriggered = false;

    if (this.meleeComboStep === 1) {
      this.meleeMode = 'jab';
      this.meleeDuration = 0.28;
      this.meleeHitAt = 0.1;
      this.meleeCooldown = COMBAT.melee[this.meleeMode].cooldown;
      this.velocity.x = fwdX * 14;
      this.velocity.z = fwdZ * 14;
    } else if (this.meleeComboStep === 2) {
      this.meleeMode = 'cross';
      this.meleeDuration = 0.32;
      this.meleeHitAt = 0.13;
      this.meleeCooldown = COMBAT.melee[this.meleeMode].cooldown;
      this.velocity.x = fwdX * 16;
      this.velocity.z = fwdZ * 16;
    } else if (this.meleeComboStep === 3) {
      this.meleeMode = 'heavy';
      this.meleeDuration = 0.46;
      this.meleeHitAt = 0.18;
      this.meleeCooldown = COMBAT.melee[this.meleeMode].cooldown;
      this.velocity.x = fwdX * 18;
      this.velocity.z = fwdZ * 18;
      this.velocity.y = Math.max(this.velocity.y, 6.2);
      this.takeoffFrames = 2;
      this.grounded = false;
    } else {
      this.meleeMode = 'spin';
      this.meleeDuration = 0.5;
      this.meleeHitAt = 0.2;
      this.meleeCooldown = COMBAT.melee[this.meleeMode].cooldown;
      this.velocity.x = fwdX * 22;
      this.velocity.z = fwdZ * 22;
    }
    this.meleeTimer = this.meleeDuration;
    return true;
  }

  triggerDodge(input) {
    if (this.meteor.phase || this.powers.cast) return false;
    if (this.isDying || !this.armor) return false;
    if (this.dodgeCooldown > 0 || this.dodgeTimer > 0) return false;

    const sideInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.dodgeDir = sideInput !== 0 ? sideInput : 1;
    this.mediumLandingTimer = 0;
    this.mediumLandingMode = 'none';
    this.dodgeMode = this.grounded ? 'ground_roll' : 'barrel_roll';
    this.dodgeDuration = this.grounded ? 0.36 : 0.42;
    this.dodgeTimer = this.dodgeDuration;
    this.dodgeCooldown = COMBAT.dodgeCooldown;
    this.guard.sync(this);
    this.dodgeInvulnTimer = this.dodgeDuration;
    this.facingYaw = this.yaw;

    const rightX = Math.cos(this.yaw) * this.dodgeDir;
    const rightZ = -Math.sin(this.yaw) * this.dodgeDir;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const fwdInput = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);

    // Controlled horizontal dash vector clamped smoothly so capsule never tunnels or fights decel
    this.dodgeDashVec.set(rightX + fwdX * fwdInput * 0.45, 0, rightZ + fwdZ * fwdInput * 0.45).normalize();
    const dashSpeed = this.grounded ? 19.5 : 34.0;
    if (!this.grounded) {
      this.velocity.x = this.velocity.x * 0.5 + this.dodgeDashVec.x * dashSpeed;
      this.velocity.z = this.velocity.z * 0.5 + this.dodgeDashVec.z * dashSpeed;
    }
    this.dashFovPulse = 1.0;
    this.sound.playDodge();
    const dashCenter = this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.05, 0));
    this.vfx.spawnRing(dashCenter, this.armor.colors.glow, 4.6, 0.24);
    this.vfx.spawnAnamorphicFlare(dashCenter, this.armor.colors.glow, 6.2, 0.16);
    this.vfx.spawnDiamondShards(dashCenter, this.armor.colors.glow, 9, this.dodgeDashVec, 1.1);
    this.vfx.spawnInkSmoke(dashCenter, 4, 0.75, this.dodgeDashVec);
    return true;
  }

  consumeCombatEvents() {
    if (this.combatEvents.length === 0) return [];
    const copy = this.combatEvents.slice();
    this.combatEvents.length = 0;
    return copy;
  }

  fixedStep(dt, input, camera, enemies = []) {
    if (!this.armor) return;

    const cfg = CHARACTER_PHYSICS_CONFIG;
    this.prevPhysicsPos.copy(this.currPhysicsPos);
    this.powers.tick(this, dt);

    this.repulsorCooldown = Math.max(0, this.repulsorCooldown - dt);
    this.repulsorRecoilL = Math.max(0, this.repulsorRecoilL - dt * 6.5);
    this.repulsorRecoilR = Math.max(0, this.repulsorRecoilR - dt * 6.5);
    this.repulsorWhipL = Math.max(0, this.repulsorWhipL - dt * 4.8);
    this.repulsorWhipR = Math.max(0, this.repulsorWhipR - dt * 4.8);
    this.dashFovPulse = Math.max(0, this.dashFovPulse - dt * 2.8);
    this.unibeamCooldown = Math.max(0, this.unibeamCooldown - dt);
    this.overloadCooldown = this.overloadCooldown <= dt + 1e-9 ? 0 : this.overloadCooldown - dt;
    const previousChestTime = this.unibeamAnimTimer;
    this.unibeamAnimTimer = Math.max(0, previousChestTime - dt);
    if (this.overloadActive && !this.unibeamFired) {
      // Sample the moving reactor at fixed intervals instead of once per rendered frame.
      const left = this.unibeamAnimTimer - OVERLOAD.release;
      if (left > 0 && Math.floor((left + dt) * 10) > Math.floor(left * 10)) {
        this.vfx.spawnReactorCharge(this.getMuzzleWorldPos(true), this.armor.colors.glow);
      }
    }
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    this.singularityCooldown = Math.max(0, this.singularityCooldown - dt);
    this.multiversePoseTimer = Math.max(0, this.multiversePoseTimer - dt);
    this.skyDomePitchKick = Math.max(0, this.skyDomePitchKick - dt * 0.68);
    if (!this.weaponWheelOpen) this.boostChainTimer = Math.max(0, this.boostChainTimer - dt);
    if (this.visorDropTimer > 0) {
      this.visorDropTimer = Math.max(0, this.visorDropTimer - dt);
      if (!this.visorLockedEmitted && this.visorDropTimer <= this.visorDropDuration * 0.22) {
        this.visorLockedEmitted = true;
        const headPos = this.parts.head.getWorldPosition(new THREE.Vector3());
        const eyeCol = this.vfxProfile?.blastColor || this.armor.colors.glow;
        this.vfx.spawnSpark(headPos, eyeCol, 6);
        this.vfx.spawnAnamorphicFlare(headPos, eyeCol, 4.4, 0.14, camera.position);
        const reactor = this.getMuzzleWorldPos(true);
        this.vfx.spawnAnamorphicFlare(reactor, this.armor.colors.glow, 5.6, 0.22, camera.position);
        this.vfx.spawnRing?.(reactor, eyeCol, 1.65, 0.24, camera.position);
      }
    }
    if (this.mediumLandingTimer > 0) {
      this.mediumLandingTimer = Math.max(0, this.mediumLandingTimer - dt);
      if (this.mediumLandingTimer <= 0) this.mediumLandingMode = 'none';
    }
    this.missileAnimTimer = Math.max(0, this.missileAnimTimer - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.meleeTimer = Math.max(0, this.meleeTimer - dt);
    if (!this.weaponWheelOpen) this.meleeComboWindow = Math.max(0, this.meleeComboWindow - dt);
    if (!this.weaponWheelOpen && this.meleeBufferTimer > 0) {
      this.meleeBufferTimer = Math.max(0, this.meleeBufferTimer - dt);
      if (this.meleeCooldown <= 0 && !this.isDying && !this.aerialSlamActive) {
        const bufIn = this.meleeBufferedInput || { down: false };
        const bufTgt = this.meleeBufferedTarget;
        this.meleeBufferTimer = 0;
        this.triggerMelee(bufIn, bufTgt);
      }
    }
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    this.dodgeInvulnTimer = Math.max(0, this.dodgeInvulnTimer - dt);
    this.aimArmTimer = Math.max(0, this.aimArmTimer - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.4);
    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.superheroCrouch = Math.max(0, this.superheroCrouch - dt);
    this.takeoffAnimTimer = Math.max(0, this.takeoffAnimTimer - dt);
    this.respawnAnimTimer = Math.max(0, this.respawnAnimTimer - dt);
    if (this.isDying) {
      this.dyingTimer = Math.max(0, this.dyingTimer - dt);
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.takeoffFrames > 0) this.takeoffFrames -= 1;

    // Animation-synced firing events (damage fires right at animation climax)
    if (!this.overloadActive && this.unibeamAnimTimer > 0 && !this.unibeamFired && !this.isDying && this.unibeamAnimTimer <= 0.32) {
      this.unibeamFired = true;
      const aimBack = new THREE.Vector3(Math.sin(this.yaw), 0.15, Math.cos(this.yaw));
      this.triggerCameraShake(0.62, aimBack);
      const muzzlePos = this.getMuzzleWorldPos(true);
      this.vfx.spawnAnamorphicFlare(muzzlePos, this.armor.colors.glow, 9.5, 0.24);
      this.vfx.spawnInkSmoke(muzzlePos, 4, 0.85, aimBack);
      this.combatEvents.push({ type: 'unibeam', muzzle: muzzlePos });
    }
    if (this.missileAnimTimer > 0 && !this.missilesLaunched && !this.isDying && this.missileAnimTimer <= 0.32) {
      this.missilesLaunched = true;
      this.combatEvents.push({
        type: 'missiles', origins: this.getMissilePodWorldPositions(), targets: this.barrageTargets,
      });
      if (this.barrageTargets) this.skyDomePitchKick = 0.14;
      this.barrageTargets = null;
    }
    if (this.meleeTimer > 0 && !this.meleeHitTriggered && !this.isDying) {
      const elapsedMelee = this.meleeDuration - this.meleeTimer;
      if (elapsedMelee >= this.meleeHitAt) {
        this.meleeHitTriggered = true;
        const limbPos = this.getMeleeLimbWorldPos(this.meleeMode);
        const strikeFwd = new THREE.Vector3(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw));
        const arcCenter = this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.35, 0));
        const rollAng = this.meleeMode === 'jab' ? 0.35 : this.meleeMode === 'cross' ? -0.45 : this.meleeMode === 'spin' ? 0.08 : 0.85;
        const bladeCol = this.vfxProfile?.bladeColor || this.armor.colors.glow;
        this.vfx.spawnMeleeArc(arcCenter, strikeFwd, bladeCol, this.meleeMode === 'spin' || this.meleeMode === 'heavy' ? 1.35 : 0.95, rollAng, this.meleeMode === 'cross' ? -1 : 1);
        if (this.meleeMode === 'heavy' || this.meleeMode === 'spin' || this.meleeMode === 'kick') {
          this.vfx.spawnAnamorphicFlare(limbPos, bladeCol, 6.2, 0.16);
        }
        this.combatEvents.push({
          type: `melee_${this.meleeMode}`,
          origin: arcCenter,
          limbPos,
        });
      }
    }
    if (this.meleeTimer <= 0 && !this.aerialSlamActive) {
      this.meleeMode = 'none';
    }

    if (this.takeoffPendingLift && this.takeoffAnimTimer <= 0.25 && !this.isDying) {
      this.takeoffPendingLift = false;
      this.velocity.y = Math.max(this.velocity.y, 17.5);
      this.takeoffFrames = 5;
      this.grounded = false;
      this.vfx.spawnLandingDust(this.currPhysicsPos, 14, 0.9);
      this.vfx.spawnRing(
        this.currPhysicsPos.clone().add(new THREE.Vector3(0, 0.16, 0)),
        this.armor.colors.glow,
        6.2,
        0.34,
        null,
        true
      );
      this.sound.playExplosion(false);
    }

    if (this.grounded && !this.jetFlight && !this.isDying) {
      this.coyoteTimer = cfg.coyoteTime;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const camForward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const camRight = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fullAimDir = new THREE.Vector3(0, 0, -1).applyEuler(
      new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')
    );

    this.meteor.advance(dt);
    const activeInput = !this.meteor.phase && !this.isDying && this.respawnAnimTimer <= 0.45;
    const moveX = activeInput ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
    const moveZ = activeInput ? (input.forward ? 1 : 0) - (input.backward ? 1 : 0) : 0;
    const moveY = activeInput ? (input.up ? 1 : 0) - (input.down ? 1 : 0) : 0;
    const weightless = this.multiversePoseTimer > 0 && !this.aerialSlamActive && !this.meteor.phase;
    const hasInput = moveX !== 0 || moveZ !== 0 || moveY !== 0;

    this.guard.sync(this);

    // Airborne Shift engages supersonic jet boost; grounded Shift sprints
    const wantsAirBoost =
      activeInput && !this.aerialSlamActive && !this.guard.active && !this.grounded && input.boost && this.energy > 6 && (moveZ > 0 || this.jetFlight);
    if (wantsAirBoost && !this.boosting) {
      this.vfx.spawnRing(
        this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.4, 0)),
        this.armor.colors.glow,
        8.5,
        0.32,
        camera.position
      );
      this.jetFlight = true;
      this.takeoffPendingLift = false;
      this.jumpBufferTimer = 0;
      this.takeoffFrames = 3;
    }
    this.boosting = wantsAirBoost;

    if (this.guard.active) {
      this.energy = Math.max(0, this.energy - GUARD.energyPerSecond * dt);
      if (this.energy <= 0) this.guard.sync(this);
    } else if (this.boosting) {
      this.energy = Math.max(0, this.energy - 24 * dt);
    } else {
      this.energy = Math.min(this.maxEnergy, this.energy + this.armor.stats.energyRegen * dt);
    }

    const topSpeed = this.boosting ? this.armor.stats.boostSpeed : this.armor.stats.speed;
    let braking = false;

    if (this.meteor.phase) {
      this.meteor.move(dt, this, enemies);
    } else if (this.isDying) {
      this.velocity.x *= Math.exp(-4.5 * dt);
      this.velocity.z *= Math.exp(-4.5 * dt);
      if (this.grounded) {
        this.velocity.y = -2.0;
      } else {
        this.velocity.y -= cfg.gravity * dt;
      }
    } else if (this.jetFlight && !this.takeoffPendingLift) {
      const wishDir = new THREE.Vector3();
      wishDir.addScaledVector(fullAimDir, moveZ);
      wishDir.addScaledVector(camRight, moveX);
      wishDir.y += moveY * 0.85;
      if (this.boosting && !hasInput) {
        wishDir.copy(fullAimDir);
      }

      const curSpeed = this.velocity.length();
      // Braking when holding S (opposite travel) or descending/coasting intentionally without boost
      if (moveZ < 0 || (!hasInput && !this.boosting && curSpeed > cfg.flightHoverThreshold)) {
        braking = moveZ < 0;
      }

      if (wishDir.lengthSq() > 0.001) {
        wishDir.normalize();
        const accel = this.boosting
          ? cfg.flightBoostAccel
          : cfg.flightAccel * (this.armor.stats.speed / 62);
        this.velocity.addScaledVector(wishDir, accel * dt);
      } else {
        // Gentle hover gravity when coasting
        if (!weightless) this.velocity.y -= cfg.flightHoverGravity * dt;
      }

      // Aerodynamic energy exchange: gain speed in dives, bleed speed in steep climbs
      if (curSpeed > 2) {
        const diveSin = -this.velocity.y / curSpeed; // +1 diving straight down, -1 climbing straight up
        if (diveSin > 0.08) {
          this.velocity.addScaledVector(
            this.velocity.clone().normalize(),
            diveSin * cfg.flightDiveAccel * dt
          );
        } else if (diveSin < -0.1 && !this.boosting) {
          this.velocity.addScaledVector(
            this.velocity.clone().normalize(),
            diveSin * cfg.flightClimbDrag * dt
          );
        }
      }

      const drag = braking
        ? cfg.flightBrakeDrag
        : hasInput || this.boosting
          ? cfg.flightDrag
          : cfg.flightCoastDrag;
      this.velocity.multiplyScalar(Math.exp(-drag * dt));

      const maxCap = Math.max(topSpeed, cfg.flightDiveMaxSpeed * (this.boosting ? 1.0 : 0.82));
      if (this.velocity.length() > maxCap) {
        this.velocity.setLength(maxCap);
      }
    } else {
      // Ground locomotion: C = walk (4 m/s), default = run (9 m/s), Shift = sprint (14 m/s)
      const walking = input.down && this.grounded;
      const sprinting = input.boost && !walking && (moveX !== 0 || moveZ !== 0);
      const maxGroundSpeed = walking ? cfg.walkSpeed : sprinting ? cfg.sprintSpeed : cfg.runSpeed;

      const wishDir = new THREE.Vector3()
        .addScaledVector(camForward, moveZ)
        .addScaledVector(camRight, moveX);

      if (this.dodgeTimer > 0 && this.dodgeMode === 'ground_roll') {
        const rollEnv = Math.sin((1 - this.dodgeTimer / this.dodgeDuration) * Math.PI);
        const dashSpd = 12.0 + 9.0 * rollEnv;
        this.velocity.x = this.dodgeDashVec.x * dashSpd;
        this.velocity.z = this.dodgeDashVec.z * dashSpd;
      } else if (this.grounded && this.mediumLandingTimer > 0) {
        // Preserve horizontal landing roll/slide momentum across touchdown without deceleration snap
        const prog = 1 - this.mediumLandingTimer / Math.max(0.1, this.mediumLandingDuration);
        const keep = 1 - 0.18 * prog * prog;
        this.velocity.x = this.mediumLandingVel.x * keep + wishDir.x * 2.5;
        this.velocity.z = this.mediumLandingVel.z * keep + wishDir.z * 2.5;
        if (this.mediumLandingMode === 'slide' && Math.random() < 0.65) {
          this.vfx.spawnHeelSparks(this.currPhysicsPos, this.velocity, 3);
        }
      } else if (wishDir.lengthSq() > 0.001) {
        wishDir.normalize();
        const accel = this.grounded ? cfg.acceleration : cfg.airAcceleration;
        this.velocity.x = moveToward(this.velocity.x, wishDir.x * maxGroundSpeed, accel * dt);
        this.velocity.z = moveToward(this.velocity.z, wishDir.z * maxGroundSpeed, accel * dt);
      } else {
        const decel = this.grounded ? cfg.deceleration : cfg.airAcceleration * 0.45;
        this.velocity.x = moveToward(this.velocity.x, 0, decel * dt);
        this.velocity.z = moveToward(this.velocity.z, 0, decel * dt);
      }

      if (this.grounded && this.velocity.y <= 0) {
        this.velocity.y = -2.0;
      } else {
        if (!weightless) this.velocity.y -= cfg.gravity * dt;
      }

      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.velocity.y = Math.sqrt(2 * cfg.gravity * cfg.jumpHeight);
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.takeoffFrames = 3;
        this.grounded = false;
        this.landingSquatVel += 2.6;
      }
    }

    // Solve movement with Rapier KinematicCharacterController
    const incomingY = this.velocity.y;
    const desiredMove = {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    };

    this.powers.move(desiredMove);
    const allowSnapAndStep =
      !this.jetFlight && this.takeoffFrames === 0 && !this.takeoffPendingLift && this.velocity.y <= 0.1;
    const result = this.physics
      ? this.physics.moveCharacter(desiredMove, allowSnapAndStep, this.isDying ? 0 : cfg.waterLiftSpeed * dt)
      : {
          ...desiredMove,
          nextFeetX: this.currPhysicsPos.x + desiredMove.x,
          nextFeetY: this.currPhysicsPos.y + desiredMove.y,
          nextFeetZ: this.currPhysicsPos.z + desiredMove.z,
          grounded: this.grounded,
        };

    if (!this.physics && (this.aerialSlamActive || this.meteor.phase === 'dive') && result.nextFeetY <= 0) {
      result.nextFeetY = 0;
      result.grounded = true;
    }
    this.currPhysicsPos.set(result.nextFeetX, result.nextFeetY, result.nextFeetZ);

    const actualVx = result.x / dt;
    const actualVy = result.y / dt;
    const actualVz = result.z / dt;
    const horizDistMoved = Math.hypot(result.x, result.z);

    const horizDrop = Math.hypot(this.velocity.x - actualVx, this.velocity.z - actualVz);
    if (!this.powers.cast?.dashStep && !this.meteor.phase && horizDrop > 24 && !this.grounded && !this.isDying) {
      this.cameraShake = Math.max(this.cameraShake, 0.35);
      this.stumbleTimer = 0.28;
      this.vfx.spawnSpark(
        this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.3, 0)),
        '#ffd18a',
        8
      );
    }

    if (!this.powers.cast?.dashStep) {
      this.velocity.x = actualVx;
      this.velocity.z = actualVz;
    }
    if (this.jetFlight || !result.grounded) {
      this.velocity.y = actualVy;
    }

    if (result.waterHover) {
      if (this.meteor.phase === 'dive') this.meteor.cancelDive(this);
      if (this.aerialSlamActive) {
        this.aerialSlamActive = false;
        this.meleeMode = 'none';
        this.meleeTimer = 0;
      }
      this.jetFlight = true;
      this.takeoffPendingLift = false;
      this.jumpBufferTimer = this.coyoteTimer = 0;
      this.mediumLandingTimer = 0;
      this.mediumLandingMode = 'none';
      this.velocity.y = 0;
    }

    // Transfer downward flight to the landing solver at actual ground contact.
    const meteorImpact = this.meteor.phase === 'dive' && result.grounded;
    const flightContact = meteorImpact ||
      (this.jetFlight && !this.meteor.phase && !this.takeoffPendingLift && result.grounded && incomingY < -2) ||
      (this.aerialSlamActive && result.grounded);
    if (flightContact) {
      this.jetFlight = false;
      this.boosting = false;
    }

    this.grounded = this.jetFlight && !this.takeoffPendingLift ? false : result.grounded;

    if (!this.grounded) this.airTime += dt;

    // Mid-Air Micro-Jets (tapping A/D strafe or braking S mid-air)
    // Keep even a one-tick tap visible for the full ignition pulse.
    const airborne = !this.grounded && !this.isDying;
    const microTap = airborne && moveX !== 0 && moveX !== this.prevMoveX;
    this.microJetHold = airborne && moveX ? 0.16 : Math.max(0, this.microJetHold - dt);
    this.brakeHold = airborne && (braking || (moveZ < 0 && this.velocity.lengthSq() > 196))
      ? 0.2 : Math.max(0, this.brakeHold - dt);
    this.microJetDirX = airborne && this.microJetHold > 0 ? moveX || this.microJetDirX : 0;
    this.microJetBraking = airborne && this.brakeHold > 0;
    this.prevMoveX = moveX;
    if (!this.grounded && (this.microJetDirX !== 0 || this.microJetBraking)) {
      this.microJetSparkTimer -= dt;
      if (microTap || this.microJetSparkTimer <= 0) {
        this.microJetSparkTimer = microTap ? 0.1 : 0.16;
        const flareSide = this.microJetDirX < 0 ? 1 : -1;
        const burstSpot = this.currPhysicsPos.clone().add(
          new THREE.Vector3(camRight.x * flareSide * 0.45, 1.35, camRight.z * flareSide * 0.45)
        );
        this.vfx.spawnSpark(burstSpot, this.vfxProfile?.secondaryColor || '#5ce1ff', microTap ? 5 : 2);
      }
    }

    let heroContact = false;
    // Soft vs Momentum-Roll/Slide vs High-Speed Three-Point Hero Landing (3-Tier Landing System)
    if (
      meteorImpact ||
      (this.grounded && !this.wasGrounded && incomingY < -1 && !this.isDying) ||
      (this.aerialSlamActive && this.grounded && !this.isDying)
    ) {
      const wasAerialSlam = this.aerialSlamActive;
      this.aerialSlamActive = false;
      if (wasAerialSlam) this.meleeMode = 'none';
      const impactSpeed = Math.max(wasAerialSlam ? 32 : 0, -incomingY);
      const touchHoriz = Math.hypot(actualVx, actualVz);
      const isHeroLanding = meteorImpact || wasAerialSlam || impactSpeed > cfg.hardLandingSpeed;
      const isMediumLanding =
        !isHeroLanding &&
        (impactSpeed >= LANDING_TIERS.mediumSpeed || (touchHoriz >= LANDING_TIERS.mediumHorizSpeed && this.airTime > 0.35));
      const squatForce = THREE.MathUtils.clamp((impactSpeed - 3) / 22, 0.14, 0.65);
      this.landingSquatVel += squatForce * 9.5;

      if (isHeroLanding) {
        const intensity = meteorImpact ? 1.8 : Math.min(1.8, (impactSpeed - cfg.hardLandingSpeed) / 20 + 0.78);
        this.superheroCrouch = 0.95;
        heroContact = true;
        this.landingSquatVel = Math.max(this.landingSquatVel, 5.2);
        this.triggerCameraShake(cfg.hardLandingShake * intensity, new THREE.Vector3(actualVx, incomingY, actualVz));
        this.vfx.spawnHeroLanding(this.currPhysicsPos, this.vfxProfile?.blastColor || this.armor.colors.glow, intensity);
        this.physics?.applyRadialImpulse(this.currPhysicsPos, 18, 65 * intensity);
        this.sound.playExplosion(meteorImpact || wasAerialSlam);
        if (meteorImpact) {
          this.meteor.impact(this);
        } else if (wasAerialSlam) {
          this.combatEvents.push({
            type: 'melee_slam',
            origin: this.currPhysicsPos.clone(),
            intensity,
            hitstop: LANDING_TIERS.heroHitstop,
          });
        } else {
          this.combatEvents.push({
            type: 'hero_landing',
            origin: this.currPhysicsPos.clone(),
            intensity,
            hitstop: LANDING_TIERS.heroHitstop,
          });
          if (impactSpeed > COMBAT.landingDamageThreshold) {
            this.takeDamage(Math.round((impactSpeed - COMBAT.landingDamageOffset) * COMBAT.landingDamageScale));
          }
        }
      } else if (isMediumLanding) {
        // Momentum-preserving roll or heel-spark slide on medium speed touchdown
        const slideMode = touchHoriz >= 18.5 ? 'slide' : 'roll';
        this.mediumLandingMode = slideMode;
        this.mediumLandingDuration = slideMode === 'slide' ? LANDING_TIERS.slideDuration : LANDING_TIERS.rollDuration;
        this.mediumLandingTimer = this.mediumLandingDuration;
        this.mediumLandingVel.set(actualVx, 0, actualVz);
        if (touchHoriz < 0.5) {
          this.mediumLandingVel.set(-Math.sin(this.facingYaw) * 5, 0, -Math.cos(this.facingYaw) * 5);
        }
        this.velocity.x = this.mediumLandingVel.x;
        this.velocity.z = this.mediumLandingVel.z;
        this.vfx.spawnLandingDust(this.currPhysicsPos, 9, 0.6);
        this.vfx.spawnHeelSparks(this.currPhysicsPos, this.mediumLandingVel, 6);
        this.sound.playDodge();
        this.combatEvents.push({ type: 'medium_landing', mode: slideMode });
      } else {
        // Low-speed hover touchdown: subtle boot-thruster puff
        this.vfx.spawnLandingDust(this.currPhysicsPos, 6, 0.42);
        for (const foot of [this.parts.legL, this.parts.legR]) {
          const at = foot.foot.getWorldPosition(new THREE.Vector3());
          at.sub(this.position).add(this.currPhysicsPos);
          at.y = this.currPhysicsPos.y + 0.09;
          this.vfx.spawnRing?.(at, this.vfxProfile.ribbonColor, 0.58, 0.2, null, true);
          this.vfx.spawnSpark(at, this.vfxProfile.ribbonColor, 2);
        }
      }
      this.airTime = 0;
    } else if (this.grounded) {
      this.airTime = 0;
    }
    this.wasGrounded = this.grounded;

    // Fall-out-of-world respawn & arena containment
    if (this.currPhysicsPos.y < cfg.fallRespawnY) {
      this.teleportTo(this.spawnPos);
      this.jetFlight = false;
      this.grounded = true;
    } else {
      const cx = THREE.MathUtils.clamp(this.currPhysicsPos.x, -260, 390);
      const cz = THREE.MathUtils.clamp(this.currPhysicsPos.z, -270, 270);
      const cy = Math.min(this.currPhysicsPos.y, 260);
      if (
        cx !== this.currPhysicsPos.x ||
        cy !== this.currPhysicsPos.y ||
        cz !== this.currPhysicsPos.z
      ) {
        this.currPhysicsPos.set(cx, cy, cz);
        this.physics?.setPlayerFeetPosition(this.currPhysicsPos);
        if (cy >= 260 && this.velocity.y > 0) this.velocity.y = 0;
      }
    }

    // Spring-damper solver for landing knee compression
    const springForce = -110 * this.landingSquat - 16 * this.landingSquatVel;
    this.landingSquatVel += springForce * dt;
    this.landingSquat = THREE.MathUtils.clamp(
      this.landingSquat + this.landingSquatVel * dt,
      -0.08,
      0.55
    );

    // Smooth character facing: follow movement direction; turn toward aim only while firing
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const aiming = activeInput && (this.aimArmTimer > 0 || input.firing);
    if (horizSpeed > 0.4 && !this.isDying && this.dodgeTimer <= 0 && this.meleeTimer <= 0) {
      const moveYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
      this.facingYaw = lerpAngle(this.facingYaw, moveYaw, 1 - Math.exp(-12 * dt));
    } else if (aiming && this.dodgeTimer <= 0) {
      this.facingYaw = lerpAngle(this.facingYaw, this.yaw, 1 - Math.exp(-14 * dt));
    }

    const rawTurnRate = wrapAngle(this.facingYaw - this.prevFacingYaw) / Math.max(dt, 0.001);
    this.turnRate = THREE.MathUtils.lerp(
      this.turnRate,
      THREE.MathUtils.clamp(rawTurnRate, -6, 6),
      1 - Math.exp(-12 * dt)
    );
    this.prevFacingYaw = this.facingYaw;

    this.rig.rotation.y = this.facingYaw + Math.PI;
    const aimYawOffset = wrapAngle(this.yaw - this.facingYaw);

    const curSpeed = this.velocity.length();
    if (this.boosting || (!this.grounded && curSpeed > 28 && Math.abs(this.turnRate) > 0.8) || this.dodgeTimer > 0) {
      this.boostChainTimer = 1.45;
    }

    // Smooth 3 to 8 deg camera banking leaning into high-speed aerial turns & strafes
    const airFactor = !this.grounded && !this.isDying ? Math.min(1, Math.max(0, (curSpeed - 12) / 36)) : 0;
    const bend = THREE.MathUtils.clamp(-this.turnRate * 0.21 + moveX * 0.55, -1, 1);
    const targetBank = airFactor * THREE.MathUtils.degToRad(8) * bend;
    this.cameraBankRoll = THREE.MathUtils.lerp(
      this.cameraBankRoll,
      targetBank,
      1 - Math.exp(-(targetBank === 0 ? 5.5 : 8.5) * dt)
    );
    const rawAccelAlong =
      curSpeed > 2
        ? ((this.velocity.x - this.prevVel.x) * this.velocity.x +
            (this.velocity.y - this.prevVel.y) * this.velocity.y +
            (this.velocity.z - this.prevVel.z) * this.velocity.z) /
          (curSpeed * Math.max(dt, 0.001))
        : 0;
    this.accelAlongVel = THREE.MathUtils.lerp(
      this.accelAlongVel,
      rawAccelAlong,
      1 - Math.exp(-10 * dt)
    );

    this.prevVel.copy(this.velocity);

    this.animator.update(
      dt,
      {
        horizSpeed,
        horizDistMoved,
        velocityY: this.velocity.y,
        speed: curSpeed,
        grounded: this.grounded,
        jetFlight: this.jetFlight,
        boosting: this.boosting,
        braking,
        accelAlongVel: this.accelAlongVel,
        takeoffAnimTimer: this.takeoffAnimTimer,
        takeoffPendingLift: this.takeoffPendingLift,
        respawnProgress: this.respawnAnimTimer > 0 ? 1 - this.respawnAnimTimer / 0.85 : 1,
        respawnActive: this.respawnAnimTimer > 0,
        isDying: this.isDying,
        dyingProgress: this.isDying ? 1 - this.dyingTimer / 0.65 : 0,
        aiming,
        aimYawOffset,
        aimPitch: this.pitch,
        turnRate: this.turnRate,
        lateralMove: moveX,
        landingSquat: this.landingSquat,
        superheroCrouch: this.superheroCrouch,
        heroContact,
        stumbleTimer: this.stumbleTimer,
        hitLocalX: this.hitImpulseLocal.x,
        hitLocalZ: this.hitImpulseLocal.z,
        hurtFlash: this.hurtFlash,
        repulsorSide: this.repulsorSide,
        repulsorRecoilL: this.repulsorRecoilL,
        repulsorRecoilR: this.repulsorRecoilR,
        repulsorWhipL: this.repulsorWhipL,
        repulsorWhipR: this.repulsorWhipR,
        unibeamProgress: this.chestProgress,
        overloading: this.overloadActive,
        powerCast: this.powers.cast,
        unibeamActive: this.unibeamAnimTimer > 0,
        missileProgress: this.missileAnimTimer > 0 ? 1 - this.missileAnimTimer / 0.46 : 0,
        missileActive: this.missileAnimTimer > 0,
        meteorPhase: this.meteor.phase,
        guarding: this.guard.active,
        parrying: this.guard.flash > 0,
        meleeMode: this.meleeMode,
        meleeProgress:
          this.meleeTimer > 0 && this.meleeDuration > 0
            ? 1 - this.meleeTimer / this.meleeDuration
            : this.aerialSlamActive
              ? 0.5
              : 0,
        aerialSlamActive: this.aerialSlamActive,
        dodgeActive: this.dodgeTimer > 0,
        dodgeMode: this.dodgeMode,
        dodgeProgress:
          this.dodgeTimer > 0 && this.dodgeDuration > 0 ? 1 - this.dodgeTimer / this.dodgeDuration : 0,
        dodgeDir: this.dodgeDir,
        mediumLandingMode: this.mediumLandingMode,
        mediumLandingProgress:
          this.mediumLandingTimer > 0 && this.mediumLandingDuration > 0
            ? 1 - this.mediumLandingTimer / this.mediumLandingDuration
            : 0,
        multiversePoseActive: this.multiversePoseTimer > 0,
        shiftProgress: 1 - Math.min(1, this.multiversePoseTimer / MULTIVERSE.poseDuration),
        skyDomeLockActive: this.skyDomeLockActive,
        visorDropProgress:
          this.visorDropTimer > 0 && this.visorDropDuration > 0
            ? 1 - this.visorDropTimer / this.visorDropDuration
            : 1,
        microJetDirX: this.microJetDirX,
        microJetBraking: this.microJetBraking,
        isNanotechSuit: Boolean(this.vfxProfile?.morphWings),
        vfxProfile: this.vfxProfile,
        maxFlightSpeed: this.armor.stats.speed,
        walkSpeed: cfg.walkSpeed,
        runSpeed: cfg.runSpeed,
        sprintSpeed: cfg.sprintSpeed,
        flightHoverThreshold: cfg.flightHoverThreshold,
        flightHorizontalSpeed: cfg.flightHorizontalSpeed,
        flightMaxBankRad: cfg.flightMaxBankRad,
        flightTurnBankScale: cfg.flightTurnBankScale,
        thrusterMinScale: cfg.thrusterMinScale,
        thrusterMaxScale: cfg.thrusterMaxScale,
      },
      this.parts,
      this.rig,
      this.materials
    );

    this.powers.afterPose(this);

    // Sample after animation. In a multi-step frame the rendered root can
    // still be several metres behind the physics capsule during fast flight.
    if (this.overloadActive && !this.unibeamFired && !this.isDying && this.unibeamAnimTimer <= OVERLOAD.release + 1e-9) {
      this.unibeamFired = true;
      const muzzle = this.getMuzzleWorldPos(true).sub(this.position).add(this.currPhysicsPos);
      this.triggerCameraShake(0.82, new THREE.Vector3(Math.sin(this.yaw), 0.15, Math.cos(this.yaw)));
      this.vfx.spawnAnamorphicFlare(muzzle, this.armor.colors.glow, 5.2, 0.24);
      this.combatEvents.push({ type: 'overload', muzzle });
    }
    if (this.unibeamAnimTimer === 0) this.overloadActive = false;

    const speed = this.velocity.length();
    const speedRatio = speed / Math.max(1, this.armor.stats.speed);
    this.coreLight.intensity = this.grounded ? 2.1 : 2.3 + Math.min(1.6, speedRatio * 1.2);
    this.backLight.intensity = this.boosting ? 3.4 : this.grounded ? 2.2 : 2.6;

    this.sound.setThrusterLevel(
      this.grounded ? 0 : Math.min(1.4, speedRatio),
      this.boosting,
      this.grounded ? 0 : speed
    );

    if (!this.powers.cloak && !this.grounded && (speed > 2.0 || this.jetFlight || this.dodgeTimer > 0)) {
      this.trailTimer += dt;
      const interval = this.boosting || this.dodgeTimer > 0 ? 0.016 : speed > 12 ? 0.032 : 0.06;
      if (this.trailTimer >= interval) {
        this.trailTimer = 0;
        const pL = new THREE.Vector3();
        const pR = new THREE.Vector3();
        this.parts.legL.bootFlame.getWorldPosition(pL);
        this.parts.legR.bootFlame.getWorldPosition(pR);
        const velDir = speed > 0.5 ? this.velocity.clone().normalize() : new THREE.Vector3(0, 1, 0);
        const trailSize = this.boosting || this.dodgeTimer > 0 ? 0.36 : speed > 12 ? 0.2 : 0.12;
        const ribbonCol = this.vfxProfile?.ribbonColor || this.armor.colors.glow;
        const palmSecCol = this.vfxProfile?.secondaryColor || this.armor.colors.secondary || '#ffd166';
        this.vfx.spawnTrail(pL, ribbonCol, trailSize, velDir, true);
        this.vfx.spawnTrail(pR, ribbonCol, trailSize, velDir, true);

        // Emit short ribbons from both palms during hover, ascent & flight when not aiming
        if (this.aimArmTimer <= 0) {
          const hL = new THREE.Vector3();
          const hR = new THREE.Vector3();
          this.parts.armL.palmGlow.getWorldPosition(hL);
          this.parts.armR.palmGlow.getWorldPosition(hR);
          this.vfx.spawnTrail(hL, palmSecCol, trailSize * 0.72, velDir, true);
          this.vfx.spawnTrail(hR, palmSecCol, trailSize * 0.72, velDir, true);
        }

        if (this.boosting || this.dodgeTimer > 0) {
          const burstPos = this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.4, 0));
          this.vfx.spawnDiamondShards(burstPos, this.vfxProfile?.blastColor || this.armor.colors.glow, 2, velDir.clone().negate(), 0.75);
          if (Math.random() < 0.45) {
            this.vfx.spawnInkSmoke(burstPos, 1, 0.55, velDir, this.vfxProfile?.smokeTint || null);
          }
        }

        if (speed > cfg.streakMinSpeed || this.boosting) {
          const streakInt = (Math.max(0, speed - cfg.streakMinSpeed) / 55) + (this.boosting ? 0.75 : 0);
          const count = this.boosting ? 2 : 1;
          for (let sIdx = 0; sIdx < count; sIdx++) {
            this.vfx.spawnSpeedStreak(
              this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.8, 0)),
              velDir,
              this.boosting ? '#fff4e0' : this.armor.colors.glow,
              streakInt
            );
          }
        }
      }
    }
  }

  applyInterpolation(alpha) {
    this.position.lerpVectors(this.prevPhysicsPos, this.currPhysicsPos, alpha);
  }
}
