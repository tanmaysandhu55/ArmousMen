import * as THREE from 'three';
import { buildSculptedSuitRig, applySuitAppearance } from './suitModel.js';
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
  constructor(scene, vfx, sound, physics = null) {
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

    // Measure true unscaled suit height (excluding thruster flames) for dynamic capsule sizing
    this.parts.legL.bootFlame.visible = false;
    this.parts.legR.bootFlame.visible = false;
    this.parts.armL.palmFlame.visible = false;
    this.parts.armR.palmFlame.visible = false;
    this.rig.updateMatrixWorld(true);
    const rigBox = new THREE.Box3().setFromObject(this.rig);
    this.baseRigHeight = Math.max(2.0, rigBox.max.y - rigBox.min.y);

    this.coreLight = new THREE.PointLight('#5ce1ff', 1.45, 14, 1.6);
    this.coreLight.position.set(0, 1.7, 0.9);
    this.root.add(this.coreLight);

    this.backLight = new THREE.PointLight('#ffb985', 1.25, 11, 1.6);
    this.backLight.position.set(0, 1.85, 1.3);
    this.root.add(this.backLight);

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
    this.hp = 120;
    this.maxHp = 120;
    this.energy = 100;
    this.maxEnergy = 100;

    this.repulsorCooldown = 0;
    this.unibeamCooldown = 0;
    this.unibeamMaxCd = 6.5;
    this.missileCooldown = 0;
    this.missileMaxCd = 4.5;
    this.aimArmTimer = 0;
    this.alternateHand = false;
    this.trailTimer = 0;
    this.hurtFlash = 0;
    this.cameraShake = 0;
    this.lastSpaceTime = 0;
    this.prevVel = new THREE.Vector3();

    // Landing spring-damper state
    this.landingSquat = 0;
    this.landingSquatVel = 0;
    this.superheroCrouch = 0;
    this.stumbleTimer = 0;
    this.turnRate = 0;
    this.takeoffAnimTimer = 0;
    this.accelAlongVel = 0;
  }

  initPhysics(physics, spawnPos) {
    this.physics = physics;
    this.spawnPos.copy(spawnPos);
    const bulk = this.armor?.frame?.bulk ?? 1.0;
    this.physics.createPlayerController(spawnPos, this.baseRigHeight, bulk);
    this.prevPhysicsPos.copy(spawnPos);
    this.currPhysicsPos.copy(spawnPos);
  }

  applyArmor(armor) {
    this.armor = armor;
    applySuitAppearance(this.rig, this.materials, this.parts, armor.colors, armor.frame);
    this.coreLight.color.set(armor.colors.glow);

    const bulk = armor.frame?.bulk ?? 1.0;
    this.physics?.rebuildPlayerCapsule(this.baseRigHeight, bulk);

    const prevRatio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.maxHp = armor.stats.maxHp;
    this.hp = Math.max(1, Math.round(this.maxHp * prevRatio));
  }

  reset(spawnPos) {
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
    this.repulsorCooldown = 0;
    this.unibeamCooldown = 0;
    this.missileCooldown = 0;
    this.aimArmTimer = 0;
    this.hurtFlash = 0;
    this.cameraShake = 0;
    this.landingSquat = 0;
    this.landingSquatVel = 0;
    this.superheroCrouch = 0;
    this.stumbleTimer = 0;
    this.turnRate = 0;
    this.takeoffAnimTimer = 0;
    this.accelAlongVel = 0;
    this.rig.rotation.set(0, Math.PI, 0);
    this.animator.reset();

    if (this.physics) {
      this.physics.clearRagdoll();
      this.physics.setPlayerEnabled(true);
      this.physics.setPlayerFeetPosition(spawnPos);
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
    const now = performance.now();
    if (now - this.lastSpaceTime < 290) {
      // Double-tap toggles flight AND clears any buffered jump
      this.jetFlight = !this.jetFlight;
      this.jumpBufferTimer = 0;
      if (this.jetFlight) {
        this.coyoteTimer = 0;
        this.takeoffFrames = 4;
        if (this.grounded) {
          this.velocity.y = Math.max(this.velocity.y, 16);
          this.takeoffAnimTimer = 0.28;
          this.grounded = false;
        }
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
    this.jetFlight = !this.jetFlight;
    this.jumpBufferTimer = 0;
    if (this.jetFlight) {
      this.coyoteTimer = 0;
      this.takeoffFrames = 4;
      if (this.grounded) {
        this.velocity.y = Math.max(this.velocity.y, 16);
        this.takeoffAnimTimer = 0.28;
        this.grounded = false;
      }
    }
  }

  takeDamage(amount, impulseDir = null) {
    this.hp = Math.max(0, this.hp - amount);
    this.hurtFlash = 0.25;
    this.cameraShake = Math.max(this.cameraShake, 0.55);
    this.stumbleTimer = 0.32;
    if (impulseDir) {
      this.velocity.x += impulseDir.x * 24;
      this.velocity.y = Math.max(this.velocity.y, 7.5);
      this.velocity.z += impulseDir.z * 24;
      this.takeoffFrames = 3;
      this.grounded = false;
    }
  }

  getAimDirection(camera) {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  }

  getMuzzleWorldPos(useChest = false) {
    const v = new THREE.Vector3();
    if (useChest) {
      this.parts.reactorCore.getWorldPosition(v);
      return v;
    }
    this.alternateHand = !this.alternateHand;
    const arm = this.alternateHand ? this.parts.armL : this.parts.armR;
    arm.palmGlow.getWorldPosition(v);
    return v;
  }

  fixedStep(dt, input, camera) {
    if (!this.armor) return;

    const cfg = CHARACTER_PHYSICS_CONFIG;
    this.prevPhysicsPos.copy(this.currPhysicsPos);

    this.repulsorCooldown = Math.max(0, this.repulsorCooldown - dt);
    this.unibeamCooldown = Math.max(0, this.unibeamCooldown - dt);
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    this.aimArmTimer = Math.max(0, this.aimArmTimer - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);
    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.superheroCrouch = Math.max(0, this.superheroCrouch - dt);
    this.takeoffAnimTimer = Math.max(0, this.takeoffAnimTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.takeoffFrames > 0) this.takeoffFrames -= 1;

    if (this.grounded && !this.jetFlight) {
      this.coyoteTimer = cfg.coyoteTime;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const camForward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const camRight = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fullAimDir = new THREE.Vector3(0, 0, -1).applyEuler(
      new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')
    );

    const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveY = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    const hasInput = moveX !== 0 || moveZ !== 0 || moveY !== 0;

    // Airborne Shift engages supersonic jet boost; grounded Shift sprints
    const wantsAirBoost =
      !this.grounded && input.boost && this.energy > 6 && (moveZ > 0 || this.jetFlight);
    if (wantsAirBoost && !this.boosting) {
      this.vfx.spawnRing(
        this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.4, 0)),
        this.armor.colors.glow,
        8.5,
        0.32,
        camera.position
      );
      this.jetFlight = true;
      this.jumpBufferTimer = 0;
      this.takeoffFrames = 3;
    }
    this.boosting = wantsAirBoost;

    if (this.boosting) {
      this.energy = Math.max(0, this.energy - 24 * dt);
    } else {
      this.energy = Math.min(this.maxEnergy, this.energy + this.armor.stats.energyRegen * dt);
    }

    const topSpeed = this.boosting ? this.armor.stats.boostSpeed : this.armor.stats.speed;
    let braking = false;

    if (this.jetFlight) {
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
        this.velocity.y -= cfg.flightHoverGravity * dt;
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

      if (wishDir.lengthSq() > 0.001) {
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
        this.velocity.y -= cfg.gravity * dt;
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
    const desiredMove = {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    };

    const allowSnapAndStep = !this.jetFlight && this.takeoffFrames === 0 && this.velocity.y <= 0.1;
    const result = this.physics
      ? this.physics.moveCharacter(desiredMove, allowSnapAndStep)
      : {
          ...desiredMove,
          nextFeetX: this.currPhysicsPos.x + desiredMove.x,
          nextFeetY: this.currPhysicsPos.y + desiredMove.y,
          nextFeetZ: this.currPhysicsPos.z + desiredMove.z,
          grounded: this.grounded,
        };

    this.currPhysicsPos.set(result.nextFeetX, result.nextFeetY, result.nextFeetZ);

    const actualVx = result.x / dt;
    const actualVy = result.y / dt;
    const actualVz = result.z / dt;
    const horizDistMoved = Math.hypot(result.x, result.z);

    const horizDrop = Math.hypot(this.velocity.x - actualVx, this.velocity.z - actualVz);
    if (horizDrop > 24 && !this.grounded) {
      this.cameraShake = Math.max(this.cameraShake, 0.35);
      this.stumbleTimer = 0.28;
      this.vfx.spawnSpark(
        this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.3, 0)),
        '#ffd18a',
        8
      );
    }

    this.velocity.x = actualVx;
    this.velocity.z = actualVz;
    if (this.jetFlight || !result.grounded) {
      this.velocity.y = actualVy;
    }

    this.grounded = this.jetFlight ? false : result.grounded;

    // Landing impact physics (shake + dust on hard landings)
    if (this.grounded && !this.wasGrounded && this.prevVel.y < -5) {
      const impactSpeed = Math.abs(this.prevVel.y);
      const squatForce = THREE.MathUtils.clamp((impactSpeed - 4) / 22, 0.16, 0.62);
      this.landingSquatVel += squatForce * 9.5;

      if (impactSpeed > cfg.hardLandingSpeed) {
        const intensity = Math.min(1.8, (impactSpeed - cfg.hardLandingSpeed) / 22 + 0.65);
        this.cameraShake = Math.max(this.cameraShake, cfg.hardLandingShake * intensity);
        this.vfx.spawnLandingDust(
          this.currPhysicsPos,
          Math.round(cfg.hardLandingDustCount * Math.min(1.5, intensity)),
          intensity
        );
        this.vfx.spawnRing(
          this.currPhysicsPos.clone().add(new THREE.Vector3(0, 0.25, 0)),
          this.armor.colors.glow,
          6.5 * intensity,
          0.35
        );
        this.physics?.applyRadialImpulse(this.currPhysicsPos, 16, 55 * intensity);
        this.sound.playExplosion(false);
      }

      if (impactSpeed > 22) {
        const impact = Math.min(1.6, impactSpeed / 36);
        this.superheroCrouch = 0.52;
        this.vfx.spawnSpark(this.currPhysicsPos, this.armor.colors.glow, 12);
      }

      if (impactSpeed > 38) {
        this.takeDamage(Math.round((impactSpeed - 36) * 0.8));
      }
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
    const aiming = this.aimArmTimer > 0 || input.firing;
    if (horizSpeed > 0.4) {
      const moveYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
      this.facingYaw = lerpAngle(this.facingYaw, moveYaw, 1 - Math.exp(-12 * dt));
    } else if (aiming) {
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
        aiming,
        aimYawOffset,
        aimPitch: this.pitch,
        turnRate: this.turnRate,
        lateralMove: moveX,
        landingSquat: this.landingSquat,
        superheroCrouch: this.superheroCrouch,
        stumbleTimer: this.stumbleTimer,
        hurtFlash: this.hurtFlash,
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

    const speed = this.velocity.length();
    const speedRatio = speed / Math.max(1, this.armor.stats.speed);
    this.coreLight.intensity = this.grounded ? 2.0 : 2.2 + Math.min(2.6, speedRatio * 1.8);

    this.sound.setThrusterLevel(
      this.grounded ? 0 : Math.min(1.4, speedRatio),
      this.boosting,
      this.grounded ? 0 : speed
    );

    if (!this.grounded && (speed > 12 || this.boosting)) {
      this.trailTimer += dt;
      const interval = this.boosting ? 0.02 : 0.038;
      if (this.trailTimer >= interval) {
        this.trailTimer = 0;
        const pL = new THREE.Vector3();
        const pR = new THREE.Vector3();
        this.parts.legL.bootFlame.getWorldPosition(pL);
        this.parts.legR.bootFlame.getWorldPosition(pR);
        const velDir = speed > 0.5 ? this.velocity.clone().normalize() : new THREE.Vector3(0, 1, 0);
        this.vfx.spawnTrail(pL, this.armor.colors.glow, this.boosting ? 0.34 : 0.2, velDir);
        this.vfx.spawnTrail(pR, this.armor.colors.glow, this.boosting ? 0.34 : 0.2, velDir);

        if (speed > cfg.streakMinSpeed) {
          const streakInt = (speed - cfg.streakMinSpeed) / 60 + (this.boosting ? 0.45 : 0);
          this.vfx.spawnSpeedStreak(
            this.currPhysicsPos.clone().add(new THREE.Vector3(0, 1.8, 0)),
            velDir,
            this.armor.colors.glow,
            streakInt
          );
        }
      }
    }
  }

  applyInterpolation(alpha) {
    this.position.lerpVectors(this.prevPhysicsPos, this.currPhysicsPos, alpha);
  }
}
