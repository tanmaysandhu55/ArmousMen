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
      stumbleTimer = 0,
      hitLocalX = 0,
      hitLocalZ = 0,
      hurtFlash = 0,
      repulsorSide = 'R',
      repulsorRecoilL = 0,
      repulsorRecoilR = 0,
      unibeamProgress = 0,
      unibeamActive = false,
      missileProgress = 0,
      missileActive = false,
      meteorPhase = null,
      guarding = false,
      parrying = false,
      meleeMode = 'none',
      meleeProgress = 0,
      aerialSlamActive = false,
      dodgeActive = false,
      dodgeMode = 'ground_roll',
      dodgeProgress = 0,
      dodgeDir = 1,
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
    let tRigRoll = THREE.MathUtils.clamp(-turnRate * 0.08 * moveWeight, -0.24, 0.24);
    let tPelvisY = 1.02 + Math.abs(sSin) * THREE.MathUtils.lerp(0.032, THREE.MathUtils.lerp(0.075, 0.11, runToSprint), walkToRun) * moveWeight + idleBreath;
    let tPelvisYaw = sSin * (0.1 + 0.12 * walkToRun) * moveWeight;
    let tSpinePitch = THREE.MathUtils.lerp(0.06, THREE.MathUtils.lerp(0.24, 0.42, runToSprint), walkToRun) * moveWeight - idleChestBreath * 0.5;
    let tSpineYaw = -tPelvisYaw * 0.9;
    let tSpineRoll = THREE.MathUtils.clamp(-turnRate * 0.075, -0.25, 0.25);
    let tChestPitch = idleChestBreath;
    let tChestYaw = 0;
    let tChestRoll = 0;
    let tHeadX = THREE.MathUtils.clamp(
      -aimPitch * (0.3 + 0.45 * this.aimWeight) + idleHeadScanX - idleChestBreath * 0.4,
      -0.55,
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
        hoverW * (0.06 + hBalanceL * 0.4) +
        cruiseW * 0.06 +
        fullSpeedW * (0.02 + tremorA) +
        brakeStrength * -0.78;
      const fHipR =
        hoverW * (-0.54 + hBalanceR * 0.4) +
        cruiseW * 0.14 +
        fullSpeedW * (0.06 + tremorB) +
        brakeStrength * -0.54;
      let fKneeL =
        hoverW * 0.18 +
        cruiseW * 0.08 +
        fullSpeedW * (0.04 + Math.abs(tremorB)) +
        brakeStrength * 0.28;
      let fKneeR =
        hoverW * 1.04 +
        cruiseW * 0.16 +
        fullSpeedW * (0.08 + Math.abs(tremorA)) +
        brakeStrength * 0.46;

      if (turnAbs > 0.02) {
        if (turnInput < 0) fKneeR += turnAbs * 0.3;
        else fKneeL += turnAbs * 0.3;
      }

      const fAnkleL = hoverW * 0.12 + cruiseW * -0.08 + fullSpeedW * -0.1 + brakeStrength * -0.4;
      const fAnkleR = hoverW * 0.24 + cruiseW * -0.14 + fullSpeedW * -0.12 + brakeStrength * -0.35;
      const fFootLX = hoverW * -0.1 + fullSpeedW * 0.28 + brakeStrength * -0.25;
      const fFootRX = hoverW * -0.18 + fullSpeedW * 0.28 + brakeStrength * -0.22;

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
    // 7. PHASE 3 COMBAT ANIMATIONS (Repulsor Aim/Recoil, Unibeam, Missiles, Melee V, Dodge R)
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

      if (useL) {
        tArmLX = THREE.MathUtils.lerp(tArmLX, aimShoulderX + repulsorRecoilL * 0.34, aw);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.06 + repulsorRecoilL * 0.14, aw);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.06 - repulsorRecoilL * 0.42, aw);
        tHandLX = THREE.MathUtils.lerp(tHandLX, 0.38 - repulsorRecoilL * 0.38, aw);
      }
      if (useR) {
        tArmRX = THREE.MathUtils.lerp(tArmRX, aimShoulderX + repulsorRecoilR * 0.34, aw);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.06 - repulsorRecoilR * 0.14, aw);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.06 - repulsorRecoilR * 0.42, aw);
        tHandRX = THREE.MathUtils.lerp(tHandRX, 0.38 - repulsorRecoilR * 0.38, aw);
      }
      tSpineYaw += (repulsorRecoilL - repulsorRecoilR) * 0.14 * aw;
    }

    // Chest Unibeam: Brace + Charge (0..0.36) -> Beam Hold (0.36..0.72) -> Cooldown Recover (0.72..1.0)
    let unibeamCharge = 0;
    if (unibeamActive && !isDying) {
      const chargeW = smoothstep(0.0, 0.22, unibeamProgress) * (1 - smoothstep(0.36, 0.46, unibeamProgress));
      const beamW = smoothstep(0.32, 0.4, unibeamProgress) * (1 - smoothstep(0.75, 0.98, unibeamProgress));
      unibeamCharge = clamp01(Math.max(chargeW, beamW * 1.15));
      const totalU = clamp01(chargeW + beamW);

      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, aimYawOffset * 0.8, totalU);
      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.94, totalU);
      tHipL = THREE.MathUtils.lerp(tHipL, -0.24, totalU);
      tHipR = THREE.MathUtils.lerp(tHipR, 0.22, totalU);
      tKneeL = THREE.MathUtils.lerp(tKneeL, 0.42, totalU);
      tKneeR = THREE.MathUtils.lerp(tKneeR, 0.38, totalU);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, -0.22 * chargeW - 0.34 * beamW, totalU);
      tChestPitch = THREE.MathUtils.lerp(tChestPitch, -0.18 * (chargeW + beamW), totalU);
      tHeadX = THREE.MathUtils.lerp(tHeadX, 0.15 - aimPitch * 0.45, totalU);
      tArmLX = THREE.MathUtils.lerp(tArmLX, 0.32 * chargeW + 0.55 * beamW, totalU);
      tArmRX = THREE.MathUtils.lerp(tArmRX, 0.32 * chargeW + 0.55 * beamW, totalU);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.82 * chargeW + 1.05 * beamW, totalU);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.82 * chargeW - 1.05 * beamW, totalU);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.85 * chargeW - 0.3 * beamW, totalU);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.85 * chargeW - 0.3 * beamW, totalU);
    }

    // Homing Missiles: Shoulder pods hinge open & lock stance
    let podOpenAmount = 0;
    if (missileActive && !isDying) {
      podOpenAmount = smoothstep(0.0, 0.28, missileProgress) * (1 - smoothstep(0.72, 1.0, missileProgress));
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, tSpinePitch - 0.16, podOpenAmount);
      tArmLZ += 0.22 * podOpenAmount;
      tArmRZ -= 0.22 * podOpenAmount;
    }

    // Melee on V: 3-Hit Punch Combo ('jab' -> 'cross' -> 'heavy'), Flying Kick ('kick'), Ground Slam ('slam')
    let tPelvisRoll = 0;
    if (meleeMode !== 'none' && !isDying) {
      const strikeEnv = Math.sin(clamp01(meleeProgress) * Math.PI);
      const snapStrike = smoothstep(0.08, 0.36, meleeProgress) * (1 - smoothstep(0.66, 1.0, meleeProgress));
      if (meleeMode === 'jab') {
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, -0.45, snapStrike);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, -0.68, snapStrike);
        tChestYaw = THREE.MathUtils.lerp(tChestYaw, -0.35, snapStrike);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.24, snapStrike);
        tArmLX = THREE.MathUtils.lerp(tArmLX, -1.62, snapStrike);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, -0.1, snapStrike);
        tElbowL = THREE.MathUtils.lerp(tElbowL, 0.0, snapStrike);
        tHandLX = THREE.MathUtils.lerp(tHandLX, 0.45, snapStrike);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -0.95, snapStrike);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -1.55, snapStrike);
      } else if (meleeMode === 'cross') {
        tPelvisYaw = THREE.MathUtils.lerp(tPelvisYaw, 0.55, snapStrike);
        tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, 0.78, snapStrike);
        tChestYaw = THREE.MathUtils.lerp(tChestYaw, 0.42, snapStrike);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.28, snapStrike);
        tArmRX = THREE.MathUtils.lerp(tArmRX, -1.68, snapStrike);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, 0.35, snapStrike);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.22, snapStrike);
        tHandRX = THREE.MathUtils.lerp(tHandRX, 0.48, snapStrike);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.35, snapStrike);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -1.4, snapStrike);
      } else if (meleeMode === 'heavy') {
        const windup = clamp01(1 - meleeProgress / 0.36) * smoothstep(0.0, 0.14, meleeProgress);
        const uppercut = smoothstep(0.24, 0.52, meleeProgress) * (1 - smoothstep(0.76, 1.0, meleeProgress));
        const mix = clamp01(windup + uppercut);
        tPelvisY = THREE.MathUtils.lerp(tPelvisY, 0.74 * windup + 1.12 * uppercut, mix);
        tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.44 * windup - 0.34 * uppercut, mix);
        tChestPitch = THREE.MathUtils.lerp(tChestPitch, -0.2 * uppercut, uppercut);
        tArmLX = THREE.MathUtils.lerp(tArmLX, 0.75 * windup - 2.35 * uppercut, mix);
        tArmRX = THREE.MathUtils.lerp(tArmRX, 0.75 * windup - 2.35 * uppercut, mix);
        tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.28, uppercut);
        tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.28, uppercut);
        tElbowL = THREE.MathUtils.lerp(tElbowL, -0.1, uppercut);
        tElbowR = THREE.MathUtils.lerp(tElbowR, -0.1, uppercut);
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

    // -------------------------------------------------------------------------
    // 9. UNIFIED SPRING-DAMPED SOLVER (smooth zero-snap integration)
    // -------------------------------------------------------------------------
    const s = this.springs;
    const isGroundCrisp = this.flightWeight < 0.25 && this.deadWeight < 0.2;
    const bodyOmega = isGroundCrisp ? 19.0 : 12.0;
    const limbOmega = isGroundCrisp ? 22.0 : 13.5;
    const armOmega = guardPose ? 39 : limbOmega;
    const zeta = isGroundCrisp ? 0.84 : 0.66;

    if (!preserveRigYaw) {
      rig.rotation.x = stepSpring(s.rigPitch, tRigPitch, bodyOmega, zeta, dt);
      rig.rotation.z = stepSpring(s.rigRoll, tRigRoll, bodyOmega, zeta, dt);
    }

    parts.pelvisPivot.position.y = stepSpring(s.pelvisY, tPelvisY, 17.0, 0.78, dt);
    parts.pelvisPivot.rotation.y = stepSpring(s.pelvisYaw, tPelvisYaw, limbOmega, zeta, dt);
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
    // 10. FLAPS, THRUSTERS & REACTOR / DAMAGE EMISSIVES
    // -------------------------------------------------------------------------
    const flapDeploy =
      this.flightWeight > 0.1
        ? brakeStrength > 0.3
          ? 0.95
          : boosting
            ? 0.68
            : 0.25 + speedNorm * 0.3
        : isTakingOff
          ? 0.45
          : 0.06;
    for (const f of parts.flaps) {
      f.pivot.rotation.y = THREE.MathUtils.lerp(f.pivot.rotation.y, f.side * -flapDeploy, blendRate);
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
      }
    }

    const showPalmFlames = (activeFlight || isTakingOff) && !aiming && !isDying;
    if (parts.armL.palmFlame && parts.armR.palmFlame) {
      parts.armL.palmFlame.visible = showPalmFlames;
      parts.armR.palmFlame.visible = showPalmFlames;
      if (showPalmFlames) {
        const palmScale =
          (activeFlight
            ? THREE.MathUtils.lerp(0.45, 1.45, speedRatio + brakeStrength * 0.3)
            : 0.75 + takeoffCoil * 0.45) * flicker;
        parts.armL.palmFlame.scale.set(widthScale * 0.85, palmScale, widthScale * 0.85);
        parts.armR.palmFlame.scale.set(widthScale * 0.85, palmScale, widthScale * 0.85);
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
