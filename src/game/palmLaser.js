import * as T from 'three';
import { PalmLaserBatch } from './palmLaserBatch.js';

// The fastest suit fires every 100 ms and a projectile lives for 1.45 s.
// Keep room for the last half-second of sparks after a late hit.
const CAPACITY = 22;
const CHARGE = 0.15;
const white = new T.Color(1, 0.96, 0.85);
const up = new T.Vector3(0, 1, 0),
  forward = new T.Vector3(0, 0, 1);
const point = new T.Vector3(),
  tangent = new T.Vector3(),
  bitangent = new T.Vector3();
const ray = new T.Raycaster();
const intersections = [];
const stampGeo = new T.PlaneGeometry();
const stampShader = {
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -2,
  vertexShader: `
    varying vec2 coord;
    void main(){
      coord=uv*2.-1.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    varying vec2 coord;
    uniform float age;
    void main(){
      float a=atan(coord.y,coord.x);
      float r=length(coord)*(1.+.09*sin(9.*a)+.05*sin(23.*a));
      float edge=1.-smoothstep(.36,.88,r);
      float burn=smoothstep(.21,.48,r)*exp(-age*4.);
      gl_FragColor=vec4(vec3(.016,.009,.013)+burn*vec3(2.,.37,.06),
        .86*edge*(1.-smoothstep(.4,2.,age)));
    }`,
};

export function createScorch(parent) {
  const stamp = new T.Mesh(
    stampGeo,
    new T.ShaderMaterial({ ...stampShader, uniforms: { age: { value: 0 } } }),
  );
  stamp.visible = false;
  stamp.userData.dynamic = true;
  parent.add(stamp);
  return stamp;
}

function createSlot(parent) {
  const stamp = createScorch(parent);
  return {
    stamp,
    active: false,
    age: 0,
    origin: new T.Vector3(),
    start: new T.Vector3(),
    end: new T.Vector3(),
    normal: new T.Vector3(),
    direction: new T.Vector3(),
    color: new T.Color(),
    local: new T.Vector3(),
    rotation: new T.Quaternion(),
    sparks: Array.from({ length: 10 }, () => ({ pos: new T.Vector3(), vel: new T.Vector3() })),
  };
}

function release(s) {
  s.active = s.stamp.visible = false;
  s.shot = s.anchor = s.target = s.mount = null;
}

// The combat radius includes an aim allowance. Keep the flash at the
// simulation contact but put the scorch on actual armor, never in empty air.
function placeStamp(s, enemy) {
  const mark = s.stamp;
  mark.scale.setScalar(enemy?.mesh ? 0.46 : 1.16);
  if (enemy) {
    const root = enemy.mesh;
    // SkinnedMesh refreshes its inverse bind transform in updateMatrixWorld.
    root.parent?.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    ray.set(s.end, point.subVectors(root.position, s.end).normalize());
    intersections.length = 0;
    ray.intersectObject(root, true, intersections);
    const hit = intersections.find((h) => h.face && h.object.visible && !h.object.material.transparent);
    intersections.length = 0;
    if (!hit) return;
    s.normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    mark.position.copy(hit.point);
    s.target = root;
    // Every bot triangle is rigidly attached to one joint. Follow that plate
    // during recoil while using the combat root to detect despawns.
    s.mount =
      enemy.bot && hit.object.isSkinnedMesh
        ? hit.object.skeleton.bones[hit.object.geometry.attributes.skinIndex.getX(hit.face.a)]
        : root;
  } else mark.position.copy(s.end);
  mark.position.addScaledVector(s.normal, 0.014);
  mark.quaternion.setFromUnitVectors(forward, s.normal);
  if (s.target) {
    s.mount.worldToLocal(s.local.copy(mark.position));
    s.mount.getWorldQuaternion(s.rotation).invert().multiply(mark.quaternion);
  }
  mark.visible = true;
}

function pulse(light, position, color, power) {
  if (power <= light.intensity) return;
  light.position.copy(position);
  light.color.copy(color);
  light.intensity = power;
}

function updateCharge(batch, s, light) {
  const t = s.age / CHARGE;
  const fade = 1 - T.MathUtils.smoothstep(s.age, CHARGE, CHARGE + 0.055);
  const growth = Math.min(1, t);
  const power = (0.4 + 0.6 * growth) * fade;
  pulse(light, s.start, s.color, 6 * power);
  batch.spark(s.start, s.color, 0.19 + 0.37 * growth, 2.7 * power);
  batch.spark(s.start, white, 0.12 + 0.06 * growth, 1.5 * fade);
  if (t >= 1) return;
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4 + t * 3.8;
    const radius = (0.46 + 0.14 * (i % 3)) * (1 - t) ** 1.35;
    point
      .set(Math.cos(angle), Math.sin(angle), Math.sin(i * 3 + t) * 0.64)
      .multiplyScalar(radius)
      .add(s.start);
    batch.spark(point, i % 3 ? s.color : white, 0.065 + 0.025 * t, 1.5);
  }
}

function updateImpact(batch, s, dt, light) {
  const t = s.hitAge;
  if (t < 0.16) {
    const flash = (1 - t / 0.16) ** 2;
    pulse(light, point.copy(s.end).addScaledVector(s.normal, 0.42), s.color, 42 * flash);
    batch.spark(s.end, s.color, 1.8 + t * 4, flash * 3);
    batch.spark(s.end, white, 0.72, flash * 3.5);
  }
  if (t < 0.52) {
    for (const spark of s.sparks) {
      const { pos, vel } = spark;
      vel.y -= 29 * dt;
      pos.addScaledVector(vel, dt);
      const depth = point.subVectors(pos, s.end).dot(s.normal);
      if (depth < 0 && vel.dot(s.normal) < 0) {
        pos.addScaledVector(s.normal, -depth);
        vel.reflect(s.normal).multiplyScalar(0.55);
      }
      batch.spark(pos, s.color, 0.081, (1 - t / 0.52) * 2.4, vel);
    }
  }
  if (s.stamp.visible) {
    s.stamp.material.uniforms.age.value = t;
    if (s.target) {
      if (!s.target.parent || !s.target.visible) s.stamp.visible = false;
      else {
        s.mount.localToWorld(s.stamp.position.copy(s.local));
        s.mount.getWorldQuaternion(s.stamp.quaternion).multiply(s.rotation);
      }
    }
  }
  if (t >= 2 || (t >= 0.52 && !s.stamp.visible)) release(s);
}

export class PalmLaser {
  constructor(scene, vfx, stage) {
    // Pooled resources belong to the session, separate from disposable enemy meshes.
    const parent = (this.group = new T.Group());
    parent.name = 'PalmEffects';
    scene.add(parent);
    this.vfx = vfx;
    this.batch = new PalmLaserBatch(parent, CAPACITY);
    this.slots = Array.from({ length: CAPACITY }, () => createSlot(parent));
    this.cursor = 0;
    this.muzzle = new T.PointLight(0xffffff, 0, 5);
    this.impact = new T.PointLight(0xffffff, 0, 10);
    parent.add(this.muzzle, this.impact);
    if (stage) stage.palmLights = [this.muzzle, this.impact];
  }

  fire(shot, anchor, physics) {
    const s = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % CAPACITY;
    release(s);
    s.shot = shot;
    s.anchor = anchor;
    s.age = 0;
    s.hitAge = -1;
    s.active = true;
    s.origin.copy(shot.mesh.position);
    s.start.copy(s.origin);
    s.end.copy(s.origin);
    s.direction.copy(shot.vel).normalize();
    s.color.set(shot.colorHex);
    const wall = physics?.palmSurface?.(s.origin, s.direction, shot.maxLife * shot.vel.length());
    s.wallDistance = wall?.timeOfImpact ?? Infinity;
    if (wall) s.normal.copy(wall.normal).normalize();
    return s;
  }

  // Read the already-integrated sweep. Scenery clips light only; it never
  // consumes the projectile or changes damage, aim assist or hit callbacks.
  advance(shot, enemy) {
    const s = shot.laser;
    if (!s || s.shot !== shot) return;
    s.end.copy(shot.mesh.position);
    if (s.origin.distanceToSquared(s.end) >= s.wallDistance * s.wallDistance) {
      s.end.copy(s.origin).addScaledVector(s.direction, s.wallDistance);
      this.vfx.spawnInkSmoke(s.end, 3, 0.48, s.direction);
      enemy = null;
    } else if (enemy) {
      s.normal.subVectors(s.end, enemy.mesh.position).normalize();
    } else return;
    if (s.normal.lengthSq() < 0.001) s.normal.copy(s.direction).negate();
    s.hitAge = 0;
    s.shot = null;
    placeStamp(s, enemy);
    tangent.crossVectors(s.normal, Math.abs(s.normal.y) > 0.9 ? forward : up).normalize();
    bitangent.crossVectors(s.normal, tangent);
    for (let i = 0; i < s.sparks.length; i++) {
      const spark = s.sparks[i],
        angle = i * 2.4,
        speed = 3 + (i % 4) * 1.8;
      spark.pos.copy(s.end);
      spark.vel
        .copy(s.normal)
        .multiplyScalar(1.8 + (i % 3) * 1.6)
        .addScaledVector(tangent, Math.cos(angle) * speed)
        .addScaledVector(bitangent, Math.sin(angle) * speed);
    }
  }

  update(dt) {
    this.muzzle.intensity = this.impact.intensity = 0;
    this.batch.reset();
    for (const s of this.slots) {
      if (!s.active) continue;
      if (s.shot && s.shot.life >= s.shot.maxLife) {
        release(s);
        continue;
      }
      s.age += dt;
      if (s.anchor && (s.age < CHARGE + 0.055 || s.hitAge < 0.085)) s.anchor.getWorldPosition(s.start);
      if (s.age < CHARGE + 0.055) updateCharge(this.batch, s, this.muzzle);
      const flying = s.hitAge < 0;
      const intensity = flying
        ? 1 - 0.38 * T.MathUtils.smoothstep(s.age, 0.075, 0.32)
        : Math.max(0, 1 - s.hitAge / 0.085);
      if (intensity > 0 && s.start.distanceToSquared(s.end) > 0.001)
        this.batch.beam(s.start, s.end, s.color, intensity, s.age);
      if (flying) {
        this.batch.spark(s.end, s.color, 0.27, 2.1);
      } else {
        updateImpact(this.batch, s, dt, this.impact);
        s.hitAge += dt;
      }
    }
    this.batch.finish();
  }

  clear() {
    for (const s of this.slots) release(s);
    this.cursor = 0;
    this.update(0);
  }
}
