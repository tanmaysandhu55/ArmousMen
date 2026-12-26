import { Vector3 } from 'three';

// Fixed camera and simulation times for the checkpoint and current build.
export function combatView(camera, pos, dir, id) {
  const side = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const center = pos.clone().add(new Vector3(0, 1, 0));
  camera.position
    .copy(center)
    .addScaledVector(dir, -4)
    .addScaledVector(side, id === 0 ? 12 : 8);
  camera.lookAt(center.addScaledVector(dir, id === 0 ? 9 : 5));
  camera.updateMatrixWorld(true);
}

export function combatShot(id, player, combat, vfx, camera, dir, callbacks) {
  const pos = player.position;
  const goal = pos.clone().addScaledVector(dir, id === 0 ? 39 : 19);
  goal.y += 2.5;
  const dt = 1 / 60;
  combat.clear();
  vfx.clear();
  const core = new Vector3(0, 19.5, -12);
  if (id === 3) {
    vfx.spawnSingularity(player.getMuzzleWorldPos(true), dir, '#9448ff');
  } else {
    combat.spawnEnemy('scout', goal);
    if (id === 2) {
      const origin = player.getMuzzleWorldPos(true);
      combat.fireUnibeam(origin, goal.clone().sub(origin).normalize(), '#65caff', 30);
    } else {
      combat.fireMissileSalvo(
        player.getMissilePodWorldPositions(),
        dir,
        id === 0 ? 5 : 1,
        '#60dfff',
        30,
      );
    }
  }
  for (let frame = 0; frame < [12, 15, 4, 42][id]; frame++) {
    vfx.update(dt);
    combat.update(dt, player, core, camera, callbacks);
    vfx.effects?.present(player, combat, vfx, dt);
  }
}
