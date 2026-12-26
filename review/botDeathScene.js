import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { CombatManager } from '../src/game/enemies.js';
import { PhysicsWorld } from '../src/game/physics.js';
import { VFXManager } from '../src/game/vfx.js';
import { ENEMY_TYPES } from '../src/game/combatConfig.js';
import { poseBot } from '../src/game/botRig.js';

// A controlled arena for one bot using the actual death path.
// Initialize Rapier once before constructing the trial.
export function botDeathTrial(sound) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 16 / 9, 0.1, 110);
  camera.position.set(-4, 7.8, 15);
  camera.lookAt(1, 3.8, 0);
  const world = new R.World({ x: 0, y: -32, z: 0 });
  const vfx = new VFXManager(scene);
  const physics = new PhysicsWorld(world, scene, vfx, sound);
  const combat = new CombatManager(scene, vfx, sound, physics);
  const floor = R.ColliderDesc.cuboid(40, 1, 40).setTranslation(0, -1, 0);
  const wall = R.ColliderDesc.cuboid(1, 10, 40).setTranslation(8, 9, 0);
  world.createCollider(floor);
  world.createCollider(wall);
  world.step();
  const player = {
    position: new T.Vector3(0, 0, 16),
    shake: 0,
    triggerCameraShake(amount) {
      this.shake = amount;
    },
  };
  const core = new T.Vector3(-25, 4, 0);
  let time = 0,
    mode,
    enemy,
    killCount = 0,
    points = 0;
  const callbacks = {
    onEnemyKilled(e) {
      killCount++;
      points += e.cfg.score;
    },
  };
  function reset(next, low = false, type = 'scout') {
    combat.clear();
    vfx.clear();
    time = points = killCount = player.shake = 0;
    mode = next;
    vfx.effects.low = low;
    const size = ENEMY_TYPES[type].radius / ENEMY_TYPES.scout.radius;
    const shift = 2 * (size - 1);
    combat.spawnEnemy(type, new T.Vector3(-shift, 6 + shift, 0));
    enemy = combat.enemies[0];
    enemy.mesh.rotation.y = -0.24;
    enemy.barBg.visible = false;
    enemy.orbitAngle = 0;
  }
  function step(dt) {
    time += dt;
    player.shake *= Math.exp(-dt * 12);
    vfx.update(dt);
    physics.step(dt);
    if (time < 0.85) {
      poseBot(enemy, dt, camera);
    } else {
      if (enemy.hp > 0) {
        const point = enemy.mesh.position
          .clone()
          .add(
            new T.Vector3(-0.48, 0.42, 0.59).multiplyScalar(enemy.cfg.radius / ENEMY_TYPES.scout.radius),
          );
        const impulse = new T.Vector3(mode === 'punch' ? 34 : 8, 1, -1.3);
        combat.damageEnemy(enemy, enemy.hp, point, '#fff0ae', impulse, true, mode);
      }
      combat.update(dt, player, core, camera, callbacks);
    }
    vfx.effects.present(player, combat, vfx, dt);
    scene.updateMatrixWorld(true);
    return vfx.effects.holdFrame(dt);
  }
  return {
    scene,
    camera,
    world,
    physics,
    vfx,
    combat,
    player,
    reset,
    step,
    get time() {
      return time;
    },
    get points() {
      return points;
    },
    get killCount() {
      return killCount;
    },
  };
}
