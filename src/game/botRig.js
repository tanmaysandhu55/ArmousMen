import * as T from 'three';
import { buildBotGeometry, joints } from './botModel.js';

// Two draws per robot, independent of plate count. Only the pose, damage
// flash and reactor output belong to an individual bot.
export class BotModels {
  constructor(quality) {
    this.quality = quality;
    this.models = new Map();
  }

  create(type, cfg) {
    if (!this.models.has(type)) {
      this.models.set(type, { close: buildBotGeometry(type, true), far: buildBotGeometry(type, false) });
    }
    const models = this.models.get(type);
    const group = new T.Group();
    group.name = cfg.name;
    const bones = [],
      parts = {};
    for (const [name, parent, x, y, z] of joints) {
      const joint = new T.Bone();
      joint.name = name;
      joint.position.set(x, y, z);
      if (parent) {
        const pivot = parts[parent];
        joint.position.sub(pivot.getWorldPosition(new T.Vector3()));
        pivot.add(joint);
      } else group.add(joint);
      bones.push(joint);
      parts[name] = joint;
    }
    group.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(bones);
    const hullMat = new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      metalness: 0.57,
      roughness: 0.32,
      envMapIntensity: 1.48,
    });
    const glow = new T.MeshBasicMaterial({ vertexColors: true });
    function skin(name, material) {
      const mesh = new T.SkinnedMesh(models.close[name], material);
      mesh.name = name;
      mesh.bind(skeleton, new T.Matrix4());
      // Conservative bounds for all poses, never used for combat collision.
      mesh.boundingSphere = new T.Sphere(new T.Vector3(), 2.65);
      mesh.userData.dynamic = true;
      group.add(mesh);
      return mesh;
    }
    const armor = skin('armor', hullMat),
      lights = skin('lights', glow);
    group.scale.setScalar(cfg.radius * 0.5);
    return {
      group,
      parts,
      armor,
      lights,
      skeleton,
      models,
      quality: this.quality,
      age: 0,
      aim: 0,
      kick: 0,
      near: true,
    };
  }
  clear() {
    for (const { close, far } of this.models.values()) {
      for (const level of [close, far]) {
        level.armor.dispose();
        level.lights.dispose();
      }
    }
    this.models.clear();
  }
}

const localVelocity = new T.Vector3();
const inverse = new T.Quaternion();
export function poseBot(enemy, dt, camera) {
  const r = enemy.bot;
  const { parts, armor, lights } = r;
  const range = enemy.cfg.radius * (r.near ? 38 : 32) * (r.quality?.detail ?? 1);
  const near = camera.position.distanceToSquared(enemy.mesh.position) < range * range;
  if (near !== r.near) {
    r.near = near;
    const model = near ? r.models.close : r.models.far;
    armor.geometry = model.armor;
    lights.geometry = model.lights;
  }
  const stunned = enemy.stunTimer > 0 || !!enemy.grippedBy;
  const speed = Math.min(1, enemy.vel.length() / enemy.cfg.speed);
  localVelocity.copy(enemy.vel).applyQuaternion(inverse.copy(enemy.mesh.quaternion).invert());
  const bank = T.MathUtils.clamp(localVelocity.x / enemy.cfg.speed, -1, 1);
  r.age += dt;
  const phase = r.age * 3.2 + enemy.orbitAngle;
  const hover = Math.sin(phase);
  const hit = Math.min(1, Math.max(0, enemy.hitRecoil));
  r.aim = T.MathUtils.damp(
    r.aim,
    enemy.warningActive && !stunned ? 1 : 0,
    enemy.warningActive ? 10 : 6,
    dt,
  );
  r.kick = Math.max(0, r.kick - dt * 5.6);
  const aim = r.aim;
  const kick = r.kick;
  parts.body.position.y = 0.061 * hover;
  parts.body.rotation.set(stunned ? 0.39 : 0.21 * speed - 0.17 * kick, 0, -bank * 0.24);
  parts.head.rotation.set(
    0.043 * hover - 0.15 * speed + 0.26 * hit + 0.18 * Number(stunned),
    Math.sin(phase * 0.65) * 0.22 * (1 - aim),
    -0.09 * hit,
  );
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1;
    const stride = side * Math.sin(phase * 1.32);
    parts['shoulder' + i].rotation.set(
      -0.05 - 0.83 * aim + 0.15 * stride + hit * 0.48,
      0,
      side * (0.16 + 0.18 * speed + 0.22 * hit),
    );
    parts['elbow' + i].rotation.x = -0.38 - 0.32 * aim + 0.37 * kick - 0.09 * hover;
    parts['hip' + i].rotation.set(-0.21 + 0.34 * speed + 0.15 * stride, 0, side * 0.082);
    parts['knee' + i].rotation.x = 0.43 + 0.43 * speed - 0.13 * stride;
    parts['wing' + i].rotation.set(
      -0.12 * speed - 0.09 * aim + 0.12 * kick,
      0,
      side * (0.035 * hover + 0.09 * aim),
    );
  }
  const charge = aim * (0.6 + 0.4 * Math.sin(r.age * 39));
  if (stunned) lights.material.color.setScalar(0.24 + 0.18 * Math.sin(r.age * 32));
  else lights.material.color.setScalar(0.9 + hover * 0.09 + charge * 0.88 + kick * 1.7);
}
