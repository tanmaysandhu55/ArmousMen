import { boostPulse } from './flightFlow.js';
import { Box3, Euler, MathUtils, Vector3 } from 'three';
import { CHARACTER_PHYSICS_CONFIG as cfg } from './physics.js';

const bounds = new Box3();
const focus = new Vector3(),
  point = new Vector3(),
  side = new Vector3();
const offset = new Vector3(),
  desired = new Vector3(),
  safe = new Vector3();
const trial = new Vector3(),
  motion = new Vector3(),
  angles = new Euler(0, 0, 0, 'YXZ');

function include(joint) {
  bounds.expandByPoint(joint.getWorldPosition(point));
}

// Fit the animated body, excluding particle trails, lock rings and weapon flashes.
export function frameFlight(camera, player, physics, lag, dt, elapsed, ultCamWeight) {
  const { head, armL, armR, legL, legR, pelvisPivot } = player.parts;
  bounds.makeEmpty();
  include(head);
  include(pelvisPivot);
  include(armL.palmGlow);
  include(armR.palmGlow);
  include(legL.foot);
  include(legR.foot);
  bounds.getCenter(focus);
  const radius = bounds.getSize(point).length() * 0.5 + 0.38;
  const halfAngle = MathUtils.degToRad(camera.fov * 0.5);
  const halfWidth = Math.atan(Math.tan(halfAngle) * camera.aspect);
  const clearance = radius / Math.sin(Math.min(halfAngle * 0.78, halfWidth * 0.82));
  // Leave headroom for the launched bot without rotating the player's aim.
  const target = player.airCombo?.target;
  const lift = target ? MathUtils.clamp(target.mesh.position.y - focus.y - 1, 0, 10) : 0;
  const slam = player.meteor.cameraWeight;
  const pitch = MathUtils.lerp(player.pitch + player.skyDomePitchKick, player.meteor.cameraPitch, slam);
  // Let the camera trail the launch, then ease it closer once cruising.
  // Keep collision checks and the aim ray independent of the lean.
  const cruise = MathUtils.smoothstep(player.velocity.length(), 24, 104);
  const bank = MathUtils.clamp(player.cameraBankRoll || 0, -0.14, 0.14);
  const surge = boostPulse(player.boostAge ?? 1);
  const reach = Math.max(
    clearance,
    cfg.cameraDistFlight + 1.05 + 0.86 * surge - 0.56 * cruise + lift * 0.52 + 3.5 * slam + 1.85 * ultCamWeight + player.dashFovPulse * 0.75,
  );
  angles.set(pitch, player.yaw, 0);
  offset.set((0.66 - bank * 2.2) * Math.min(1, camera.aspect), 0.72 - 0.24 * cruise, reach).applyEuler(angles);
  motion.copy(player.velocity).multiplyScalar(-0.012).clampLength(0, 1.12);
  lag.lerp(motion, 1 - Math.exp(-10.5 * dt));
  desired.copy(focus).add(offset).add(lag);
  if (player.cameraShake > 0) {
    desired.addScaledVector(player.cameraShakeDir, player.cameraShake * Math.sin(elapsed * 58) * 0.55);
  }
  // Smooth in relation to the suit. Recheck the final position after interpolation
  // so a sharp turn cannot drag the camera through a wall or the pilot.
  trial.copy(camera.position).lerp(desired, 1 - Math.exp(-20 * dt));
  trial.sub(desired).clampLength(0, 0.95).add(desired);
  safe.copy(physics ? physics.castCameraSphere(focus, trial) : trial);
  if (safe.distanceTo(focus) < clearance) {
    // Prefer lifting over an obstruction, then try either shoulder.
    side.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    for (const direction of [0, 1, -1, 2]) {
      if (safe.distanceTo(focus) >= clearance) break;
      trial.copy(focus);
      if (direction === 2) trial.sub(offset);
      else if (direction) trial.addScaledVector(side, direction * reach);
      else trial.addScaledVector(offset, 0.16);
      trial.y += direction === 0 ? reach : 1.25;
      const candidate = physics ? physics.castCameraSphere(focus, trial) : trial;
      if (candidate.distanceToSquared(focus) > safe.distanceToSquared(focus)) safe.copy(candidate);
    }
  }
  camera.position.copy(safe);
  focus.y += lift * 0.32;
  camera.lookAt(focus);
  camera.rotateX(Math.atan(0.16 * Math.tan(halfAngle)));
  camera.rotateY(-Math.atan(0.095 * Math.tan(Math.min(halfAngle, halfWidth))));
  camera.rotateZ(bank);
  camera.updateMatrixWorld();
}
