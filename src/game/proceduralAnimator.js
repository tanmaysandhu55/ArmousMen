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
 * so joints overshoot slightly and settle organically.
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

/**
 * Modular procedural character animator.
 * Ground animation uses speed- & distance-driven locomotion;
 * Flight animation uses frame-rate independent spring-damped joints across
 * Hover, Cruise, Full Speed/Boost, Turning, Braking/Reversal, Climb/Dive, and Takeoff/Landing.
 */
export class ProceduralAnimator {
  constructor() {
    this.stridePhase = 0;
    this.idlePhase = 0;
    this.hoverPhase = 0;
    this.tremorPhase = 0;

    this.airWeight = 0;
    this.jumpRiseWeight = 0;
    this.fallWeight = 0;
    this.landWeight = 0;
    this.flightWeight = 0;
    this.aimWeight = 0;

    // Ground pose smoothed channels (kept separate so ground animation stays untouched)
    this.pose = {
      pelvisY: 1.02,
      pelvisYaw: 0,
      spinePitch: 0,
      spineYaw: 0,
      spineRoll: 0,
      hipL: 0,
      hipR: 0,
      kneeL: 0.08,
      kneeR: 0.08,
      ankleL: 0,
      ankleR: 0,
      armLX: 0,
      armRX: 0,
      armLZ: 0.14,
      armRZ: -0.14,
      elbowL: -0.22,
      elbowR: -0.22,
      headX: 0,
      headY: 0,
      rigPitch: 0,
      rigRoll: 0,
    };

    // Spring-damped channels for flight joints (allows overshoot, settle, and head/chest-first lag)
    this.springs = {
      rigPitch: makeSpring(0),
      rigRoll: makeSpring(0),
      pelvisY: makeSpring(1.02),
      pelvisYaw: makeSpring(0),
      spinePitch: makeSpring(0),
      spineYaw: makeSpring(0),
      spineRoll: makeSpring(0),
      chestPitch: makeSpring(0),
      chestYaw: makeSpring(0),
      chestRoll: makeSpring(0),
      headX: makeSpring(0),
      headY: makeSpring(0),
      armLX: makeSpring(0),
      armRX: makeSpring(0),
      armLZ: makeSpring(0.14),
      armRZ: makeSpring(-0.14),
      elbowL: makeSpring(-0.22),
      elbowR: makeSpring(-0.22),
      hipL: makeSpring(0),
      hipR: makeSpring(0),
      kneeL: makeSpring(0.08),
      kneeR: makeSpring(0.08),
      ankleL: makeSpring(0),
      ankleR: makeSpring(0),
    };
  }

  reset() {
    this.stridePhase = 0;
    this.idlePhase = 0;
    this.hoverPhase = 0;
    this.tremorPhase = 0;
    this.airWeight = 0;
    this.jumpRiseWeight = 0;
    this.fallWeight = 0;
    this.landWeight = 0;
    this.flightWeight = 0;
    this.aimWeight = 0;

    const defaults = {
      pelvisY: 1.02,
      pelvisYaw: 0,
      spinePitch: 0,
      spineYaw: 0,
      spineRoll: 0,
      chestPitch: 0,
      chestYaw: 0,
      chestRoll: 0,
      hipL: 0,
      hipR: 0,
      kneeL: 0.08,
      kneeR: 0.08,
      ankleL: 0,
      ankleR: 0,
      armLX: 0,
      armRX: 0,
      armLZ: 0.14,
      armRZ: -0.14,
      elbowL: -0.22,
      elbowR: -0.22,
      headX: 0,
      headY: 0,
      rigPitch: 0,
      rigRoll: 0,
    };

    for (const [k, v] of Object.entries(defaults)) {
      if (k in this.pose) this.pose[k] = v;
      if (k in this.springs) {
        this.springs[k].val = v;
        this.springs[k].vel = 0;
      }
    }
  }

  _syncSpringsFromPose() {
    for (const k of Object.keys(this.springs)) {
      if (k in this.pose) {
        this.springs[k].val = this.pose[k];
        this.springs[k].vel = 0;
      }
    }
  }

  update(dt, state, parts, rig, materials) {
    const {
      horizSpeed,
      horizDistMoved,
      velocityY,
      speed,
      grounded,
      jetFlight,
      boosting,
      braking,
      accelAlongVel = 0,
      takeoffAnimTimer = 0,
      aiming,
      aimYawOffset,
      aimPitch,
      turnRate,
      lateralMove = 0,
      landingSquat,
      superheroCrouch,
      stumbleTimer,
      hurtFlash,
      maxFlightSpeed,
      walkSpeed,
      runSpeed,
      sprintSpeed,
      flightHoverThreshold,
      flightHorizontalSpeed,
      flightMaxBankRad,
      flightTurnBankScale,
      thrusterMinScale,
      thrusterMaxScale,
    } = state;

    const blendRate = 1 - Math.exp(-13 * dt);
    const fastBlend = 1 - Math.exp(-18 * dt);

    this.airWeight = THREE.MathUtils.lerp(this.airWeight, grounded ? 0 : 1, blendRate);
    this.flightWeight = THREE.MathUtils.lerp(this.flightWeight, jetFlight ? 1 : 0, blendRate);
    this.aimWeight = THREE.MathUtils.lerp(this.aimWeight, aiming ? 1 : 0, fastBlend);

    const isRising = !grounded && !jetFlight && velocityY > 1.2;
    const isFalling = !grounded && !jetFlight && velocityY <= 1.2;
    this.jumpRiseWeight = THREE.MathUtils.lerp(this.jumpRiseWeight, isRising ? 1 : 0, blendRate);
    this.fallWeight = THREE.MathUtils.lerp(this.fallWeight, isFalling ? 1 : 0, blendRate);

    const landTarget = grounded
      ? clamp01(Math.max(landingSquat * 2.1, superheroCrouch > 0 ? 1 : 0))
      : 0;
    this.landWeight = THREE.MathUtils.lerp(this.landWeight, landTarget, fastBlend);

    this.idlePhase += dt * 2.1;
    this.hoverPhase += dt * 2.7;
    this.tremorPhase += dt * 36.0;

    // -------------------------------------------------------------------------
    // 1. GROUNDED / JUMP / FALL / LANDING ANIMATION (kept intact!)
    // -------------------------------------------------------------------------
    const moveWeight = smoothstep(0.25, 1.35, horizSpeed);
    const walkToRun = smoothstep(walkSpeed + 0.5, runSpeed, horizSpeed);
    const runToSprint = smoothstep(runSpeed + 0.5, sprintSpeed, horizSpeed);

    if (grounded && horizDistMoved > 0.0005) {
      const cycleLen = THREE.MathUtils.lerp(
        2.55,
        THREE.MathUtils.lerp(4.05, 5.2, runToSprint),
        walkToRun
      );
      this.stridePhase += (horizDistMoved / cycleLen) * Math.PI * 2;
    }

    const sSin = Math.sin(this.stridePhase);
    const idleBreath = Math.sin(this.idlePhase) * 0.018;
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

    const gHipL = -sSin * hipAmp;
    const gHipR = sSin * hipAmp;
    const gKneeL = 0.08 + backBendPhaseL * maxKneeAmp + frontSwingL * 0.28 * walkToRun * moveWeight;
    const gKneeR = 0.08 + backBendPhaseR * maxKneeAmp + frontSwingR * 0.28 * walkToRun * moveWeight;

    const armAmp =
      THREE.MathUtils.lerp(0.42, THREE.MathUtils.lerp(0.88, 1.15, runToSprint), walkToRun) *
      moveWeight;
    const baseElbow = THREE.MathUtils.lerp(
      -0.16,
      THREE.MathUtils.lerp(-0.42, THREE.MathUtils.lerp(-1.05, -1.45, runToSprint), walkToRun),
      moveWeight
    );

    const gArmLX = sSin * armAmp;
    const gArmRX = -sSin * armAmp;
    const gElbowL = baseElbow - Math.max(0, -sSin) * 0.22 * moveWeight;
    const gElbowR = baseElbow - Math.max(0, sSin) * 0.22 * moveWeight;

    const bobAmp =
      THREE.MathUtils.lerp(0.032, THREE.MathUtils.lerp(0.075, 0.11, runToSprint), walkToRun) *
      moveWeight;
    const gPelvisY = 1.02 + Math.abs(sSin) * bobAmp + idleBreath * (1 - moveWeight);
    const gPelvisYaw = sSin * (0.1 + 0.12 * walkToRun) * moveWeight;
    const gSpinePitch =
      THREE.MathUtils.lerp(0.06, THREE.MathUtils.lerp(0.24, 0.42, runToSprint), walkToRun) *
      moveWeight;
    const gSpineYaw = -gPelvisYaw * 0.9;

    // Landing compression
    const isHeroSlam = superheroCrouch > 0;
    const lPelvisY = isHeroSlam ? 0.56 : 1.02 - landingSquat * 0.72;
    const lHipL = isHeroSlam ? -0.95 : -landingSquat * 0.95;
    const lHipR = isHeroSlam ? 0.55 : -landingSquat * 0.95;
    const lKneeL = isHeroSlam ? 1.35 : 0.15 + landingSquat * 1.75;
    const lKneeR = isHeroSlam ? 1.15 : 0.15 + landingSquat * 1.75;
    const lSpinePitch = isHeroSlam ? 0.55 : 0.22 + landingSquat * 0.55;

    // Jump Rise & Unpowered Fall poses
    const jHipL = -0.82;
    const jKneeL = 1.28;
    const jHipR = 0.34;
    const jKneeR = 0.36;
    const jArmLX = 0.45;
    const jArmRX = -1.05;
    const jElbowL = -0.55;
    const jElbowR = -0.85;

    const fHipL = -0.36;
    const fKneeL = 0.72;
    const fHipR = -0.18;
    const fKneeR = 0.54;
    const fArmLX = -0.38;
    const fArmRX = -0.38;
    const fArmLZ = 0.68;
    const fArmRZ = -0.68;
    const fElbowL = -0.45;
    const fElbowR = -0.45;

    // -------------------------------------------------------------------------
    // 2. EXPRESSIVE ARTICULATED FLIGHT ANIMATION (spring-damped joints!)
    // -------------------------------------------------------------------------
    if (this.flightWeight > 0.08 && jetFlight) {
      const hoverThresh = flightHoverThreshold ?? 10;
      const horizFull = flightHorizontalSpeed ?? 56;

      // Continuous blend weights from speed, turn rate, and acceleration
      const brakeStrength = clamp01(
        (braking ? 1.0 : 0.0) + clamp01((-accelAlongVel - 16) / 38) * 0.9
      );
      const speedNorm = smoothstep(hoverThresh, horizFull, speed);
      const fullSpeedW = smoothstep(horizFull * 0.85, maxFlightSpeed * 1.18, speed) * (1 - brakeStrength);
      const cruiseW = clamp01(speedNorm - fullSpeedW) * (1 - brakeStrength);
      const hoverW = clamp01(1 - speedNorm) * (1 - brakeStrength * 0.6);

      // Vertical climb / dive blend
      const climbW = smoothstep(5, 36, velocityY);
      const diveW = smoothstep(5, 42, -velocityY);

      // Turn signal (-1 turning right, +1 turning left)
      const turnInput = THREE.MathUtils.clamp(turnRate * 0.32 + lateralMove * 0.65, -1.4, 1.4);
      const turnAbs = clamp01(Math.abs(turnInput));

      // Take-off coil/push-off transient (first 0.1s crouch, then 0.18s leg/arm push-off)
      let takeoffCoil = 0;
      let takeoffPush = 0;
      if (takeoffAnimTimer > 0.18) {
        takeoffCoil = clamp01((takeoffAnimTimer - 0.18) / 0.1);
      } else if (takeoffAnimTimer > 0) {
        takeoffPush = clamp01(takeoffAnimTimer / 0.18);
      }

      // Hover micro-balance & clearly visible bob
      const hBob = Math.sin(this.hoverPhase) * 0.14;
      const hBalanceL = Math.sin(this.hoverPhase * 0.85) * 0.09;
      const hBalanceR = Math.cos(this.hoverPhase * 0.95) * 0.09;

      // Wind tremor at full speed / boost
      const tremorAmp = fullSpeedW * (boosting ? 0.065 : 0.04);
      const tremorA = Math.sin(this.tremorPhase) * tremorAmp;
      const tremorB = Math.cos(this.tremorPhase * 1.17) * tremorAmp;

      // --- Target Rig Pitch & Roll (under YXZ: +X pitches head forward toward travel direction) ---
      // Hover: upright (0.04); Cruise: tilted forward (~0.92); Full speed: horizontal (~1.36); Braking: swings upright/back (-0.24)
      let targetRigPitch =
        hoverW * 0.04 +
        cruiseW * 0.92 +
        fullSpeedW * 1.36 +
        brakeStrength * -0.24 +
        diveW * 0.24 -
        climbW * 0.24;
      targetRigPitch = THREE.MathUtils.clamp(targetRigPitch, -0.38, 1.46);

      const maxBank = flightMaxBankRad ?? 0.68;
      // Under YXZ with Ry(PI): positive Z roll tilts head toward world RIGHT (banking into right turn)
      const targetRigRoll = THREE.MathUtils.clamp(
        -turnRate * (flightTurnBankScale ?? 0.16) + lateralMove * 0.44,
        -maxBank,
        maxBank
      );

      // --- Spine & Chest Arch + Turn Lead (chest & head lead turn, pelvis follows) ---
      let targetPelvisY = 1.02 + hoverW * hBob - takeoffCoil * 0.28;
      let targetPelvisYaw = turnInput * 0.18;

      let targetSpinePitch =
        hoverW * 0.04 +
        cruiseW * -0.18 +
        fullSpeedW * -0.28 +
        brakeStrength * 0.22 +
        climbW * -0.24 +
        diveW * 0.16 +
        takeoffCoil * 0.35;

      let targetChestPitch =
        cruiseW * -0.12 +
        fullSpeedW * -0.18 +
        climbW * -0.16 +
        diveW * 0.12;

      const targetSpineYaw = turnInput * 0.24;
      const targetChestYaw = turnInput * 0.34;
      const targetSpineRoll = -turnInput * 0.12;
      const targetChestRoll = -turnInput * 0.14;

      // Head looks up/ahead against forward body pitch & leads into turns
      let targetHeadX =
        hoverW * 0.06 +
        cruiseW * -0.44 +
        fullSpeedW * -0.7 +
        brakeStrength * 0.22 -
        climbW * 0.22 +
        diveW * 0.24;
      targetHeadX = THREE.MathUtils.clamp(targetHeadX - aimPitch * 0.35, -0.85, 0.45);
      let targetHeadY = THREE.MathUtils.clamp(turnInput * 0.48, -0.62, 0.62);

      // --- Shoulders & Elbows ---
      // Hover: exaggerated arms clearly out (1.08 rad), elbows bent (-0.78), palms facing ground!
      let targetArmLX =
        hoverW * (-0.28 + hBalanceL) +
        cruiseW * 0.62 +
        fullSpeedW * (0.78 + tremorA) +
        brakeStrength * -0.78 +
        climbW * 0.32 +
        diveW * 0.22 -
        takeoffCoil * 0.45 +
        takeoffPush * 0.55;

      let targetArmRX =
        hoverW * (-0.24 + hBalanceR) +
        cruiseW * 0.62 +
        fullSpeedW * (boosting ? -1.52 : 0.78 + tremorB) +
        brakeStrength * -0.78 +
        climbW * 0.32 +
        diveW * 0.22 -
        takeoffCoil * 0.45 +
        takeoffPush * 0.55;

      let targetArmLZ =
        hoverW * (1.08 + hBalanceL * 0.6) +
        cruiseW * 0.34 +
        fullSpeedW * 0.2 +
        brakeStrength * 0.96 -
        diveW * 0.14;

      let targetArmRZ =
        hoverW * (-1.08 + hBalanceR * 0.6) +
        cruiseW * -0.34 +
        fullSpeedW * (boosting ? -0.1 : -0.2) +
        brakeStrength * -0.96 +
        diveW * 0.14;

      let targetElbowL =
        hoverW * -0.78 +
        cruiseW * -0.28 +
        fullSpeedW * (-0.18 + tremorB) +
        brakeStrength * -0.32;

      let targetElbowR =
        hoverW * -0.78 +
        cruiseW * -0.28 +
        fullSpeedW * (boosting ? -0.06 : -0.18 + tremorA) +
        brakeStrength * -0.32;

      // Turn asymmetry: inner arm tucks in tight, outer arm extends outward!
      if (turnAbs > 0.02) {
        const turningRight = turnInput < 0;
        if (turningRight) {
          targetArmRZ += turnAbs * 0.22;
          targetElbowR -= turnAbs * 0.68;
          targetArmLZ += turnAbs * 0.52;
          targetElbowL = THREE.MathUtils.lerp(targetElbowL, -0.1, turnAbs);
        } else {
          targetArmLZ -= turnAbs * 0.22;
          targetElbowL -= turnAbs * 0.68;
          targetArmRZ -= turnAbs * 0.52;
          targetElbowR = THREE.MathUtils.lerp(targetElbowR, -0.1, turnAbs);
        }
      }

      // --- Hips, Knees & Ankles ---
      // Hover: left leg straighter, right knee visibly bent (+1.12)!
      // Cruise/Full speed: legs straight back (hip+knee+ankle ~= 0) so flames always point strictly opposite to thrust!
      // Braking: legs kick forward (-0.78), ankles point thrusters forward (-0.42) against motion!
      let targetHipL =
        hoverW * (0.06 + hBalanceL * 0.4) +
        cruiseW * 0.06 +
        fullSpeedW * (0.02 + tremorA) +
        brakeStrength * -0.78 +
        takeoffCoil * -0.55 +
        takeoffPush * 0.25;

      let targetHipR =
        hoverW * (-0.58 + hBalanceR * 0.4) +
        cruiseW * 0.14 +
        fullSpeedW * (0.06 + tremorB) +
        brakeStrength * -0.54 +
        takeoffCoil * -0.45 +
        takeoffPush * 0.25;

      let targetKneeL =
        hoverW * 0.16 +
        cruiseW * 0.08 +
        fullSpeedW * (0.04 + Math.abs(tremorB)) +
        brakeStrength * 0.28 +
        takeoffCoil * 0.95;

      let targetKneeR =
        hoverW * 1.12 +
        cruiseW * 0.16 +
        fullSpeedW * (0.08 + Math.abs(tremorA)) +
        brakeStrength * 0.46 +
        takeoffCoil * 0.85;

      if (turnAbs > 0.02) {
        if (turnInput < 0) targetKneeR += turnAbs * 0.32;
        else targetKneeL += turnAbs * 0.32;
      }

      // Keep ankles aligned inline with leg in cruise/full-speed (-0.12) so flames trail cleanly behind boots;
      // kick forward (-0.45) on brake!
      const targetAnkleL =
        hoverW * 0.14 + cruiseW * -0.1 + fullSpeedW * -0.12 + brakeStrength * -0.45;
      const targetAnkleR =
        hoverW * 0.28 + cruiseW * -0.16 + fullSpeedW * -0.14 + brakeStrength * -0.38;

      if (this.aimWeight > 0.001) {
        const aimShoulderX = -Math.PI / 2 - aimPitch * 0.7;
        targetArmLX = THREE.MathUtils.lerp(targetArmLX, aimShoulderX, this.aimWeight);
        targetArmRX = THREE.MathUtils.lerp(targetArmRX, aimShoulderX, this.aimWeight);
        targetArmLZ = THREE.MathUtils.lerp(targetArmLZ, 0.08, this.aimWeight);
        targetArmRZ = THREE.MathUtils.lerp(targetArmRZ, -0.08, this.aimWeight);
        targetElbowL = THREE.MathUtils.lerp(targetElbowL, -0.08, this.aimWeight);
        targetElbowR = THREE.MathUtils.lerp(targetElbowR, -0.08, this.aimWeight);
      }

      if (stumbleTimer > 0) {
        targetRigPitch -= 0.3 * (stumbleTimer / 0.32);
      }

      // Step frame-rate independent spring-dampers (+targetRigPitch under YXZ!)
      const s = this.springs;
      const pRigPitch = stepSpring(s.rigPitch, targetRigPitch, 10.5, 0.66, dt);
      const pRigRoll = stepSpring(s.rigRoll, targetRigRoll, 11.5, 0.64, dt);

      const pPelvisY = stepSpring(s.pelvisY, targetPelvisY, 14.0, 0.72, dt);
      const pPelvisYaw = stepSpring(s.pelvisYaw, targetPelvisYaw, 9.5, 0.68, dt);

      const pSpinePitch = stepSpring(s.spinePitch, targetSpinePitch, 13.5, 0.66, dt);
      const pSpineYaw = stepSpring(s.spineYaw, targetSpineYaw, 15.0, 0.65, dt);
      const pSpineRoll = stepSpring(s.spineRoll, targetSpineRoll, 14.0, 0.68, dt);

      const pChestPitch = stepSpring(s.chestPitch, targetChestPitch, 16.5, 0.64, dt);
      const pChestYaw = stepSpring(s.chestYaw, targetChestYaw, 18.0, 0.62, dt);
      const pChestRoll = stepSpring(s.chestRoll, targetChestRoll, 16.5, 0.65, dt);

      const pHeadX = stepSpring(s.headX, targetHeadX, 17.5, 0.68, dt);
      const pHeadY = stepSpring(s.headY, targetHeadY, 19.0, 0.64, dt);

      const pArmLX = stepSpring(s.armLX, targetArmLX, 13.5, 0.62, dt);
      const pArmRX = stepSpring(s.armRX, targetArmRX, 13.5, 0.62, dt);
      const pArmLZ = stepSpring(s.armLZ, targetArmLZ, 14.5, 0.63, dt);
      const pArmRZ = stepSpring(s.armRZ, targetArmRZ, 14.5, 0.63, dt);
      const pElbowL = stepSpring(s.elbowL, targetElbowL, 15.0, 0.64, dt);
      const pElbowR = stepSpring(s.elbowR, targetElbowR, 15.0, 0.64, dt);

      const pHipL = stepSpring(s.hipL, targetHipL, 10.5, 0.66, dt);
      const pHipR = stepSpring(s.hipR, targetHipR, 10.5, 0.66, dt);
      const pKneeL = stepSpring(s.kneeL, targetKneeL, 11.5, 0.65, dt);
      const pKneeR = stepSpring(s.kneeR, targetKneeR, 11.5, 0.65, dt);
      const pAnkleL = stepSpring(s.ankleL, targetAnkleL, 12.5, 0.66, dt);
      const pAnkleR = stepSpring(s.ankleR, targetAnkleR, 12.5, 0.66, dt);

      // Apply directly to rig & mirror to this.pose so landing transition stays seamless
      rig.rotation.x = this.pose.rigPitch = pRigPitch;
      rig.rotation.z = this.pose.rigRoll = pRigRoll;

      parts.pelvisPivot.position.y = this.pose.pelvisY = pPelvisY;
      parts.pelvisPivot.rotation.y = this.pose.pelvisYaw = pPelvisYaw;
      parts.spinePivot.rotation.x = this.pose.spinePitch = pSpinePitch;
      parts.spinePivot.rotation.y = this.pose.spineYaw = pSpineYaw;
      parts.spinePivot.rotation.z = this.pose.spineRoll = pSpineRoll;

      if (parts.chest) {
        parts.chest.rotation.x = pChestPitch;
        parts.chest.rotation.y = pChestYaw;
        parts.chest.rotation.z = pChestRoll;
      }

      parts.head.rotation.x = this.pose.headX = pHeadX;
      parts.head.rotation.y = this.pose.headY = pHeadY;

      parts.armL.shoulder.rotation.x = this.pose.armLX = pArmLX;
      parts.armR.shoulder.rotation.x = this.pose.armRX = pArmRX;
      parts.armL.shoulder.rotation.z = this.pose.armLZ = pArmLZ;
      parts.armR.shoulder.rotation.z = this.pose.armRZ = pArmRZ;
      parts.armL.elbow.rotation.x = this.pose.elbowL = pElbowL;
      parts.armR.elbow.rotation.x = this.pose.elbowR = pElbowR;

      parts.legL.leg.rotation.x = this.pose.hipL = pHipL;
      parts.legR.leg.rotation.x = this.pose.hipR = pHipR;
      parts.legL.knee.rotation.x = this.pose.kneeL = pKneeL;
      parts.legR.knee.rotation.x = this.pose.kneeR = pKneeR;
      if (parts.legL.ankle) parts.legL.ankle.rotation.x = this.pose.ankleL = pAnkleL;
      if (parts.legR.ankle) parts.legR.ankle.rotation.x = this.pose.ankleR = pAnkleR;

      // Flaps & thruster scaling
      const targetFlapAngle = brakeStrength > 0.3 ? 0.95 : boosting ? 0.68 : 0.25 + speedNorm * 0.3;
      for (const f of parts.flaps) {
        f.pivot.rotation.y = THREE.MathUtils.lerp(
          f.pivot.rotation.y,
          f.side * -targetFlapAngle,
          blendRate
        );
      }

      const minT = thrusterMinScale ?? 0.55;
      const maxT = thrusterMaxScale ?? 2.4;
      const speedRatio = clamp01(speed / Math.max(1, maxFlightSpeed));
      const flameScale = THREE.MathUtils.lerp(
        minT,
        maxT,
        clamp01(speedRatio * 0.85 + (boosting ? 0.45 : 0) + brakeStrength * 0.35)
      );
      const flicker = 0.88 + Math.random() * 0.24;
      const widthScale = 0.8 + speedRatio * 0.45 + (boosting ? 0.3 : 0);
      parts.legL.bootFlame.visible = true;
      parts.legR.bootFlame.visible = true;
      parts.legL.bootFlame.scale.set(widthScale, flameScale * flicker, widthScale);
      parts.legR.bootFlame.scale.set(widthScale, flameScale * flicker, widthScale);

      const palmJet = !aiming;
      parts.armL.palmFlame.visible = palmJet;
      parts.armR.palmFlame.visible = palmJet;
      if (palmJet) {
        const palmScale = THREE.MathUtils.lerp(0.45, 1.45, speedRatio + brakeStrength * 0.3) * flicker;
        parts.armL.palmFlame.scale.set(widthScale * 0.85, palmScale, widthScale * 0.85);
        parts.armR.palmFlame.scale.set(widthScale * 0.85, palmScale, widthScale * 0.85);
      }

      if (hurtFlash > 0) {
        materials.primary.emissive.set('#ff2222');
        materials.primary.emissiveIntensity = hurtFlash * 3.0;
      } else {
        materials.primary.emissive.set('#000000');
        materials.primary.emissiveIntensity = 0;
      }
      return;
    }

    // -------------------------------------------------------------------------
    // 3. GROUND / UNPOWERED JUMP / FALL / LANDING APPLY (unchanged behavior!)
    // -------------------------------------------------------------------------
    let tPelvisY = THREE.MathUtils.lerp(gPelvisY, lPelvisY, this.landWeight);
    let tPelvisYaw = gPelvisYaw * (1 - this.airWeight) * (1 - this.landWeight * 0.6);
    let tSpinePitch = THREE.MathUtils.lerp(gSpinePitch, lSpinePitch, this.landWeight);
    let tSpineYaw = gSpineYaw * (1 - this.airWeight);

    let tHipL = THREE.MathUtils.lerp(gHipL, lHipL, this.landWeight);
    let tHipR = THREE.MathUtils.lerp(gHipR, lHipR, this.landWeight);
    let tKneeL = THREE.MathUtils.lerp(gKneeL, lKneeL, this.landWeight);
    let tKneeR = THREE.MathUtils.lerp(gKneeR, lKneeR, this.landWeight);

    let tArmLX = gArmLX;
    let tArmRX = gArmRX;
    let tArmLZ = 0.14 + this.landWeight * 0.25;
    let tArmRZ = -0.14 - this.landWeight * 0.25;
    let tElbowL = gElbowL;
    let tElbowR = gElbowR;

    if (this.airWeight > 0.001) {
      const airNorm = this.jumpRiseWeight + this.fallWeight + 0.0001;
      const wJump = this.jumpRiseWeight / airNorm;
      const wFall = this.fallWeight / airNorm;

      tPelvisY = THREE.MathUtils.lerp(tPelvisY, 1.02, this.airWeight);
      tSpinePitch = THREE.MathUtils.lerp(tSpinePitch, 0.06 * wJump - 0.08 * wFall, this.airWeight);
      tHipL = THREE.MathUtils.lerp(tHipL, jHipL * wJump + fHipL * wFall, this.airWeight);
      tHipR = THREE.MathUtils.lerp(tHipR, jHipR * wJump + fHipR * wFall, this.airWeight);
      tKneeL = THREE.MathUtils.lerp(tKneeL, jKneeL * wJump + fKneeL * wFall, this.airWeight);
      tKneeR = THREE.MathUtils.lerp(tKneeR, jKneeR * wJump + fKneeR * wFall, this.airWeight);
      tArmLX = THREE.MathUtils.lerp(tArmLX, jArmLX * wJump + fArmLX * wFall, this.airWeight);
      tArmRX = THREE.MathUtils.lerp(tArmRX, jArmRX * wJump + fArmRX * wFall, this.airWeight);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.22 * wJump + fArmLZ * wFall, this.airWeight);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.22 * wJump + fArmRZ * wFall, this.airWeight);
      tElbowL = THREE.MathUtils.lerp(tElbowL, jElbowL * wJump + fElbowL * wFall, this.airWeight);
      tElbowR = THREE.MathUtils.lerp(tElbowR, jElbowR * wJump + fElbowR * wFall, this.airWeight);
    }

    if (this.aimWeight > 0.001) {
      tSpineYaw = THREE.MathUtils.lerp(tSpineYaw, aimYawOffset, this.aimWeight);
      const aimShoulderX = -Math.PI / 2 - aimPitch * 0.7;
      tArmLX = THREE.MathUtils.lerp(tArmLX, aimShoulderX, this.aimWeight);
      tArmRX = THREE.MathUtils.lerp(tArmRX, aimShoulderX, this.aimWeight);
      tArmLZ = THREE.MathUtils.lerp(tArmLZ, 0.06, this.aimWeight);
      tArmRZ = THREE.MathUtils.lerp(tArmRZ, -0.06, this.aimWeight);
      tElbowL = THREE.MathUtils.lerp(tElbowL, -0.08, this.aimWeight);
      tElbowR = THREE.MathUtils.lerp(tElbowR, -0.08, this.aimWeight);
    }

    const p = this.pose;
    p.pelvisY = THREE.MathUtils.lerp(p.pelvisY, tPelvisY, fastBlend);
    p.pelvisYaw = THREE.MathUtils.lerp(p.pelvisYaw, tPelvisYaw, fastBlend);
    p.spinePitch = THREE.MathUtils.lerp(p.spinePitch, tSpinePitch, blendRate);
    p.spineYaw = THREE.MathUtils.lerp(p.spineYaw, tSpineYaw, fastBlend);
    p.spineRoll = THREE.MathUtils.lerp(
      p.spineRoll,
      THREE.MathUtils.clamp(-turnRate * 0.075, -0.25, 0.25),
      blendRate
    );

    p.hipL = THREE.MathUtils.lerp(p.hipL, tHipL, fastBlend);
    p.hipR = THREE.MathUtils.lerp(p.hipR, tHipR, fastBlend);
    p.kneeL = THREE.MathUtils.lerp(p.kneeL, tKneeL, fastBlend);
    p.kneeR = THREE.MathUtils.lerp(p.kneeR, tKneeR, fastBlend);
    p.ankleL = THREE.MathUtils.lerp(p.ankleL, grounded ? 0 : 0.25, fastBlend);
    p.ankleR = THREE.MathUtils.lerp(p.ankleR, grounded ? 0 : 0.25, fastBlend);

    p.armLX = THREE.MathUtils.lerp(p.armLX, tArmLX, fastBlend);
    p.armRX = THREE.MathUtils.lerp(p.armRX, tArmRX, fastBlend);
    p.armLZ = THREE.MathUtils.lerp(p.armLZ, tArmLZ, fastBlend);
    p.armRZ = THREE.MathUtils.lerp(p.armRZ, tArmRZ, fastBlend);
    p.elbowL = THREE.MathUtils.lerp(p.elbowL, tElbowL, fastBlend);
    p.elbowR = THREE.MathUtils.lerp(p.elbowR, tElbowR, fastBlend);

    let targetRigPitch = 0;
    let targetRigRoll = THREE.MathUtils.clamp(-turnRate * 0.08 * moveWeight, -0.24, 0.24);
    if (stumbleTimer > 0) {
      targetRigPitch -= 0.28 * (stumbleTimer / 0.32);
    }
    p.rigPitch = THREE.MathUtils.lerp(p.rigPitch, targetRigPitch, blendRate);
    p.rigRoll = THREE.MathUtils.lerp(p.rigRoll, targetRigRoll, blendRate);

    rig.rotation.x = p.rigPitch;
    rig.rotation.z = p.rigRoll;

    parts.pelvisPivot.position.y = p.pelvisY;
    parts.pelvisPivot.rotation.y = p.pelvisYaw;
    parts.spinePivot.rotation.x = p.spinePitch;
    parts.spinePivot.rotation.y = p.spineYaw;
    parts.spinePivot.rotation.z = p.spineRoll;

    if (parts.chest) {
      parts.chest.rotation.x = THREE.MathUtils.lerp(parts.chest.rotation.x, 0, blendRate);
      parts.chest.rotation.y = THREE.MathUtils.lerp(parts.chest.rotation.y, 0, blendRate);
      parts.chest.rotation.z = THREE.MathUtils.lerp(parts.chest.rotation.z, 0, blendRate);
    }

    parts.legL.leg.rotation.x = p.hipL;
    parts.legR.leg.rotation.x = p.hipR;
    parts.legL.knee.rotation.x = p.kneeL;
    parts.legR.knee.rotation.x = p.kneeR;
    if (parts.legL.ankle) parts.legL.ankle.rotation.x = p.ankleL;
    if (parts.legR.ankle) parts.legR.ankle.rotation.x = p.ankleR;

    parts.armL.shoulder.rotation.x = p.armLX;
    parts.armR.shoulder.rotation.x = p.armRX;
    parts.armL.shoulder.rotation.z = p.armLZ;
    parts.armR.shoulder.rotation.z = p.armRZ;
    parts.armL.elbow.rotation.x = p.elbowL;
    parts.armR.elbow.rotation.x = p.elbowR;

    p.headX = THREE.MathUtils.lerp(
      p.headX,
      THREE.MathUtils.clamp(-aimPitch * (0.3 + 0.45 * this.aimWeight), -0.45, 0.45),
      blendRate
    );
    p.headY = THREE.MathUtils.lerp(
      p.headY,
      THREE.MathUtils.clamp(aimYawOffset * (1 - this.aimWeight * 0.7) * 0.4, -0.5, 0.5),
      blendRate
    );
    parts.head.rotation.x = p.headX;
    parts.head.rotation.y = p.headY;

    for (const f of parts.flaps) {
      f.pivot.rotation.y = THREE.MathUtils.lerp(f.pivot.rotation.y, f.side * -0.06, blendRate);
    }

    const flying = !grounded;
    parts.legL.bootFlame.visible = flying;
    parts.legR.bootFlame.visible = flying;
    if (flying) {
      const fScale = 0.55 + Math.min(0.6, speed / 30);
      parts.legL.bootFlame.scale.set(0.85, fScale, 0.85);
      parts.legR.bootFlame.scale.set(0.85, fScale, 0.85);
    }
    parts.armL.palmFlame.visible = false;
    parts.armR.palmFlame.visible = false;

    // Keep springs warm with current pose so engaging flight mid-stride never pops!
    this._syncSpringsFromPose();

    if (hurtFlash > 0) {
      materials.primary.emissive.set('#ff2222');
      materials.primary.emissiveIntensity = hurtFlash * 3.0;
    } else {
      materials.primary.emissive.set('#000000');
      materials.primary.emissiveIntensity = 0;
    }
  }
}
