import * as THREE from 'three';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Frame-rate independent underdamped spring integrator (substepped <= 1/120s)
 * so transitions overshoot slightly and blend with zero snapping.
 */
function stepSpring(spring, target, omega, zeta, dt) {
  const maxStep = 1 / 120;
  let remaining = Math.min(dt, 0.05);
  while (remaining > 1e-6) {
    const h = Math.min(remaining, maxStep);
    const accel = omega * omega * (target - spring.val) - 2 * zeta * omega * spring.vel;
    spring.vel += accel * h;
    spring.val += spring.vel * h;
    remaining -= h;
  }
  return spring.val;
}

function makeSpring(initial = 0) {
  return { val: initial, vel: 0 };
}

const CHANNEL_DEFAULTS = {
  rigPitch: 0,
  rigRoll: 0,
  pelvisY: 1.02,
  pelvisYaw: 0,
  pelvisRoll: 0,
  spinePitch: 0,
  spineYaw: 0,
  spineRoll: 0,
  chestPitch: 0,
  chestYaw: 0,
  chestRoll: 0,
  headX: 0,
  headY: 0,
  armLX: 0,
  armRX: 0,
  armLZ: 0.15,
  armRZ: -0.15,
  elbowL: -0.24,
  elbowR: -0.24,
  handLX: 0,
  handRX: 0,
  hipL: 0,
  hipR: 0,
  kneeL: 0.08,
  kneeR: 0.08,
  ankleL: 0,
  ankleR: 0,
  footLX: 0,
  footRX: 0,
};

/**
 * Continuous procedural animation state machine driving every skeleton joint:
 * IDLE (breathing + head scan), WALK, RUN, SPRINT, TAKEOFF (coil -> burst -> lift),
 * JUMP, FALL, HOVER, FLIGHT, BOOST, BANK, ASCEND, DIVE, LAND_SOFT, LAND_HERO,
 * HIT reaction, DEAD collapse, and RESPAWN power-up.
 */
export class ProceduralAnimator {
  constructor() {
    this.stridePhase = 0;
    this.idlePhase = 0;
    this.headScanPhase = 0;
    this.hoverPhase = 0;
    this.tremorPhase = 0;

    this.currentState = 'IDLE';

    // Continuous normalized state blend weights (always smoothed, never popped)
    this.airWeight = 0;
    this.jumpRiseWeight = 0;
    this.fallWeight = 0;
    this.landSoftWeight = 0;
    this.landHeroWeight = 0;
    this.takeoffWeight = 0;
    this.flightWeight = 0;
    this.aimWeight = 0;
    this.hitWeight = 0;
    this.deadWeight = 0;
    this.respawnWeight = 0;

    this.springs = {};
    for (const [k, v] of Object.entries(CHANNEL_DEFAULTS)) {
      this.springs[k] = makeSpring(v);
    }
  }

  reset() {
    this.stridePhase = 0;
    this.idlePhase = 0;
    this.headScanPhase = 0;
    this.hoverPhase = 0;
    this.tremorPhase = 0;
    this.currentState = 'IDLE';

    this.airWeight = 0;
    this.jumpRiseWeight = 0;
    this.fallWeight = 0;
    this.landSoftWeight = 0;
    this.landHeroWeight = 0;
    this.takeoffWeight = 0;
    this.flightWeight = 0;
    this.aimWeight = 0;
    this.hitWeight = 0;
    this.deadWeight = 0;
    this.respawnWeight = 0;

    for (const [k, v] of Object.entries(CHANNEL_DEFAULTS)) {
      this.springs[k].val = v;
      this.springs[k].vel = 0;
    }
  }

  /**
   * Lightweight idle animation for the Hall of Armor menu showcase.
   */
  updateIdle(dt, parts, rig, materials) {
    this.update(
      dt,
      {
        horizSpeed: 0,
        horizDistMoved: 0,
        velocityY: 0,
        speed: 0,
        grounded: true,
        jetFlight: false,
        boosting: false,
        braking: false,
        accelAlongVel: 0,
        takeoffAnimTimer: 0,
        takeoffPendingLift: false,
        respawnProgress: 1,
        respawnActive: false,
        isDying: false,
        dyingProgress: 0,
        aiming: false,
        aimYawOffset: 0,
        aimPitch: 0,
        turnRate: 0,
        lateralMove: 0,
        landingSquat: 0,
        superheroCrouch: 0,
        stumbleTimer: 0,
        hitLocalX: 0,
        hitLocalZ: 0,
        hurtFlash: 0,
        maxFlightSpeed: 62,
        walkSpeed: 4,
        runSpeed: 9,
        sprintSpeed: 14,
        flightHoverThreshold: 10,
        flightHorizontalSpeed: 56,
        flightMaxBankRad: 0.68,
        flightTurnBankScale: 0.16,
        thrusterMinScale: 0.55,
        thrusterMaxScale: 2.4,
      },
      parts,
      rig,
      materials,
      true
    );
  }

  update(dt, state, parts, rig, materials, preserveRigYaw = false) {
    const {
      horizSpeed = 0,
      horizDistMoved = 0,
      velocityY = 0,
      speed = 0,
      grounded = true,
      jetFlight = false,
      boosting = false,
      braking = false,
      accelAlongVel = 0,
      takeoffAnimTimer = 0,
      takeoffPendingLift = false,
      respawnProgress = 1,
      respawnActive = false,
      isDying = false,
      dyingProgress = 0,
      aiming = false,
      aimYawOffset = 0,
      aimPitch = 0,
      turnRate = 0,
      lateralMove = 0,
      landingSquat = 0,
      superheroCrouch = 0,
      heroContact = false,
      stumbleTimer = 0,
      hitLocalX = 0,
      hitLocalZ = 0,
      hurtFlash = 0,
      repulsorSide = 'R',
      repulsorRecoilL = 0,
      repulsorRecoilR = 0,
      repulsorWhipL = 0,
      repulsorWhipR = 0,
      unibeamProgress = 0,
      unibeamActive = false,
      overloading = false,
      powerCast = null,
      missileProgress = 0,
      missileActive = false,
      meteorPhase = null,
      guarding = false,
      parrying = false,
      grip = null,
      meleeMode = 'none',
      weaponStyle = null,
      meleeProgress = 0,
      aerialSlamActive = false,
      dodgeActive = false,
      dodgeMode = 'ground_roll',
      dodgeProgress = 0,
      dodgeDir = 1,
      mediumLandingMode = 'none',
      mediumLandingProgress = 0,
      multiversePoseActive = false,
      shiftProgress = 0,
      skyDomeLockActive = false,
      visorDropProgress = 1,
      microJetDirX = 0,
      microJetBraking = false,
      isNanotechSuit = false,
      vfxProfile = null,
      maxFlightSpeed = 62,
      walkSpeed = 4,
      runSpeed = 9,
      sprintSpeed = 14,
      flightHoverThreshold = 10,
      flightHorizontalSpeed = 56,
      flightMaxBankRad = 0.68,
      flightTurnBankScale = 0.16,
      thrusterMinScale = 0.55,
      thrusterMaxScale = 2.4,
    } = state;

    const blendRate = 1 - Math.exp(-12 * dt);
    const fastBlend = 1 - Math.exp(-20 * dt);

    // 1. Resolve semantic state label & continuous weights
    const activeFlight = jetFlight && !takeoffPendingLift && !isDying;
    const isTakingOff = takeoffAnimTimer > 0.01 && !isDying;
    const isRising = !grounded && !activeFlight && !isDying && velocityY > 1.2;
    const isFalling = !grounded && !activeFlight && !isDying && velocityY <= 1.2;
    const isHeroLanding = grounded && superheroCrouch > 0 && !isDying;
    const isSoftLanding = grounded && !isHeroLanding && landingSquat > 0.03 && !isDying;

    this.airWeight = THREE.MathUtils.lerp(this.airWeight, grounded || activeFlight ? 0 : 1, blendRate);
    this.flightWeight = THREE.MathUtils.lerp(this.flightWeight, activeFlight ? 1 : 0, blendRate);
    this.takeoffWeight = THREE.MathUtils.lerp(this.takeoffWeight, isTakingOff ? 1 : 0, fastBlend);
    this.aimWeight = THREE.MathUtils.lerp(this.aimWeight, aiming && !isDying ? 1 : 0, fastBlend);
    this.jumpRiseWeight = THREE.MathUtils.lerp(this.jumpRiseWeight, isRising ? 1 : 0, blendRate);
    this.fallWeight = THREE.MathUtils.lerp(this.fallWeight, isFalling ? 1 : 0, blendRate);
    this.landHeroWeight = THREE.MathUtils.lerp(
      this.landHeroWeight,
      isHeroLanding ? smoothstep(0.0, 0.42, superheroCrouch) : 0,
      fastBlend
    );
    if (heroContact) {
      this.landHeroWeight = 1;
      this.flightWeight = this.airWeight = this.takeoffWeight = 0;
    }
    this.landSoftWeight = THREE.MathUtils.lerp(
      this.landSoftWeight,
      isSoftLanding ? clamp01(landingSquat * 2.2) : 0,
      fastBlend
    );
    this.hitWeight = THREE.MathUtils.lerp(
      this.hitWeight,
      stumbleTimer > 0 && !isDying ? clamp01(stumbleTimer / 0.22) : 0,
      fastBlend
    );
    this.deadWeight = THREE.MathUtils.lerp(this.deadWeight, isDying ? 1 : 0, fastBlend);
    this.respawnWeight = THREE.MathUtils.lerp(
      this.respawnWeight,
      respawnActive && !isDying ? 1 : 0,
      fastBlend
    );

    if (isDying) this.currentState = 'DEAD';
    else if (respawnActive) this.currentState = 'RESPAWN';
    else if (isHeroLanding) this.currentState = 'LAND_HERO';
    else if (isTakingOff) this.currentState = 'TAKEOFF';
    else if (activeFlight) {
      if (boosting) this.currentState = 'BOOST';
      else if (speed < flightHoverThreshold) this.currentState = 'HOVER';
      else if (velocityY > 12) this.currentState = 'ASCEND';
      else if (velocityY < -12) this.currentState = 'DIVE';
      else if (Math.abs(turnRate) > 1.2) this.currentState = 'BANK';
      else this.currentState = 'FLIGHT';
    } else if (!grounded) {
      this.currentState = velocityY > 1.2 ? 'JUMP' : 'FALL';
    } else if (isSoftLanding) {
      this.currentState = 'LAND_SOFT';
    } else if (horizSpeed > sprintSpeed - 1.5) {
      this.currentState = 'SPRINT';
    } else if (horizSpeed > walkSpeed + 1.2) {
      this.currentState = 'RUN';
    } else if (horizSpeed > 0.35) {
      this.currentState = 'WALK';
    } else {
      this.currentState = 'IDLE';
    }

    this.idlePhase += dt * 2.0;
    this.headScanPhase += dt * 0.72;
    this.hoverPhase += dt * 2.8;
    this.tremorPhase += dt * 36.0;

    // -------------------------------------------------------------------------
    // 2. GROUND POSE (Idle breathing + head look, Walk, Run, Sprint)
    // -------------------------------------------------------------------------
    const moveWeight = smoothstep(0.25, 1.35, horizSpeed);
    const walkToRun = smoothstep(walkSpeed + 0.5, runSpeed, horizSpeed);
    const runToSprint = smoothstep(runSpeed + 0.5, sprintSpeed, horizSpeed);

    if (grounded && horizDistMoved > 0.0005 && !isHeroLanding) {
      const cycleLen = THREE.MathUtils.lerp(
        2.55,
        THREE.MathUtils.lerp(4.05, 5.2, runToSprint),
        walkToRun
      );
      this.stridePhase += (horizDistMoved / cycleLen) * Math.PI * 2;
    }

    const sSin = Math.sin(this.stridePhase);
    const sCos = Math.cos(this.stridePhase);
    const idleW = (1 - moveWeight) * (1 - this.airWeight) * (1 - this.flightWeight);
    const breathWave = Math.sin(this.idlePhase);
    const idleBreath = breathWave * 0.022 * idleW;
    const idleChestBreath = (breathWave * 0.5 + 0.5) * 0.045 * idleW;
    const idleHeadScanY = Math.sin(this.headScanPhase) * 0.22 * idleW * (1 - this.aimWeight);
    const idleHeadScanX = Math.sin(this.headScanPhase * 1.7) * 0.055 * idleW;

    const hipAmp =
      THREE.MathUtils.lerp(0.46, THREE.MathUtils.lerp(0.88, 1.18, runToSprint), walkToRun) *
      moveWeight;
    const backBendPhaseL = Math.max(0, Math.sin(this.stridePhase - 0.65));
    const backBendPhaseR = Math.max(0, Math.sin(this.stridePhase + Math.PI - 0.65));
    const frontSwingL = Math.max(0, -sSin);
    const frontSwingR = Math.max(0, sSin);
    const maxKneeAmp =
      THREE.MathUtils.lerp(0.68, THREE.MathUtils.lerp(1.22, 1.58, runToSprint), walkToRun) *
      moveWeight;

    let tRigPitch = 0;
    let tRigRoll = THREE.MathUtils.clamp(-turnRate * 0.1 * moveWeight, -0.28, 0.28);
    let tPelvisY = 1.02 + Math.abs(sSin) * THREE.MathUtils.lerp(0.032, THREE.MathUtils.lerp(0.08, 0.125, runToSprint), walkToRun) * moveWeight + idleBreath;
    let tPelvisYaw = sSin * (0.1 + 0.16 * walkToRun) * moveWeight;
    let tSpinePitch = THREE.MathUtils.lerp(0.08, THREE.MathUtils.lerp(0.28, 0.54, runToSprint), walkToRun) * moveWeight - idleChestBreath * 0.5;
    let tSpineYaw = -tPelvisYaw * 0.95;
    let tSpineRoll = THREE.MathUtils.clamp(-turnRate * 0.09, -0.28, 0.28);
    let tChestPitch = 0.1 * runToSprint * moveWeight + idleChestBreath;
    let tChestYaw = 0;
    let tChestRoll = 0;
    let tHeadX = THREE.MathUtils.clamp(
      -aimPitch * (0.3 + 0.45 * this.aimWeight) - 0.32 * runToSprint * moveWeight + idleHeadScanX - idleChestBreath * 0.4,
      -0.6,
      0.55
    );
    let tHeadY = THREE.MathUtils.clamp(
      aimYawOffset * (1 - this.aimWeight * 0.7) * 0.4 + idleHeadScanY,
      -0.55,
      0.55
    );

    const armAmp = THREE.MathUtils.lerp(0.42, THREE.MathUtils.lerp(0.88, 1.15, runToSprint), walkToRun) * moveWeight;
    const baseElbow = THREE.MathUtils.lerp(-0.18, THREE.MathUtils.lerp(-0.44, THREE.MathUtils.lerp(-1.05, -1.45, runToSprint), walkToRun), moveWeight);
    let tArmLX = sSin * armAmp + Math.sin(this.idlePhase * 0.9) * 0.03 * idleW;
    let tArmRX = -sSin * armAmp - Math.sin(this.idlePhase * 0.9) * 0.03 * idleW;
    let tArmLZ = 0.15 + breathWave * 0.025 * idleW;
    let tArmRZ = -0.15 - breathWave * 0.025 * idleW;
    let tElbowL = baseElbow - Math.max(0, -sSin) * 0.22 * moveWeight;
    let tElbowR = baseElbow - Math.max(0, sSin) * 0.22 * moveWeight;
    let tHandLX = -0.12 * moveWeight;
    let tHandRX = -0.12 * moveWeight;

    let tHipL = -sSin * hipAmp;
    let tHipR = sSin * hipAmp;
    let tKneeL = 0.08 + backBendPhaseL * maxKneeAmp + frontSwingL * 0.28 * walkToRun * moveWeight;
    let tKneeR = 0.08 + backBendPhaseR * maxKneeAmp + frontSwingR * 0.28 * walkToRun * moveWeight;
    let tAnkleL = sCos * 0.22 * moveWeight;
    let tAnkleR = -sCos * 0.22 * moveWeight;
    let tFootLX = -sSin * 0.26 * moveWeight;
    let tFootRX = sSin * 0.26 * moveWeight;

    // -------------------------------------------------------------------------
    // 3. JUMP & FALL BLEND
    // -------------------------------------------------------------------------
    if (this.airWeight > 0.001) {
      const airNorm = this.jumpRiseWeight + this.fallWeight + 0.0001;
      const wJump = this.jumpRiseWeight / airNorm;
      const wFall = this.fallWeight / airNorm;

      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 1.02, this.airWeight);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.08 * wJump - 0.12 * wFall, this.airWeight);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.82 * wJump - 0.36 * wFall, this.airWeight);
      tHipR = THREE.MathUtils.lerp(tHipR, 0.34 * wJump - 0.18 * wFall, this.airWeight);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 1.28 * wJump + 0.72 * wFall, this.airWeight);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 0.36 * wJump + 0.54 * wFall, this.airWeight);
      tAnkleL = THREE.MathUtils.lerp(tAnkleL, 0.25, this.airWeight);
      tAnkleR = THREE.MathUtils.lerp(tAnkleR, 0.25, this.airWeight);
      tFootLX = THREE.MathUtils.lerp(tFootLX, 0.32 * wJump + 0.18 * wFall, this.airWeight);
      tFootRX = THREE.MathUtils.lerp(tFootRX, 0.28 * wJump + 0.14 * wFall, this.airWeight);
      tArmLX = THREE.MathUtils.lerp(tArmLX, 0.45 * wJump - 0.42 * wFall, this.airWeight);
      tArmRX = THREE.MathUtils.lerp(tArmRX, -1.05 * wJump - 0.42 * wFall, this.airWeight);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.24 * wJump + 0.72 * wFall, this.airWeight);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.24 * wJump - 0.72 * wFall, this.airWeight);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.55 * wJump - 0.45 * wFall, this.airWeight);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.85 * wJump - 0.45 * wFall, this.airWeight);
    }

    // -------------------------------------------------------------------------
    // 4. SOFT LANDING vs THREE-POINT HERO LANDING
    // -------------------------------------------------------------------------
    if (this.landSoftWeight > 0.001) {
      const sw = this.landSoftWeight;
      const squat = clamp01(landingSquat * 1.8);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 1.02 - squat * 0.48, sw);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.18 + squat * 0.36, sw);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.45 * squat, sw);
      tHipR = THREE.MathUtils.lerp(tHipR, -0.45 * squat, sw);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 0.25 + squat * 1.15, sw);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 0.25 + squat * 1.15, sw);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.35 + squat * 0.25, sw);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.35 - squat * 0.25, sw);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.55, sw);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.55, sw);
    }

    if (this.landHeroWeight > 0.001) {
      // Iconic three-point superhero landing: left leg bent forward, right knee tucked low,
      // right fist slammed into the ground, left arm swept back high, head raised looking forward.
      const hw = this.landHeroWeight;
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.52, hw);
      tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, 0.32, hw);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.68, hw);
      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, -0.38, hw);
      tChestPitch = THREE.MathUtils.lerp(tChestPitch, 0.16, hw);
      tHeadX = THREE.MathUtils.lerp(tHeadX, -0.52, hw);
      tHeadY = THREE.MathUtils.lerp(tHeadY, 0.3, hw);

      tHipL = THREE.MathUtils.lerp(tHipL, -1.16, hw);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 1.72, hw);
      tFootLX = THREE.MathUtils.lerp(tFootLX, -0.45, hw);

      tHipR = THREE.MathUtils.lerp(tHipR, 0.48, hw);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 1.32, hw);
      tFootRX = THREE.MathUtils.lerp(tFootRX, 0.4, hw);

      tArmRX = THREE.MathUtils.lerp(tArmRX, -1.12, hw);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.14, hw);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.16, hw);
      tHandRX = THREE.MathUtils.lerp(tHandRX, 0.32, hw);

      tArmLX = THREE.MathUtils.lerp(tArmLX, 0.96, hw);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.56, hw);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.38, hw);
      tHandLX = THREE.MathUtils.lerp(tHandLX, -0.2, hw);
    }

    // Momentum-Preserving Medium Landing: Forward Combat Roll OR Heel-Spark Slide
    let mediumRollPitchAdd = 0;
    if (mediumLandingMode !== 'none' && !isDying) {
      const mEnv = Math.sin(clamp01(mediumLandingProgress) * Math.PI);
      if (mediumLandingMode === 'roll') {
        mediumRollPitchAdd = smoothstep(0.02, 0.92, mediumLandingProgress) * Math.PI * 2;
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.68, mEnv);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.72, mEnv);
        tHeadX = THREE.MathUtils.lerp(tHeadX, 0.55, mEnv);
        tHipL = THREE.MathUtils.lerp(tHipL, -1.25, mEnv);
        tHipR = THREE.MathUtils.lerp(tHipR, -1.15, mEnv);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 1.95, mEnv);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 1.85, mEnv);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -0.82, mEnv);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -0.82, mEnv);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -1.6, mEnv);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -1.6, mEnv);
      } else {
        // Sleek heel-spark momentum slide leaning back into friction
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.62, mEnv);
        tRigPitch = THREE.MathUtils.lerp(tRigPitch, -0.34, mEnv);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.18, mEnv);
        tHeadX = THREE.MathUtils.lerp(tHeadX, 0.24, mEnv);
        tHipL = THREE.MathUtils.lerp(tHipL, -0.92, mEnv);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 0.36, mEnv);
        tFootLX = THREE.MathUtils.lerp(tFootLX, -0.32, mEnv);
        tHipR = THREE.MathUtils.lerp(tHipR, 0.34, mEnv);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 1.24, mEnv);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.64, mEnv);
        tArmRX = THREE.MathUtils.lerp(tArmRX, 0.56, mEnv);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.62, mEnv);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.62, mEnv);
      }
    }

    // -------------------------------------------------------------------------
    // 5. FLIGHT & STABILIZING HOVER (blended via this.flightWeight — zero snap!)
    // -------------------------------------------------------------------------
    let brakeStrength = 0;
    let speedNorm = 0;
    if (this.flightWeight > 0.001) {
      const fw = this.flightWeight;
      const hoverThresh = flightHoverThreshold;
      const horizFull = flightHorizontalSpeed;

      brakeStrength = clamp01(
        (braking ? 1.0 : 0.0) + clamp01((-accelAlongVel - 16) / 38) * 0.9
      );
      speedNorm = smoothstep(hoverThresh, horizFull, speed);
      const fullSpeedW = smoothstep(horizFull * 0.85, maxFlightSpeed * 1.18, speed) * (1 - brakeStrength);
      const cruiseW = clamp01(speedNorm - fullSpeedW) * (1 - brakeStrength);
      const hoverW = clamp01(1 - speedNorm) * (1 - brakeStrength * 0.6);

      const climbW = smoothstep(5, 36, velocityY);
      const diveW = smoothstep(5, 42, -velocityY);
      const turnInput = THREE.MathUtils.clamp(turnRate * 0.32 + lateralMove * 0.65, -1.4, 1.4);
      const turnAbs = clamp01(Math.abs(turnInput));

      const hBob = Math.sin(this.hoverPhase) * 0.14;
      const hBalanceL = Math.sin(this.hoverPhase * 0.85) * 0.09;
      const hBalanceR = Math.cos(this.hoverPhase * 0.95) * 0.09;
      const tremorAmp = fullSpeedW * (boosting ? 0.065 : 0.04);
      const tremorA = Math.sin(this.tremorPhase) * tremorAmp;
      const tremorB = Math.cos(this.tremorPhase * 1.17) * tremorAmp;

      const fRigPitch = THREE.MathUtils.clamp(
        hoverW * 0.04 +
          cruiseW * 0.92 +
          fullSpeedW * 1.36 +
          brakeStrength * -0.24 +
          diveW * 0.24 -
          climbW * 0.24,
        -0.38,
        1.46
      );
      const fRigRoll = THREE.MathUtils.clamp(
        -turnRate * flightTurnBankScale + lateralMove * 0.44,
        -flightMaxBankRad,
        flightMaxBankRad
      );

      const fPelvisY = 1.02 + hoverW * hBob;
      const fPelvisYaw = turnInput * 0.18;
      const fSpinePitch =
        hoverW * 0.04 +
        cruiseW * -0.18 +
        fullSpeedW * -0.28 +
        brakeStrength * 0.22 +
        climbW * -0.24 +
        diveW * 0.16;
      const fChestPitch =
        cruiseW * -0.12 + fullSpeedW * -0.18 + climbW * -0.16 + diveW * 0.12;
      const fSpineYaw = turnInput * 0.24;
      const fChestYaw = turnInput * 0.34;
      const fSpineRoll = -turnInput * 0.12;
      const fChestRoll = -turnInput * 0.14;

      const fHeadX = THREE.MathUtils.clamp(
        hoverW * 0.06 +
          cruiseW * -0.44 +
          fullSpeedW * -0.7 +
          brakeStrength * 0.22 -
          climbW * 0.22 +
          diveW * 0.24 -
          aimPitch * 0.35,
        -0.85,
        0.45
      );
      const fHeadY = THREE.MathUtils.clamp(turnInput * 0.48, -0.62, 0.62);

      let fArmLX =
        hoverW * (-0.28 + hBalanceL) +
        cruiseW * 0.62 +
        fullSpeedW * (0.78 + tremorA) +
        brakeStrength * -0.78 +
        climbW * 0.32 +
        diveW * 0.22;
      let fArmRX =
        hoverW * (-0.24 + hBalanceR) +
        cruiseW * 0.62 +
        fullSpeedW * (boosting ? -1.52 : 0.78 + tremorB) +
        brakeStrength * -0.78 +
        climbW * 0.32 +
        diveW * 0.22;
      let fArmLZ =
        hoverW * (1.06 + hBalanceL * 0.6) +
        cruiseW * 0.34 +
        fullSpeedW * 0.2 +
        brakeStrength * 0.96 -
        diveW * 0.14;
      let fArmRZ =
        hoverW * (-1.06 + hBalanceR * 0.6) +
        cruiseW * -0.34 +
        fullSpeedW * (boosting ? -0.1 : -0.2) +
        brakeStrength * -0.96 +
        diveW * 0.14;
      let fElbowL =
        hoverW * -0.76 +
        cruiseW * -0.28 +
        fullSpeedW * (-0.18 + tremorB) +
        brakeStrength * -0.32;
      let fElbowR =
        hoverW * -0.76 +
        cruiseW * -0.28 +
        fullSpeedW * (boosting ? -0.06 : -0.18 + tremorA) +
        brakeStrength * -0.32;

      if (turnAbs > 0.02) {
        if (turnInput < 0) {
          fArmRZ += turnAbs * 0.22;
          fElbowR -= turnAbs * 0.68;
          fArmLZ += turnAbs * 0.52;
          fElbowL = THREE.MathUtils.lerp(fElbowL, -0.1, turnAbs);
        } else {
          fArmLZ -= turnAbs * 0.22;
          fElbowL -= turnAbs * 0.68;
          fArmRZ -= turnAbs * 0.52;
          fElbowR = THREE.MathUtils.lerp(fElbowR, -0.1, turnAbs);
        }
      }

      // Stabilizing hand vectoring in hover vs swept streamlined wrists at speed
      const fHandLX = hoverW * (0.48 + hBalanceL * 0.4) + brakeStrength * -0.4;
      const fHandRX = hoverW * (0.48 + hBalanceR * 0.4) + brakeStrength * -0.4;

      const fHipL =
        hoverW * (0.04 + hBalanceL * 0.4) +
        cruiseW * (-0.16 + turnAbs * 0.14) +
        fullSpeedW * (0.02 + tremorA) +
        brakeStrength * -0.78;
      const fHipR =
        hoverW * (-0.64 + hBalanceR * 0.4) +
        cruiseW * (0.28 + turnAbs * 0.16) +
        fullSpeedW * (0.08 + tremorB) +
        brakeStrength * -0.54;
      let fKneeL =
        hoverW * 0.18 +
        cruiseW * 0.14 +
        fullSpeedW * (0.04 + Math.abs(tremorB)) +
        brakeStrength * 0.28;
      let fKneeR =
        hoverW * 1.12 +
        cruiseW * (0.78 + turnAbs * 0.28) +
        fullSpeedW * (0.14 + Math.abs(tremorA)) +
        brakeStrength * 0.46;

      if (turnAbs > 0.02) {
        if (turnInput < 0) fKneeR += turnAbs * 0.34;
        else fKneeL += turnAbs * 0.34;
      }

      const fAnkleL = hoverW * 0.32 + cruiseW * 0.16 + fullSpeedW * 0.22 + brakeStrength * -0.4;
      const fAnkleR = hoverW * 0.38 + cruiseW * 0.24 + fullSpeedW * 0.24 + brakeStrength * -0.35;
      const fFootLX = hoverW * 0.34 + cruiseW * 0.18 + fullSpeedW * 0.32 + brakeStrength * -0.25;
      const fFootRX = hoverW * 0.38 + cruiseW * 0.26 + fullSpeedW * 0.32 + brakeStrength * -0.22;

      tRigPitch = THREE.MathUtils.lerp(tRigPitch, fRigPitch, fw);
      tRigRoll = THREE.MathUtils.lerp(tRigRoll, fRigRoll, fw);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, fPelvisY, fw);
      tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, fPelvisYaw, fw);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, fSpinePitch, fw);
      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, fSpineYaw, fw);
      tSpineRoll = THREE.MathUtils.lerp(tSpineRoll, fSpineRoll, fw);
      tChestPitch = THREE.MathUtils.lerp(tChestPitch, fChestPitch, fw);
      tChestYaw = THREE.MathUtils.lerp(tChestYaw, fChestYaw, fw);
      tChestRoll = THREE.MathUtils.lerp(tChestRoll, fChestRoll, fw);
      tHeadX = THREE.MathUtils.lerp(tHeadX, fHeadX, fw);
      tHeadY = THREE.MathUtils.lerp(tHeadY, fHeadY, fw);
      tArmLX = THREE.MathUtils.lerp(tArmLX, fArmLX, fw);
      tArmRX = THREE.MathUtils.lerp(tArmRX, fArmRX, fw);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, fArmLZ, fw);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, fArmRZ, fw);
      tElbowL = THREE.MathUtils.lerp(tElbowL, fElbowL, fw);
      tElbowR = THREE.MathUtils.lerp(tElbowR, fElbowR, fw);
      tHandLX = THREE.MathUtils.lerp(tHandLX, fHandLX, fw);
      tHandRX = THREE.MathUtils.lerp(tHandRX, fHandRX, fw);
      tHipL = THREE.MathUtils.lerp(tHipL, fHipL, fw);
      tHipR = THREE.MathUtils.lerp(tHipR, fHipR, fw);
      tKneeL = THREE.MathUtils.lerp(tKneeL, fKneeL, fw);
      tKneeR = THREE.MathUtils.lerp(tKneeR, fKneeR, fw);
      tAnkleL = THREE.MathUtils.lerp(tAnkleL, fAnkleL, fw);
      tAnkleR = THREE.MathUtils.lerp(tAnkleR, fAnkleR, fw);
      tFootLX = THREE.MathUtils.lerp(tFootLX, fFootLX, fw);
      tFootRX = THREE.MathUtils.lerp(tFootRX, fFootRX, fw);
    }

    // -------------------------------------------------------------------------
    // 6. TAKEOFF OVERLAY (Crouch Coil -> Explosive Thruster Burst -> Lift)
    // -------------------------------------------------------------------------
    let takeoffCoil = 0;
    let takeoffBurst = 0;
    if (this.takeoffWeight > 0.001) {
      const tw = this.takeoffWeight;
      if (takeoffAnimTimer > 0.25) {
        takeoffCoil = clamp01((0.36 - takeoffAnimTimer) / 0.11);
      } else {
        takeoffBurst = clamp01(takeoffAnimTimer / 0.25);
      }

      if (takeoffCoil > 0.01) {
        const cw = tw * takeoffCoil;
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.72, cw);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.42, cw);
        tHeadX = THREE.MathUtils.lerp(tHeadX, -0.34, cw);
        tHipL = THREE.MathUtils.lerp(tHipL, -0.72, cw);
        tHipR = THREE.MathUtils.lerp(tHipR, -0.62, cw);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 1.24, cw);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 1.16, cw);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.45, cw);
        tArmRX = THREE.MathUtils.lerp(tArmRX, 0.45, cw);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.56, cw);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.56, cw);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.65, cw);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.65, cw);
      } else if (takeoffBurst > 0.01) {
        const bw = tw * takeoffBurst;
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 1.06, bw);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.14, bw);
        tHeadX = THREE.MathUtils.lerp(tHeadX, -0.22, bw);
        tHipL = THREE.MathUtils.lerp(tHipL, 0.08, bw);
        tHipR = THREE.MathUtils.lerp(tHipR, -0.12, bw);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 0.08, bw);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 0.34, bw);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.42, bw);
        tArmRX = THREE.MathUtils.lerp(tArmRX, 0.42, bw);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.54, bw);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.54, bw);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.18, bw);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.18, bw);
      }
    }

    // -------------------------------------------------------------------------
    // 7. PHASE 3 COMBAT ANIMATIONS (Repulsor Windup+Lunge, Unibeam Orbital, 4-Hit Blades, Dodge)
    // -------------------------------------------------------------------------
    if (this.aimWeight > 0.001 && !unibeamActive && meleeMode === 'none' && !dodgeActive) {
      const aw = this.aimWeight * (1 - this.deadWeight);
      if (this.flightWeight < 0.35) {
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, aimYawOffset, aw);
      }
      const aimShoulderX = -Math.PI / 2 - aimPitch * 0.78;
      const dualAim = repulsorRecoilL > 0.05 && repulsorRecoilR > 0.05;
      const useL = dualAim || repulsorSide === 'L';
      const useR = dualAim || repulsorSide === 'R';

      // Dramatic windup pull-back behind hip (whip 1.0->0.72) snapping into deep forward lunge (0.72->0)
      const windL = smoothstep(0.66, 0.98, repulsorWhipL);
      const lungeL = smoothstep(0.05, 0.7, repulsorWhipL) * (1 - windL);
      const windR = smoothstep(0.66, 0.98, repulsorWhipR);
      const lungeR = smoothstep(0.05, 0.7, repulsorWhipR) * (1 - windR);

      if (useL) {
        const targetShX = aimShoulderX + windL * 2.15 + repulsorRecoilL * 0.22 - lungeL * 0.14;
        const targetElb = -0.04 - windL * 1.38 - repulsorRecoilL * 0.32;
        tArmLX = THREE.MathUtils.lerp(tArmLX, targetShX, aw);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.08 + windL * 0.34 + repulsorRecoilL * 0.12, aw);
        tElbowL = THREE.MathUtils.lerp(tElbowL, targetElb, aw);
        tHandLX = THREE.MathUtils.lerp(tHandLX, 0.44 - windL * 0.2 - repulsorRecoilL * 0.26, aw);
      }
      if (useR) {
        const targetShX = aimShoulderX + windR * 2.15 + repulsorRecoilR * 0.22 - lungeR * 0.14;
        const targetElb = -0.04 - windR * 1.38 - repulsorRecoilR * 0.32;
        tArmRX = THREE.MathUtils.lerp(tArmRX, targetShX, aw);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.08 - windR * 0.34 - repulsorRecoilR * 0.12, aw);
        tElbowR = THREE.MathUtils.lerp(tElbowR, targetElb, aw);
        tHandRX = THREE.MathUtils.lerp(tHandRX, 0.44 - windR * 0.2 - repulsorRecoilR * 0.26, aw);
      }
      const twistShift = (windL - lungeL * 0.75) * 0.42 - (windR - lungeR * 0.75) * 0.42;
      tSpineYaw += twistShift * aw;
      tSpinePitch += (lungeL + lungeR) * 0.18 * aw;
    }

    // Chest Unibeam: Wide grounded stance + Tilted Orbital Ring charge (0..0.38) -> Beam Eruption (0.38..0.82)
    let unibeamCharge = 0;
    let totalUnibeamW = 0;
    if (unibeamActive && !isDying) {
      const chargeW = smoothstep(0.0, 0.22, unibeamProgress) * (1 - smoothstep(0.36, 0.46, unibeamProgress));
      const beamW = smoothstep(0.32, 0.4, unibeamProgress) * (1 - smoothstep(0.75, 0.98, unibeamProgress));
      unibeamCharge = clamp01(Math.max(chargeW, beamW * 1.15));
      totalUnibeamW = clamp01(chargeW + beamW);

      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, aimYawOffset * 0.85, totalUnibeamW);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.88, totalUnibeamW);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.34, totalUnibeamW);
      tHipR = THREE.MathUtils.lerp(tHipR, 0.32, totalUnibeamW);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 0.56, totalUnibeamW);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 0.48, totalUnibeamW);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.14 * chargeW - 0.42 * beamW, totalUnibeamW);
      tChestPitch = THREE.MathUtils.lerp(tChestPitch, -0.24 * (chargeW + beamW), totalUnibeamW);
      tHeadX = THREE.MathUtils.lerp(tHeadX, 0.18 - aimPitch * 0.45, totalUnibeamW);
      tArmLX = THREE.MathUtils.lerp(tArmLX, 0.38 * chargeW + 0.65 * beamW, totalUnibeamW);
      tArmRX = THREE.MathUtils.lerp(tArmRX, 0.38 * chargeW + 0.65 * beamW, totalUnibeamW);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.96 * chargeW + 1.18 * beamW, totalUnibeamW);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.96 * chargeW - 1.18 * beamW, totalUnibeamW);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.92 * chargeW - 0.25 * beamW, totalUnibeamW);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.92 * chargeW - 0.25 * beamW, totalUnibeamW);
      if (overloading) {
        // Draw the forearms across the reactor, then throw both arms open.
        tArmLX -= 1.36 * chargeW;
        tArmRX -= 1.36 * chargeW;
        tArmLZ -= 1.27 * chargeW;
        tArmRZ += 1.27 * chargeW;
        tChestPitch += 0.34 * chargeW - 0.12 * beamW;
        unibeamCharge *= 1.4;
      }
    }

    // Homing Missiles: Shoulder pods hinge open & lock stance
    let podOpenAmount = 0;
    if (missileActive && !isDying) {
      podOpenAmount = smoothstep(0.0, 0.28, missileProgress) * (1 - smoothstep(0.72, 1.0, missileProgress));
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, tSpinePitch - 0.16, podOpenAmount);
      tArmLZ += 0.22 * podOpenAmount;
      tArmRZ -= 0.22 * podOpenAmount;
    }

    // Apply full turns outside the spring so recovery never unwinds a 360.
    let turnOffset = 0;
    let tPelvisRoll = 0;
    if (meleeMode !== 'none' && !isDying) {
      const strikeEnv = Math.sin(clamp01(meleeProgress) * Math.PI);
      const snapStrike = smoothstep(0.06, 0.32, meleeProgress) * (1 - smoothstep(0.68, 1.0, meleeProgress));
      if (meleeMode === 'launch' || meleeMode === 'pursuit' || meleeMode === 'axe') {
        const launch = meleeMode === 'launch';
        const axe = meleeMode === 'axe';
        const load = smoothstep(0, 0.17, meleeProgress) * (1 - smoothstep(0.69, 1, meleeProgress));
        const strike = smoothstep(0.16, axe ? 0.39 : 0.51, meleeProgress);
        // Counter-rotate the shoulders against the hips as the striking limb unfolds.
        tRigPitch *= 1 - load;
        tRigRoll *= 1 - load;
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, (launch ? 1 : -1) * (0.52 - 0.84 * strike), load);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, (launch ? 1 : -1) * (0.41 - 0.66 * strike), load);
        tChestYaw *= 1 - load;
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch,
          launch ? 0.52 - 0.84 * strike : axe ? -0.44 + 0.89 * strike : 0.42, load);
        tHeadX = THREE.MathUtils.lerp(tHeadX, axe ? 0.32 : -0.3, load);
        if (launch) {
          const bend = 0.73 - 0.57 * strike;
          tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.78 + 0.23 * strike, load);
          tHipL = THREE.MathUtils.lerp(tHipL, -bend, load);
          tHipR = THREE.MathUtils.lerp(tHipR, -bend, load);
          tKneeL = THREE.MathUtils.lerp(tKneeL, 2 * bend, load);
          tKneeR = THREE.MathUtils.lerp(tKneeR, 2 * bend, load);
          tArmRX = THREE.MathUtils.lerp(tArmRX, 0.57 - 2.72 * strike, load);
          tElbowR = THREE.MathUtils.lerp(tElbowR, -1.26 + 0.86 * strike, load);
          tArmRZ = THREE.MathUtils.lerp(tArmRZ, 0.31 - 0.47 * strike, load);
          tArmLX = THREE.MathUtils.lerp(tArmLX, -0.86 + strike, load);
          tElbowL = THREE.MathUtils.lerp(tElbowL, -1.62, load);
        } else if (!axe) {
          // Tuck one knee under the jet-assisted cross, trail the other boot.
          tHipL = THREE.MathUtils.lerp(tHipL, 0.88, load);
          tHipR = THREE.MathUtils.lerp(tHipR, -1.21, load);
          tKneeR = THREE.MathUtils.lerp(tKneeR, 1.89, load);
          tKneeL = THREE.MathUtils.lerp(tKneeL, 0.4, load);
          tArmLX = THREE.MathUtils.lerp(tArmLX, 0.19 - 2.33 * strike, load);
          tArmLZ = THREE.MathUtils.lerp(tArmLZ, -0.8 + 0.96 * strike, load);
          tElbowL = THREE.MathUtils.lerp(tElbowL, -1.52 * (1 - strike), load);
          tArmRX = THREE.MathUtils.lerp(tArmRX, 0.89, load);
          tElbowR = THREE.MathUtils.lerp(tElbowR, -0.82, load);
        } else {
          // Bring the extended heel down from above the visor.
          tHipR = THREE.MathUtils.lerp(tHipR, -2.83 + 1.98 * strike, load);
          tKneeR = THREE.MathUtils.lerp(tKneeR, 0.09, load);
          tHipL = THREE.MathUtils.lerp(tHipL, -0.44, load);
          tKneeL = THREE.MathUtils.lerp(tKneeL, 1.49, load);
          tArmLX = THREE.MathUtils.lerp(tArmLX, -0.73, load);
          tArmRX = THREE.MathUtils.lerp(tArmRX, 0.46, load);
          tArmLZ = THREE.MathUtils.lerp(tArmLZ, -1.16, load);
          tArmRZ = THREE.MathUtils.lerp(tArmRZ, 0.94, load);
        }
      } else if (meleeMode === 'jab') {
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, -0.58, snapStrike);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, -0.85, snapStrike);
        tChestYaw = THREE.MathUtils.lerp(tChestYaw, -0.42, snapStrike);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.3, snapStrike);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -1.68, snapStrike);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, -0.24, snapStrike);
        tElbowL = THREE.MathUtils.lerp(tElbowL, 0.0, snapStrike);
        tHandLX = THREE.MathUtils.lerp(tHandLX, 0.45, snapStrike);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -0.95, snapStrike);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -1.55, snapStrike);
      } else if (meleeMode === 'cross') {
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, 0.68, snapStrike);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, 0.96, snapStrike);
        tChestYaw = THREE.MathUtils.lerp(tChestYaw, 0.54, snapStrike);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.34, snapStrike);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -1.72, snapStrike);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, 0.52, snapStrike);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.14, snapStrike);
        tHandRX = THREE.MathUtils.lerp(tHandRX, 0.48, snapStrike);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.42, snapStrike);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -1.45, snapStrike);
      } else if (meleeMode === 'heavy') {
        const windup = clamp01(1 - meleeProgress / 0.34) * smoothstep(0.0, 0.14, meleeProgress);
        const uppercut = smoothstep(0.22, 0.5, meleeProgress) * (1 - smoothstep(0.76, 1.0, meleeProgress));
        const mix = clamp01(windup + uppercut);
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.72 * windup + 1.14 * uppercut, mix);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.48 * windup - 0.38 * uppercut, mix);
        tChestPitch = THREE.MathUtils.lerp(tChestPitch, -0.24 * uppercut, uppercut);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.85 * windup - 2.42 * uppercut, mix);
        tArmRX = THREE.MathUtils.lerp(tArmRX, 0.85 * windup - 2.42 * uppercut, mix);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.38, uppercut);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.38, uppercut);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.08, uppercut);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.08, uppercut);
      } else if (meleeMode === 'sweep' || meleeMode === 'rising') {
        // Load the outside shoulder, cut across the body, then carry the
        // weight into the stance that starts the selected fourth beat.
        const low = meleeMode === 'sweep';
        const load = smoothstep(0, 0.11, meleeProgress);
        const cut = smoothstep(0.11, 0.34, meleeProgress);
        const weight = load * (1 - smoothstep(0.68, 1, meleeProgress));
        const twist = (low ? 1 : -1) * (cut * 1.55 - 0.72);
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, twist * 0.5, weight);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, twist * 0.52, weight);
        tHeadY -= weight * twist * 0.65;
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, low ? 0.81 : 0.82 + cut * 0.19, weight);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, low ? 0.44 : 0.47 - cut * 0.65, weight);
        tSpineRoll += (low ? -0.19 : 0.16) * weight;
        const bend = low ? 0.65 : 0.62 - cut * 0.45;
        tHipL = THREE.MathUtils.lerp(tHipL, -bend, weight);
        tHipR = THREE.MathUtils.lerp(tHipR, -bend, weight);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 2 * bend, weight);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 2 * bend, weight);
        tArmLX = THREE.MathUtils.lerp(tArmLX, low ? -1.45 : -0.59, weight);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, low ? -1.22 + cut * 1.76 : -0.29, weight);
        tElbowL = THREE.MathUtils.lerp(tElbowL, low ? -0.14 : -1.7, weight);
        tArmRX = THREE.MathUtils.lerp(tArmRX, low ? -0.56 : 0.35 - cut * 2.86, weight);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, low ? 0.28 : 0.66 - cut * 1.18, weight);
        tElbowR = THREE.MathUtils.lerp(tElbowR, low ? -1.66 : -0.19, weight);
      } else if (meleeMode === 'cyclone') {
        // Chamber, snap the right heel forward, and follow through on the left boot.
        const chamber = smoothstep(0, 0.13, meleeProgress) * (1 - smoothstep(0.62, 0.94, meleeProgress));
        const extend = smoothstep(0.13, 0.31, meleeProgress) * (1 - smoothstep(0.52, 0.72, meleeProgress));
        turnOffset = -2 * Math.PI * smoothstep(0.39, 0.97, meleeProgress);
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, 0.7 - extend * 0.95, chamber);
        tPelvisRoll -= 0.18 * extend;
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.37, chamber);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, 0.36, chamber);
        tHipR = THREE.MathUtils.lerp(tHipR, -1.55 - 0.37 * extend, chamber);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 1.67 - 1.6 * extend, chamber);
        tHipL = THREE.MathUtils.lerp(tHipL, -0.21, chamber);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 0.4, chamber);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -1.04, chamber);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, -0.91, chamber);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.71, chamber);
        tArmRX = THREE.MathUtils.lerp(tArmRX, 0.74, chamber);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, 0.86, chamber);
      } else if (meleeMode === 'twin') {
        // Open high, scissor the blades past each other at different heights.
        const open = smoothstep(0, 0.12, meleeProgress) * (1 - smoothstep(0.68, 1, meleeProgress));
        const close = smoothstep(0.12, 0.32, meleeProgress);
        const spread = 1.12 - 2.13 * close;
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.14 + 0.52 * close, open);
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, 0.26, open);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, -0.26, open);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -2.48 + 1.03 * close, open);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -2.48 + 0.61 * close, open);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, -spread, open);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, spread, open);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.22, open);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.18, open);
        tHipL = THREE.MathUtils.lerp(tHipL, -0.81, open);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 1.16, open);
        tHipR = THREE.MathUtils.lerp(tHipR, 0.42, open);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 0.24, open);
      } else if (meleeMode === 'spin') {
        // 360-degree dual energy-blade hurricane sweep
        const spinArc = smoothstep(0.04, 0.92, meleeProgress) * Math.PI * 2;
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.92, strikeEnv);
        turnOffset = spinArc;
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, 0.55, strikeEnv);
        tChestYaw = THREE.MathUtils.lerp(tChestYaw, 0.42, strikeEnv);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.28, strikeEnv);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -0.2, strikeEnv);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -0.2, strikeEnv);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, -1.48, strikeEnv);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, 1.48, strikeEnv);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.1, strikeEnv);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.1, strikeEnv);
        tHipL = THREE.MathUtils.lerp(tHipL, -0.45, strikeEnv);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 0.72, strikeEnv);
      } else if (meleeMode === 'kick') {
        tRigPitch = THREE.MathUtils.lerp(tRigPitch, 0.58, strikeEnv);
        tPelvisRoll = THREE.MathUtils.lerp(tPelvisRoll, -0.42, strikeEnv);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.48, strikeEnv);
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, -0.45, strikeEnv);
        tHipL = THREE.MathUtils.lerp(tHipL, -0.95, strikeEnv);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 1.65, strikeEnv);
        tHipR = THREE.MathUtils.lerp(tHipR, -1.62, snapStrike);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 0.04, snapStrike);
        tAnkleR = THREE.MathUtils.lerp(tAnkleR, 0.3, snapStrike);
        tFootRX = THREE.MathUtils.lerp(tFootRX, 0.42, snapStrike);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.85, strikeEnv);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -0.75, strikeEnv);
      } else if (meleeMode === 'slam' || aerialSlamActive) {
        tRigPitch = THREE.MathUtils.lerp(tRigPitch, 0.46, 0.85);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.26, 0.85);
        tArmLX = -2.85;
        tArmRX = -2.85;
        tArmLZ = 0.24;
        tArmRZ = -0.24;
        tElbowL = -0.28;
        tElbowR = -0.28;
        tHipL = -0.62;
        tHipR = -0.42;
        tKneeL = 1.24;
        tKneeR = 1.04;
      }
    }

    // Dodge on R: 360-degree roll around hip center of mass (keeps body strictly inside capsule & above road!)
    let dodgeSpinZ = 0;
    if (dodgeActive && !isDying) {
      const tuckEnv = Math.sin(clamp01(dodgeProgress) * Math.PI);
      dodgeSpinZ = -dodgeDir * smoothstep(0.02, 0.94, dodgeProgress) * Math.PI * 2;
      if (dodgeMode === 'ground_roll') {
        tRigPitch = THREE.MathUtils.lerp(tRigPitch, 0, tuckEnv);
        tRigRoll = THREE.MathUtils.lerp(tRigRoll, 0, tuckEnv);
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.78, tuckEnv);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.68, tuckEnv);
        tHeadX = THREE.MathUtils.lerp(tHeadX, 0.62, tuckEnv);
        tHipL = THREE.MathUtils.lerp(tHipL, -1.32, tuckEnv);
        tHipR = THREE.MathUtils.lerp(tHipR, -1.32, tuckEnv);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 2.05, tuckEnv);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 2.05, tuckEnv);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -0.75, tuckEnv);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -0.75, tuckEnv);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.08, tuckEnv);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.08, tuckEnv);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -1.65, tuckEnv);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -1.65, tuckEnv);
      } else {
        // Sleek airborne barrel roll aligned along capsule center
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.16, tuckEnv);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.16, tuckEnv);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.35, tuckEnv);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.35, tuckEnv);
        tKneeL = THREE.MathUtils.lerp(tKneeL, 0.25, tuckEnv);
        tKneeR = THREE.MathUtils.lerp(tKneeR, 0.25, tuckEnv);
      }
    }

    // -------------------------------------------------------------------------
    // 8. DIRECTIONAL HIT REACTION, DEATH COLLAPSE & RESPAWN BOOT-UP
    // -------------------------------------------------------------------------
    if (this.hitWeight > 0.001) {
      const hw = this.hitWeight;
      // Knockback pitch & roll tilt opposite incoming hit direction
      const frontHit = clamp01(hitLocalZ);
      const backHit = clamp01(-hitLocalZ);
      const pitchKick = (backHit - frontHit) * 0.42 - 0.18;
      const rollKick = THREE.MathUtils.clamp(-hitLocalX * 0.36, -0.4, 0.4);
      tRigPitch += pitchKick * hw * 0.55;
      tRigRoll += rollKick * hw * 0.65;
      tSpinePitch += pitchKick * hw;
      tChestYaw += hitLocalX * 0.42 * hw;
      tHeadX += (pitchKick * 0.9 - 0.25) * hw;
      tArmLZ += 0.45 * hw;
      tArmRZ -= 0.45 * hw;
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.78, hw);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.78, hw);
      tKneeL += 0.28 * hw;
      tKneeR += 0.22 * hw;
    }

    if (this.respawnWeight > 0.001) {
      // Boot-up rise from deep readiness crouch
      const rw = this.respawnWeight;
      const kneel = 1 - smoothstep(0.1, 0.85, respawnProgress);
      const lookUp = smoothstep(0.35, 0.95, respawnProgress);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.62, rw * kneel);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.48 * kneel, rw);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.92 * kneel, rw);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 1.48 * kneel, rw);
      tHipR = THREE.MathUtils.lerp(tHipR, 0.35 * kneel, rw);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 1.2 * kneel, rw);
      tHeadX = THREE.MathUtils.lerp(tHeadX, 0.42 * (1 - lookUp) - 0.1 * lookUp, rw);
      tArmLX = THREE.MathUtils.lerp(tArmLX, -0.35 * kneel, rw);
      tArmRX = THREE.MathUtils.lerp(tArmRX, -0.35 * kneel, rw);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.38 * kneel + 0.15 * (1 - kneel), rw);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.38 * kneel - 0.15 * (1 - kneel), rw);
    }

    // Thruster ascent, coiled hover and two-handed diving strike.
    if (meteorPhase && !isDying) {
      const dive = meteorPhase === 'dive';
      const lock = meteorPhase === 'lock';
      tRigPitch = dive ? 0.94 : lock ? 0.24 : -0.08;
      tSpinePitch = dive ? 0.29 : lock ? 0.38 : -0.08;
      tHeadX = dive ? 0.12 : 0.48;
      tArmLX = tArmRX = dive ? -1.02 : lock ? -2.72 : 0.22;
      tArmLZ = lock ? 0.35 : 0.15;
      tArmRZ = -tArmLZ;
      tElbowL = tElbowR = lock ? -0.87 : -0.14;
      tHipL = lock ? -1.35 : -0.14;
      tHipR = lock ? -0.62 : 0.02;
      tKneeL = lock ? 1.90 : 0.29;
      tKneeR = lock ? 1.21 : 0.15;
    }

    // Punches turn the chest almost side-on. Leave room for the off-hand
    // on a long haft and keep paired weapons in front of the shoulders.
    if (weaponStyle) {
      const twist = weaponStyle === 'Oni' ? 0.17 : 0.32;
      tPelvisYaw *= twist;
      tSpineYaw *= twist;
      tChestYaw *= twist;
    }

    // Raise both forearms while keeping the locomotion and flight layers.
    const parryPose = parrying && !meteorPhase && !dodgeActive && meleeMode === 'none' &&
      !aerialSlamActive && !unibeamActive && !missileActive && !aiming;
    const guardPose = (guarding || parryPose) && !isDying;
    if (guardPose) {
      tSpinePitch = parrying ? -0.08 : 0.15;
      tChestYaw = parrying ? -0.21 : 0.12;
      tHeadX = 0.14;
      tArmLX = parrying ? -1.48 : -1.05;
      tArmRX = -1.08;
      tArmLZ = 0.51;
      tArmRZ = -0.51;
      tElbowL = parrying ? -0.85 : -1.81;
      tElbowR = -1.72;
      tHandLX = tHandRX = 0.12;
    }

    if (this.deadWeight > 0.001) {
      const dw = this.deadWeight;
      const slump = smoothstep(0, 1, dyingProgress);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, grounded ? 1.02 - slump * 0.68 : 0.92, dw);
      tRigPitch = THREE.MathUtils.lerp(tRigPitch, grounded ? slump * 0.42 : slump * -0.55, dw);
      tRigRoll = THREE.MathUtils.lerp(tRigRoll, slump * 0.28, dw);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.55 * slump, dw);
      tChestPitch = THREE.MathUtils.lerp(tChestPitch, 0.32 * slump, dw);
      tHeadX = THREE.MathUtils.lerp(tHeadX, 0.58 * slump, dw);
      tArmLX = THREE.MathUtils.lerp(tArmLX, -0.65 + slump * 0.45, dw);
      tArmRX = THREE.MathUtils.lerp(tArmRX, 0.35 + slump * 0.4, dw);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.45 + slump * 0.35, dw);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.45 - slump * 0.35, dw);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.95 + slump * 0.65, dw);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.85 + slump * 0.55, dw);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.38 * slump, dw);
      tHipR = THREE.MathUtils.lerp(tHipR, 0.28 * slump, dw);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 1.35 * slump, dw);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 1.15 * slump, dw);
    }

    // Multiverse Zero-G Wide-Armed Levitation / Sky-Dome Lock Stance
    if ((multiversePoseActive || skyDomeLockActive) && !isDying && !dodgeActive && meleeMode === 'none' && !unibeamActive && !missileActive) {
      const lift = Math.sin(shiftProgress * Math.PI);
      const weight = multiversePoseActive ? smoothstep(0, 0.17, shiftProgress) * (1 - smoothstep(0.72, 1, shiftProgress)) : 0.82;
      const mFloat = multiversePoseActive ? 0.48 * lift : Math.sin(this.hoverPhase * 1.45) * 0.1;
      const spread = multiversePoseActive ? 1.0 : 0.65;
      tRigPitch = THREE.MathUtils.lerp(tRigPitch, multiversePoseActive ? -0.18 : 0.05, weight);
      tRigRoll = THREE.MathUtils.lerp(tRigRoll, 0, weight);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 1.14 + mFloat, weight);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.16 * spread, weight);
      tChestPitch = THREE.MathUtils.lerp(tChestPitch, -0.14 * spread, weight);
      tHeadX = THREE.MathUtils.lerp(tHeadX, -0.26 * spread, weight);
      tArmLX = THREE.MathUtils.lerp(tArmLX, -0.38, weight);
      tArmRX = THREE.MathUtils.lerp(tArmRX, -0.38, weight);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, -1.48 * spread - 0.35 * (1 - spread), weight);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, 1.48 * spread + 0.35 * (1 - spread), weight);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.22, weight);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.22, weight);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.45, weight);
      tHipR = THREE.MathUtils.lerp(tHipR, 0.16, weight);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 0.92, weight);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 0.38, weight);
    }

    // -------------------------------------------------------------------------
    // Shape the wind-up and recovery around the same clock as each hit.
    if (powerCast && !isDying) {
      const { key, cfg, age } = powerCast;
      const last = cfg.charge + (cfg.dash || 0) + ((cfg.beats || 1) - 1) * (cfg.interval || 0);
      const weight = smoothstep(0, cfg.charge * 0.65, age) * (1 - smoothstep(last + 0.06, last + 0.24, age));
      const open = smoothstep(cfg.charge - 0.09, cfg.charge + 0.04, age);
      const swing = cfg.beats ? Math.cos((age - cfg.charge) * Math.PI / cfg.interval) : 0;
      let left, right, spread, pitch = 0, twist = 0;
      switch (key) {
        case 'Shogun':
          left = -0.6; right = -1.4; spread = -0.55 + 2.1 * open;
          pitch = 0.5; twist = -0.9 + 1.75 * open;
          tHeadY -= twist * weight * 0.62;
          tPelvisY -= 0.2 * weight;
          tHipL = THREE.MathUtils.lerp(tHipL, -1.26, weight);
          tKneeL = THREE.MathUtils.lerp(tKneeL, 1.28, weight);
          tHipR = THREE.MathUtils.lerp(tHipR, 0.42, weight);
          tKneeR = THREE.MathUtils.lerp(tKneeR, 0.45, weight);
          break;
        case 'Oni':
          left = right = -0.86 + open; spread = 0.12 + open * 1.22;
          pitch = -0.32 + 0.94 * open;
          tPelvisY -= 0.14 * weight;
          tHipL -= 0.98 * weight;
          tKneeL += 1.07 * weight;
          tKneeR += 0.73 * weight;
          break;
        case 'Tsuru':
          left = -1.2 + swing; right = -1.2 - swing; spread = 0.97;
          twist = swing * 0.76;
          tHipL = THREE.MathUtils.lerp(tHipL, -1.34, weight);
          tKneeL = THREE.MathUtils.lerp(tKneeL, 2.05, weight);
          tPelvisYaw += weight * 0.46 * swing;
          break;
        case 'Raijin':
          left = -1.9 + 0.95 * swing; right = -1.9 - 0.95 * swing;
          spread = 0.64; twist = -0.36 * swing;
          tPelvisY -= 0.12 * weight;
          tHipR -= 0.91 * weight;
          tKneeR += 1.04 * weight;
          tKneeL += 0.65 * weight;
          break;
        case 'titan':
          left = right = -2.66 + 2.42 * open; spread = 0.23;
          pitch = -0.26 + 1.22 * open;
          tPelvisY -= 0.31 * weight * open;
          tHipL -= 1.26 * weight * open;
          tHipR -= 0.14 * weight * open;
          tKneeL += 0.86 * weight * open;
          tKneeR += 0.86 * weight * open;
          break;
        case 'nighthawk':
          left = right = -1.12; spread = -0.59; pitch = 0.36;
          break;
        case 'interceptor':
          left = -1.5; right = 0.8; spread = 0.37; pitch = 0.52;
          break;
        case 'starburst':
          left = right = -2.85 + 2.1 * open; spread = 1.42 * open; pitch = -0.31;
          break;
        case 'sentinel':
          left = right = -0.5 - 1.1 * open; spread = 1.52 - 1.23 * open; pitch = 0.17;
          break;
      }
      tArmLX = THREE.MathUtils.lerp(tArmLX, left, weight);
      tArmRX = THREE.MathUtils.lerp(tArmRX, right, weight);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, -spread, weight);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, spread, weight);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.88 + 0.65 * open, weight);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.88 + 0.65 * open, weight);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, pitch, weight);
      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, twist, weight);
    }

    if (grip && !isDying) {
      // Reach with the palm, draw the weight back past the shoulder and
      // drive it forward. Begin extension early enough for the arm spring.
      const brace = smoothstep(0, 0.12, grip.age);
      const draw = Math.sin(Math.PI * smoothstep(0, 0.74, grip.wind));
      const hurl = smoothstep(0.39, 0.83, grip.wind);
      const pull = smoothstep(0.07, 0.25, grip.age) * (1 - hurl);
      tRigPitch *= 1 - brace;
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.11 - 0.2 * draw + 0.47 * hurl, brace);
      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, 0.27 + 0.48 * draw - 0.65 * hurl, brace);
      tHeadY = THREE.MathUtils.lerp(tHeadY, -0.22 - 0.35 * draw + 0.56 * hurl, brace);
      tArmRX = THREE.MathUtils.lerp(tArmRX, -1.68 + 0.41 * pull + 0.68 * draw - 0.31 * hurl, brace);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, 0.18 + 0.42 * pull + 0.29 * draw - 0.39 * hurl, brace);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.08 - 0.68 * pull - 0.39 * draw, brace);
      tHandRX = THREE.MathUtils.lerp(tHandRX, 0.79 - 0.3 * draw, brace);
      tArmLX = THREE.MathUtils.lerp(tArmLX, -0.43 - 0.9 * draw + 0.93 * hurl, brace);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, -0.85, brace);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.53, brace);
    }

    // 9. UNIFIED SPRING-DAMPED SOLVER (smooth zero-snap integration)
    // -------------------------------------------------------------------------
    const s = this.springs;
    // Hold the contact pose during hitstop, then let the springs carry the recovery.
    if (heroContact) {
      const contact = {
        rigPitch: tRigPitch, rigRoll: tRigRoll, pelvisY: tPelvisY, pelvisYaw: tPelvisYaw,
        spinePitch: tSpinePitch, spineYaw: tSpineYaw, chestPitch: tChestPitch, headX: tHeadX,
        hipL: tHipL, hipR: tHipR, kneeL: tKneeL, kneeR: tKneeR,
        armLX: tArmLX, armLZ: tArmLZ, armRX: tArmRX, armRZ: tArmRZ,
        elbowL: tElbowL, elbowR: tElbowR,
      };
      for (const [key, value] of Object.entries(contact)) {
        s[key].val = value;
        s[key].vel = 0;
      }
    }
    const isGroundCrisp = this.flightWeight < 0.25 && this.deadWeight < 0.2;
    const bodyOmega = isGroundCrisp ? 19.0 : 12.0;
    const rapidStrike = meleeMode === 'launch' || meleeMode === 'pursuit' || meleeMode === 'axe' ||
      meleeMode === 'cyclone' || meleeMode === 'sweep' ||
      meleeMode === 'rising' || meleeMode === 'twin';
    const limbOmega = rapidStrike ? 40 : isGroundCrisp ? 22.0 : 13.5;
    const armOmega = guardPose || grip ? 39 : limbOmega;
    const zeta = isGroundCrisp ? 0.84 : 0.66;

    if (!preserveRigYaw) {
      rig.rotation.x = stepSpring(s.rigPitch, tRigPitch, bodyOmega, zeta, dt);
      rig.rotation.z = stepSpring(s.rigRoll, tRigRoll, bodyOmega, zeta, dt);
    }

    parts.pelvisPivot.position.y = stepSpring(s.pelvisY, tPelvisY, 17.0, 0.78, dt);
    // Somersault around the tucked hips. The root is at the feet.
    parts.pelvisPivot.rotation.x = mediumRollPitchAdd;
    parts.pelvisPivot.position.y += 0.37 * (1 - Math.cos(mediumRollPitchAdd)) * 0.5;
    parts.pelvisPivot.rotation.y = stepSpring(s.pelvisYaw, tPelvisYaw, limbOmega, zeta, dt) + turnOffset;
    parts.pelvisPivot.rotation.z = stepSpring(s.pelvisRoll, tPelvisRoll, limbOmega, zeta, dt) + dodgeSpinZ;

    parts.spinePivot.rotation.x = stepSpring(s.spinePitch, tSpinePitch, bodyOmega, zeta, dt);
    parts.spinePivot.rotation.y = stepSpring(s.spineYaw, tSpineYaw, bodyOmega, zeta, dt);
    parts.spinePivot.rotation.z = stepSpring(s.spineRoll, tSpineRoll, bodyOmega, zeta, dt);

    if (parts.chest) {
      parts.chest.rotation.x = stepSpring(s.chestPitch, tChestPitch, bodyOmega + 2, zeta, dt);
      parts.chest.rotation.y = stepSpring(s.chestYaw, tChestYaw, bodyOmega + 2, zeta, dt);
      parts.chest.rotation.z = stepSpring(s.chestRoll, tChestRoll, bodyOmega + 2, zeta, dt);
    }

    parts.head.rotation.x = stepSpring(s.headX, tHeadX, 18.0, 0.7, dt);
    parts.head.rotation.y = stepSpring(s.headY, tHeadY, 18.0, 0.7, dt);

    parts.armL.shoulder.rotation.x = stepSpring(s.armLX, tArmLX, armOmega, zeta, dt);
    parts.armR.shoulder.rotation.x = stepSpring(s.armRX, tArmRX, armOmega, zeta, dt);
    parts.armL.shoulder.rotation.z = stepSpring(s.armLZ, tArmLZ, armOmega, zeta, dt);
    parts.armR.shoulder.rotation.z = stepSpring(s.armRZ, tArmRZ, armOmega, zeta, dt);
    parts.armL.elbow.rotation.x = stepSpring(s.elbowL, tElbowL, armOmega + 2, zeta, dt);
    parts.armR.elbow.rotation.x = stepSpring(s.elbowR, tElbowR, armOmega + 2, zeta, dt);
    if (parts.armL.hand) parts.armL.hand.rotation.x = stepSpring(s.handLX, tHandLX, armOmega, zeta, dt);
    if (parts.armR.hand) parts.armR.hand.rotation.x = stepSpring(s.handRX, tHandRX, armOmega, zeta, dt);

    parts.legL.leg.rotation.x = stepSpring(s.hipL, tHipL, limbOmega, zeta, dt);
    parts.legR.leg.rotation.x = stepSpring(s.hipR, tHipR, limbOmega, zeta, dt);
    parts.legL.knee.rotation.x = stepSpring(s.kneeL, tKneeL, limbOmega + 1.5, zeta, dt);
    parts.legR.knee.rotation.x = stepSpring(s.kneeR, tKneeR, limbOmega + 1.5, zeta, dt);
    if (parts.legL.ankle) parts.legL.ankle.rotation.x = stepSpring(s.ankleL, tAnkleL, limbOmega, zeta, dt);
    if (parts.legR.ankle) parts.legR.ankle.rotation.x = stepSpring(s.ankleR, tAnkleR, limbOmega, zeta, dt);
    if (parts.legL.foot) parts.legL.foot.rotation.x = stepSpring(s.footLX, tFootLX, limbOmega, zeta, dt);
    if (parts.legR.foot) parts.legR.foot.rotation.x = stepSpring(s.footRX, tFootRX, limbOmega, zeta, dt);

    // -------------------------------------------------------------------------
    // 10. FLAPS, HIP VANES, ORBS, BLADES, DASH STREAK, ORBITAL RING & THRUSTERS
    // -------------------------------------------------------------------------
    const flapSway = moveWeight * Math.sin(this.stridePhase * 2) * 0.14 + (isTakingOff ? 0.2 : 0);
    const flapDeploy =
      this.flightWeight > 0.1
        ? brakeStrength > 0.3
          ? 0.95
          : boosting
            ? 0.68
            : 0.25 + speedNorm * 0.3
        : isTakingOff
          ? 0.45
          : 0.06 + runToSprint * 0.32 * moveWeight + flapSway;
    for (const f of parts.flaps) {
      f.pivot.rotation.y = THREE.MathUtils.lerp(f.pivot.rotation.y, f.side * -flapDeploy, blendRate);
    }

    if (parts.hipFlaps) {
      const hipFlare = 0.04 + runToSprint * 0.28 * moveWeight + speedNorm * 0.35 + (boosting ? 0.2 : 0);
      const trailOsc = Math.sin(this.stridePhase) * 0.16 * moveWeight + Math.sin(this.hoverPhase * 1.4) * 0.05;
      for (const hf of parts.hipFlaps) {
        hf.mesh.rotation.z = THREE.MathUtils.lerp(hf.mesh.rotation.z, hf.baseRotZ + hf.side * hipFlare, blendRate);
        hf.mesh.rotation.x = THREE.MathUtils.lerp(hf.mesh.rotation.x, -hipFlare * 0.4 + hf.side * trailOsc, blendRate);
      }
    }

    if (parts.nozzles) {
      const ventAngle = runToSprint * 0.25 * moveWeight + (activeFlight ? speedNorm * 0.3 : 0);
      for (const nz of parts.nozzles) {
        nz.nozzle.rotation.x = THREE.MathUtils.lerp(nz.nozzle.rotation.x, nz.baseRotX + ventAngle, blendRate);
        nz.nozzleGlow.rotation.x = nz.nozzle.rotation.x;
      }
    }

    const drawBlade = powerCast?.key === 'Shogun' && powerCast.age >= powerCast.cfg.charge * 0.7;
    if (parts.armR.katana) parts.armR.katana.visible = Boolean(drawBlade && !isDying);
    const twinBlades = powerCast?.key === 'Tsuru';
    // Energy Blades appear along active strike forearms during melee combos
    const both = twinBlades || meleeMode === 'heavy' || meleeMode === 'spin' || meleeMode === 'twin';
    const showBladeL = !isDying && (both || meleeMode === 'jab' || meleeMode === 'sweep');
    const showBladeR = !isDying && (both || meleeMode === 'cross' || meleeMode === 'rising');
    if (parts.armL.blade) {
      parts.armL.blade.visible = showBladeL;
      if (showBladeL) {
        const sc = 0.55 + 0.65 * Math.sin(clamp01(meleeProgress) * Math.PI);
        parts.armL.blade.scale.set(1, twinBlades ? 1.2 : sc, 1);
      }
    }
    if (parts.armR.blade) {
      parts.armR.blade.visible = showBladeR;
      if (showBladeR) {
        const sc = 0.55 + 0.65 * Math.sin(clamp01(meleeProgress) * Math.PI);
        parts.armR.blade.scale.set(1, twinBlades ? 1.2 : sc, 1);
      }
    }

    // Supersonic / Blink Dash aerodynamic slipstream ribbons & delicate Mach ring (zero body spin/cone occlusion)
    if (parts.dashAura) {
      const dashWeight = clamp01(
        (boosting && !isDying ? 1.0 : 0) +
        (dodgeActive && !isDying ? Math.sin(clamp01(dodgeProgress) * Math.PI) * 0.95 : 0) +
        (speed > maxFlightSpeed * 0.96 && activeFlight && !isDying ? 0.55 : 0)
      );
      parts.dashAura.visible = dashWeight > 0.04;
      if (parts.dashAura.visible) {
        const stretch = 0.85 + dashWeight * 0.45;
        parts.dashAura.scale.set(0.9 + dashWeight * 0.16, stretch, 0.9 + dashWeight * 0.16);
        parts.dashAura.rotation.y = 0;
        if (parts.machRing) {
          const pulse = 0.95 + Math.sin(this.tremorPhase * 0.4) * 0.08;
          parts.machRing.scale.setScalar(pulse);
        }
        if (materials.slipstreamMat) materials.slipstreamMat.uniforms.uOpacity.value = 0.28 + dashWeight * 0.52;
        if (materials.fxAdditive) materials.fxAdditive.opacity = 0.42 + dashWeight * 0.35;
      }
    }

    // Tilted Holographic Orbital Ring during Unibeam, Meteor Lock, Multiverse Shift, or Sky-Dome Lock
    if (parts.orbitalRingGroup) {
      const ringActive = (unibeamActive || meteorPhase === 'lock' || multiversePoseActive || skyDomeLockActive) && !isDying;
      parts.orbitalRingGroup.visible = ringActive;
      if (ringActive) {
        const pulse =
          meteorPhase === 'lock' || multiversePoseActive || skyDomeLockActive
            ? 1.05
            : clamp01(totalUnibeamW * 1.15);
        parts.orbitalRingGroup.scale.setScalar(0.55 + pulse * 0.72);
        parts.orbitalRingGroup.rotation.y += dt * 5.2;
        if (parts.orbitalRingInner) parts.orbitalRingInner.rotation.z -= dt * 8.4;
      }
    }

    // Suit-Up / Visor Faceplate Drop animation + Nanotech Wing Bloom + Micro-Jets
    if (parts.faceplatePivot) {
      const visorClosed = smoothstep(0.24, 0.78, visorDropProgress)
        + 0.035 * Math.sin(Math.PI * smoothstep(0.78, 0.94, visorDropProgress));
      parts.faceplatePivot.rotation.x = -(1 - visorClosed) * 1.12;
      if (parts.eyeL && parts.eyeR) {
        const eyeScale = 0.2 + 1.15 * smoothstep(0.7, 0.78, visorDropProgress) - 0.35 * smoothstep(0.8, 1, visorDropProgress);
        parts.eyeL.scale.setScalar(eyeScale);
        parts.eyeR.scale.setScalar(eyeScale);
      }
    }

    if (parts.nanoWings && isNanotechSuit && parts.nanoWings.visible) {
      const bloom = 0.72 + (boosting ? 0.45 : 0) + (meleeMode !== 'none' ? 0.38 : 0) + speedNorm * 0.22;
      const fan = parts.nanoWings;
      const open = THREE.MathUtils.lerp(fan.scale.x, bloom, 1 - Math.exp(-11 * dt));
      fan.scale.set(open, 0.85 + open * 0.2, 1);
      for (const cluster of fan.children) {
        const side = Math.sign(cluster.position.x);
        cluster.rotation.y = side * (open - 0.8) * 0.64;
        for (let i = 0; i < cluster.children.length; i++) {
          cluster.children[i].rotation.z = side * (-0.32 - i * 0.24 + (1.6 - i) * (open - 0.72) * 0.46);
        }
      }
    }

    if (parts.microJets) {
      const airJetActive = !grounded && !isDying;
      const pushLeft = airJetActive && microJetDirX < -0.1;  // Thrust right-side jets to dodge left
      const pushRight = airJetActive && microJetDirX > 0.1;  // Thrust left-side jets to dodge right
      const brakingJets = airJetActive && (microJetBraking || brakeStrength > 0.25);
      const jFlicker = 0.85 + Math.random() * 0.35;

      parts.microJets.shoulderR.grp.visible = pushLeft || brakingJets;
      parts.microJets.hipR.grp.visible = pushLeft;
      parts.microJets.calfR.grp.visible = pushLeft || brakingJets;
      parts.microJets.shoulderL.grp.visible = pushRight || brakingJets;
      parts.microJets.hipL.grp.visible = pushRight;
      parts.microJets.calfL.grp.visible = pushRight || brakingJets;

      for (const mj of Object.values(parts.microJets)) {
        if (mj.grp.visible) {
          mj.grp.scale.set(1.0, jFlicker * (brakingJets ? 1.25 : 0.95), 1.0);
        }
      }
    }

    if (parts.missilePods) {
      for (const mp of parts.missilePods) {
        mp.lid.rotation.x = THREE.MathUtils.lerp(mp.lid.rotation.x, -podOpenAmount * 1.45, fastBlend);
        mp.pod.position.y = THREE.MathUtils.lerp(mp.pod.position.y, 0.36 + podOpenAmount * 0.08, fastBlend);
      }
    }

    const showBootFlames = (!grounded || activeFlight || isTakingOff || aerialSlamActive || dodgeActive) && !isDying;
    const minT = thrusterMinScale;
    const maxT = thrusterMaxScale;
    const speedRatio = clamp01(speed / Math.max(1, maxFlightSpeed));
    const flicker = 0.88 + Math.random() * 0.24;
    const widthScale = 0.8 + speedRatio * 0.45 + (boosting ? 0.3 : 0);

    if (parts.legL.bootFlame && parts.legR.bootFlame) {
      parts.legL.bootFlame.visible = showBootFlames;
      parts.legR.bootFlame.visible = showBootFlames;
      if (parts.legL.bootOrb) parts.legL.bootOrb.visible = showBootFlames;
      if (parts.legR.bootOrb) parts.legR.bootOrb.visible = showBootFlames;
      if (showBootFlames) {
        const takeoffSpool = isTakingOff ? 0.85 + takeoffBurst * 1.15 : 0;
        const baseScale = activeFlight
          ? THREE.MathUtils.lerp(
              minT,
              maxT,
              clamp01(speedRatio * 0.85 + (boosting ? 0.45 : 0) + brakeStrength * 0.35)
            )
          : Math.max(0.55 + Math.min(0.6, speed / 30), takeoffSpool);
        parts.legL.bootFlame.scale.set(widthScale, baseScale * flicker, widthScale);
        parts.legR.bootFlame.scale.set(widthScale, baseScale * flicker, widthScale);
        const orbS = (0.75 + speedRatio * 0.45 + (boosting ? 0.35 : 0)) * flicker;
        if (parts.legL.bootOrb) parts.legL.bootOrb.scale.setScalar(orbS);
        if (parts.legR.bootOrb) parts.legR.bootOrb.scale.setScalar(orbS);
      }
    }

    const showPalmFlames = (activeFlight || isTakingOff) && !aiming && !isDying;
    const showPalmOrbs = (showPalmFlames || unibeamActive || (aiming && (repulsorWhipL > 0.1 || repulsorWhipR > 0.1))) && !isDying;
    if (parts.armL.palmFlame && parts.armR.palmFlame) {
      parts.armL.palmFlame.visible = showPalmFlames;
      parts.armR.palmFlame.visible = showPalmFlames;
      if (parts.armL.palmOrb) parts.armL.palmOrb.visible = showPalmOrbs;
      if (parts.armR.palmOrb) parts.armR.palmOrb.visible = showPalmOrbs;
      if (showPalmFlames) {
        const palmScale =
          (activeFlight
            ? THREE.MathUtils.lerp(0.45, 1.45, speedRatio + brakeStrength * 0.3)
            : 0.75 + takeoffCoil * 0.45) * flicker;
        parts.armL.palmFlame.scale.set(widthScale * 0.85, palmScale, widthScale * 0.85);
        parts.armR.palmFlame.scale.set(widthScale * 0.85, palmScale, widthScale * 0.85);
      }
      if (showPalmOrbs) {
        const orbScale = (0.85 + speedRatio * 0.45 + unibeamCharge * 0.75) * flicker;
        if (parts.armL.palmOrb) parts.armL.palmOrb.scale.setScalar(orbScale);
        if (parts.armR.palmOrb) parts.armR.palmOrb.scale.setScalar(orbScale);
      }
    }

    // Arc reactor / visor emissive modulation for Unibeam charge, Boost glow, Respawn & Death
    if (materials.glow) {
      if (isDying) {
        const flickerOut = (1 - dyingProgress) * (0.4 + Math.random() * 0.6);
        materials.glow.emissiveIntensity = Math.max(0.05, 2.25 * flickerOut);
      } else if (unibeamCharge > 0.01) {
        materials.glow.emissiveIntensity = 2.25 + unibeamCharge * 5.8;
      } else if (boosting) {
        materials.glow.emissiveIntensity = 3.25;
      } else if (respawnActive) {
        materials.glow.emissiveIntensity = 0.25 + smoothstep(0.05, 0.85, respawnProgress) * 2.0;
      } else {
        materials.glow.emissiveIntensity = 2.25;
      }
    }

    if (hurtFlash > 0) {
      materials.primary.emissive.set('#ff2222');
      materials.primary.emissiveIntensity = hurtFlash * 3.0;
    } else {
      materials.primary.emissive.set('#000000');
      materials.primary.emissiveIntensity = 0;
    }
  }
}
