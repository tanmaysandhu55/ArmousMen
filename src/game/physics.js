import {sizes,widths,roofs} from '../arcCity/mobility.js';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Central tuning config for character physics, controller, and camera collision.
 */
export const CHARACTER_PHYSICS_CONFIG = {
  // Ground locomotion (m/s)
  walkSpeed: 4.0,
  runSpeed: 9.0,
  sprintSpeed: 14.0,
  acceleration: 56.0,
  deceleration: 62.0,
  airAcceleration: 26.0,

  // Jumping & gravity
  jumpHeight: 4.8,
  gravity: 32.0,
  coyoteTime: 0.14,
  jumpBufferTime: 0.14,

  // Flight feel & aerodynamics
  flightAccel: 92.0,
  flightBoostAccel: 175.0,
  flightDrag: 1.25,
  flightCoastDrag: 0.72,
  flightBrakeDrag: 3.4,
  flightHoverGravity: 2.8,
  waterHoverClearance: 1.05,
  waterLiftSpeed: 4.5,
  flightDiveAccel: 42.0,
  flightClimbDrag: 18.0,
  flightDiveMaxSpeed: 155.0,
  flightHoverThreshold: 10.0,
  flightHorizontalSpeed: 56.0,
  flightMaxBankRad: 0.68,
  flightTurnBankScale: 0.16,

  // Speed streaks, thrusters & hard landings
  streakMinSpeed: 34.0,
  thrusterMinScale: 0.55,
  thrusterMaxScale: 2.4,
  hardLandingSpeed: 16.0,
  hardLandingShake: 0.55,
  hardLandingDustCount: 16,

  // Capsule & KinematicCharacterController
  baseRigHeight: 2.58,
  capsuleBaseRadius: 0.44,
  controllerOffset: 0.02,
  stepHeight: 0.42,
  stepMinWidth: 0.35,
  maxSlopeDeg: 45,
  minSlideDeg: 48,
  snapToGroundDist: 0.45,

  // Fixed simulation & bounds
  fixedTimestep: 1 / 60,
  maxFrameDelta: 0.1,
  fallRespawnY: -25.5,

  // Sphere-cast camera & dynamic FOV (kept tight so suit stays >=20% screen height)
  cameraRadius: 0.38,
  cameraCollisionOffset: 0.25,
  cameraPivotHeight: 1.65,
  cameraFovBase: 58,
  cameraFovMax: 76,
  cameraFovSpeedRef: 115,
  cameraDistGround: 5.2,
  cameraDistFlight: 5.8,
  cameraSideOffset: 1.75,
  cameraUpOffset: 1.25,
};

const GROUP_PLAYER_WORLD = 0x0001;
const GROUP_CAMERA_WORLD = 0x0002;
const GROUP_DYNAMIC = 0x0004;
const GROUP_SCRAP = 0x0008;

function packGroup(membership, mask = 0xffff) {
  return (((membership & 0xffff) << 16) | (mask & 0xffff)) >>> 0;
}

const WORLD_BOTH_GROUP = packGroup(GROUP_PLAYER_WORLD | GROUP_CAMERA_WORLD);
const DYNAMIC_BODY_GROUP = packGroup(GROUP_DYNAMIC, GROUP_PLAYER_WORLD | GROUP_DYNAMIC);
const PLAYER_QUERY_GROUPS = packGroup(GROUP_DYNAMIC, GROUP_PLAYER_WORLD | GROUP_DYNAMIC);
const CAMERA_QUERY_GROUPS = packGroup(0xffff, GROUP_CAMERA_WORLD);

export class PhysicsWorld {
  constructor(world, scene, vfx, sound) {
    this.world = world;
    this.scene = scene;
    this.vfx = vfx;
    this.sound = sound;

    this.waterAreas = [];
    this.palmProbe = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    this.waterProbe = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.trafficBodies = new Map();
    this.dynamicBodies = []; // { body, collider, mesh, life, maxLife, kind, exploded }
    this.dynamicColliderSet = new Set();
    this.ragdollJoints = [];
    this._botBall = new RAPIER.Ball(1);
    this._camBall = new RAPIER.Ball(CHARACTER_PHYSICS_CONFIG.cameraRadius);

    // Kinematic character state
    this.playerBody = null;
    this.playerCollider = null;
    this.characterController = null;
    this.capsuleRadius = CHARACTER_PHYSICS_CONFIG.capsuleBaseRadius;
    this.capsuleHalfHeight = 0.85;
    this.playerCenterOffset = this.capsuleHalfHeight + this.capsuleRadius;

    // Debug wireframe & debug-only test area
    this.debugEnabled = false;
    this.debugLines = null;
    this.debugCourseGroup = null;
    this.debugCourseColliders = [];
    this.debugStepCounter = 0;
    this.staticColliderCount = 0;
  }

  static async create(city, hallOfArmor, scene, vfx, sound) {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0.0, y: -CHARACTER_PHYSICS_CONFIG.gravity, z: 0.0 });
    const pw = new PhysicsWorld(world, scene, vfx, sound);
    pw._buildCityColliders(city);
    pw._buildHallOfArmorColliders(hallOfArmor);
    pw._buildDebugTestCourse(city.spawnPad);
    pw._initDebugWireframe();
    pw._spawnRooftopProps(city);
    pw.world.step(); // Sync broadphase before first character movement query
    return pw;
  }

  // A car stays solid even when its render instance is culled or changes LOD.
  syncTraffic(cars, feet) {
    for (const [car, body] of this.trafficBodies) {
      if (car.retired || feet.y > 32 || (car.x-feet.x)**2+(car.z-feet.z)**2 > 42**2) {
        this.world.removeRigidBody(body);
        this.trafficBodies.delete(car);
      }
    }
    if (feet.y>32) return;
    for (const car of cars) {
      let body=this.trafficBodies.get(car);
      if (body && car.parked) continue;
      if (!body && (car.x-feet.x)**2+(car.z-feet.z)**2>34**2) continue;
      const position={x:car.x,y:0,z:car.z};
      const rotation={x:0,y:Math.sin(-car.heading/2),z:0,w:Math.cos(car.heading/2)};
      if (!body) {
        body=this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(car.x,0,car.z).setRotation(rotation));
        this.trafficBodies.set(car,body);
        const k=car.kind, half=sizes[k]/2, width=widths[k]/2;
        const part=(x,from,to,hx,hz)=>{
          const desc=RAPIER.ColliderDesc.cuboid(hx,(to-from)/2,hz)
            .setTranslation(x,(to+from)/2,0).setCollisionGroups(WORLD_BOTH_GROUP);
          this.world.createCollider(desc,body);
        };
        if(k===3||k>=5) part(0,.035,roofs[k],half,width);
        else {
          part(0,.035,.94,half,width);
          part(k===2?-.46:-.2,.94,roofs[k],k===2?1.82:1.49,width-.065);
        }
      }
      body.setNextKinematicTranslation(position);
      body.setNextKinematicRotation(rotation);
    }
  }

  _addFixedBox(cx, cy, cz, hx, hy, hz, friction = 0.65, restitution = 0.18) {
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz);
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setRestitution(restitution)
      .setCollisionGroups(WORLD_BOTH_GROUP);
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  _addFixedRotatedBox(cx, cy, cz, hx, hy, hz, eulerRot) {
    const q = new THREE.Quaternion().setFromEuler(eulerRot);
    const rbDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(cx, cy, cz)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(0.65)
      .setRestitution(0.1)
      .setCollisionGroups(WORLD_BOTH_GROUP);
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  _buildSwingverseShapes(shapes) {
    const staticBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const minDim = 0.015;
    let built = 0;

    const attach = (desc, cx, cy, cz, rot, groupMask) => {
      if (!desc) return;
      desc
        .setTranslation(cx, cy, cz)
        .setFriction(0.65)
        .setRestitution(0.12)
        .setCollisionGroups(groupMask);
      if (rot) desc.setRotation(rot);
      this.world.createCollider(desc, staticBody);
      built += 1;
    };

    const yawQuat = (yaw) => {
      if (!yaw) return null;
      const half = yaw * 0.5;
      return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
    };

    // Exact stair flight slope from Swingverse geometry.js: DROP=2.55, START=16.75, END=21.25
    const stairStartX = 16.75;
    const stairEndX = 21.25;
    const stairDrop = 2.55;
    const stairLen = Math.hypot(stairEndX - stairStartX, stairDrop);
    const stairSlopeAngle = -Math.atan2(stairDrop, stairEndX - stairStartX);
    const stairQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, stairSlopeAngle));
    const stairRot = { x: stairQ.x, y: stairQ.y, z: stairQ.z, w: stairQ.w };

    for (const s of shapes) {
      const forPlayer = s.player !== false;
      const forCamera = s.camera !== false;
      if (!forPlayer && !forCamera) continue;

      const membership = (forPlayer ? GROUP_PLAYER_WORLD : 0) | (forCamera ? GROUP_CAMERA_WORLD : 0);
      const groupMask = packGroup(membership);

      const h = s.h || 0;
      if (h <= 0.005 || !Number.isFinite(s.x + s.y + s.z + h)) continue;

      if (s.tag === 'stairs') {
        const hz = Math.max(minDim, (s.d || 3) * 0.5);
        const slabHy = 0.14;
        // Main sloped ramp surface going from (16.75, 0) down to (21.25, -2.55)
        attach(
          RAPIER.ColliderDesc.cuboid(stairLen * 0.5, slabHy, hz),
          (stairStartX + stairEndX) * 0.5,
          -stairDrop * 0.5 - slabHy,
          s.z,
          stairRot,
          groupMask
        );
        // Upper and lower landing aprons (16..16.75 and 21.25..22)
        attach(RAPIER.ColliderDesc.cuboid(0.375, slabHy, hz), 16.375, -slabHy, s.z, null, groupMask);
        attach(RAPIER.ColliderDesc.cuboid(0.375, slabHy, hz), 21.625, -stairDrop - slabHy, s.z, null, groupMask);
        continue;
      }

      if (s.r > 0) {
        attach(
          RAPIER.ColliderDesc.cylinder(Math.max(minDim, h * 0.5), Math.max(minDim, s.r)),
          s.x,
          s.y,
          s.z,
          null,
          groupMask
        );
        continue;
      }

      const w = s.w ?? 0;
      const d = s.d ?? 0;
      if (w <= 0.005 || d <= 0.005) continue;

      if (s.tag === 'water') this.waterAreas.push(s);
      const rot = yawQuat(s.yaw || 0);

      if (s.slope) {
        // Sheared ramp/cable/skylight along local +Z matching Swingverse geometry.js top/bottom
        const hw = Math.max(0.02, w * 0.5);
        const hh = Math.max(0.02, h * 0.5);
        const hd = Math.max(0.02, d * 0.5);
        const dy = s.slope * hd;
        const verts = new Float32Array([
          -hw, -hh - dy, -hd,
          hw, -hh - dy, -hd,
          -hw, hh - dy, -hd,
          hw, hh - dy, -hd,
          -hw, -hh + dy, hd,
          hw, -hh + dy, hd,
          -hw, hh + dy, hd,
          hw, hh + dy, hd,
        ]);
        let hull = RAPIER.ColliderDesc.convexHull(verts);
        if (hull) {
          attach(hull, s.x, s.y, s.z, rot, groupMask);
        } else {
          // Fallback tilted cuboid for thin wires/cables
          const tiltEuler = new THREE.Euler(-Math.atan(s.slope), s.yaw || 0, 0, 'YXZ');
          const tq = new THREE.Quaternion().setFromEuler(tiltEuler);
          const tiltLen = Math.hypot(hd, dy);
          attach(
            RAPIER.ColliderDesc.cuboid(hw, hh / Math.hypot(1, s.slope), tiltLen),
            s.x,
            s.y,
            s.z,
            { x: tq.x, y: tq.y, z: tq.z, w: tq.w },
            groupMask
          );
        }
        continue;
      }

      attach(
        RAPIER.ColliderDesc.cuboid(Math.max(minDim, w * 0.5), Math.max(minDim, h * 0.5), Math.max(minDim, d * 0.5)),
        s.x,
        s.y,
        s.z,
        rot,
        groupMask
      );
    }

    this.staticColliderCount = built;
  }

  _buildCityColliders(city) {
    if (city.isSwingverse) {
      if (Array.isArray(city.shapes) && city.shapes.length > 0) {
        this._buildSwingverseShapes(city.shapes);
        city.shapes.length = 0;
      } else {
        this._addFixedBox(0, -20.2, 0, 2400, 1.0, 2400);
        for (const b of city.colliders) {
          const cx = (b.minX + b.maxX) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;
          const hx = (b.maxX - b.minX) * 0.5;
          const hz = (b.maxZ - b.minZ) * 0.5;
          const hy = b.height * 0.5;
          const cy = (b.topY ?? b.height) - hy;
          this._addFixedBox(cx, cy, cz, hx, hy, hz);
        }
      }
      return;
    }

    // Ground plane
    this._addFixedBox(0, -1.0, 0, 700, 1.0, 700);

    // City buildings & Arc Spire
    for (const b of city.colliders) {
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const hx = (b.maxX - b.minX) * 0.5;
      const hz = (b.maxZ - b.minZ) * 0.5;
      const hy = b.height * 0.5;
      this._addFixedBox(cx, hy, cz, hx, hy, hz);
    }

    // Suspension Bridge Deck & Pylon Towers
    this._addFixedBox(275, 22, 0, 110, 1.2, 9);
    for (const tx of [215, 325]) {
      for (const tz of [-8.5, 8.5]) {
        this._addFixedBox(tx, 34, tz, 2.1, 34, 2.1);
      }
    }

    // Elevated Sky-Rail Beam
    this._addFixedBox(-20, 24.8, -34, 240, 0.9, 1.7);
  }

  _buildHallOfArmorColliders(hallOfArmor) {
    if (!hallOfArmor?.colliders) return;
    for (const c of hallOfArmor.colliders) {
      if (c.type === 'cylinder') {
        const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, c.y, c.z);
        const body = this.world.createRigidBody(rbDesc);
        const colDesc = RAPIER.ColliderDesc.cylinder(c.halfHeight, c.radius)
          .setFriction(0.65)
          .setCollisionGroups(WORLD_BOTH_GROUP);
        this.world.createCollider(colDesc, body);
      } else {
        this._addFixedBox(c.x, c.y, c.z, c.hx, c.hy, c.hz);
      }
    }
  }

  /**
   * Separate debug-only test area (stairs, climbable ramp, steep slide ramp, open doorway)
   * placed beside the Arc Spire terrace. Only visible and active when debug mode is ON.
   */
  _buildDebugTestCourse(spawnPad) {
    const group = new THREE.Group();
    const base = new THREE.Vector3(spawnPad.x + 28, spawnPad.y - 0.38, spawnPad.z - 2);
    group.position.copy(base);
    group.visible = false;
    this.scene.add(group);
    this.debugCourseGroup = group;

    const matFloor = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 });
    const matStep = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.55 });
    const matWall = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65 });
    const matSteep = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 });

    const addDebugBox = (lx, ly, lz, hx, hy, hz, mat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
      mesh.position.set(lx, ly, lz);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);

      const { collider } = this._addFixedBox(base.x + lx, base.y + ly, base.z + lz, hx, hy, hz);
      collider.setEnabled(false);
      this.debugCourseColliders.push(collider);
    };

    const addDebugSlope = (lx, ly, lz, hx, hy, hz, rotZ, mat) => {
      const euler = new THREE.Euler(0, 0, rotZ);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
      mesh.position.set(lx, ly, lz);
      mesh.rotation.copy(euler);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);

      const { collider } = this._addFixedRotatedBox(
        base.x + lx,
        base.y + ly,
        base.z + lz,
        hx,
        hy,
        hz,
        euler
      );
      collider.setEnabled(false);
      this.debugCourseColliders.push(collider);
    };

    // Main connecting test deck (110m long x 28m wide — allows >7s sprint without falling off)
    addDebugBox(54, -0.5, 0, 55, 0.5, 14, matFloor);

    // 1) Staircase (8 steps, stepHeight = 0.25 <= 0.42 autostep)
    for (let i = 0; i < 8; i++) {
      const h = (i + 1) * 0.25;
      addDebugBox(6 + i * 0.7, h * 0.5, -8.5, 0.35, h * 0.5, 2.0, matStep);
    }
    // Upper landing platform after stairs
    addDebugBox(14.5, 1.0, -8.5, 3.2, 1.0, 2.4, matFloor);

    // 2) Climbable Ramp (~22 deg) & Steep Slide Ramp (~56 deg)
    addDebugSlope(24.5, 1.0, -8.5, 3.6, 0.2, 1.8, 0.38, matStep);
    addDebugSlope(34.5, 2.2, -8.5, 3.2, 0.2, 1.8, 0.96, matSteep);

    // 3) Walled Open Doorway (2.4m wide x 3.2m tall opening, pillars + lintel)
    addDebugBox(44, 2.0, -4.4, 0.45, 2.0, 3.2, matWall); // Left wall
    addDebugBox(44, 2.0, 4.4, 0.45, 2.0, 3.2, matWall); // Right wall
    addDebugBox(44, 3.6, 0, 0.45, 0.4, 1.2, matStep); // Top lintel leaving [-1.2..+1.2] open!
  }

  _initDebugWireframe() {
    const geo = new THREE.BufferGeometry();
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthTest: true,
    });
    this.debugLines = new THREE.LineSegments(geo, mat);
    this.debugLines.frustumCulled = false;
    this.debugLines.visible = false;
    this.scene.add(this.debugLines);
  }

  toggleDebugMode() {
    this.debugEnabled = !this.debugEnabled;
    if (this.debugLines) {
      this.debugLines.visible = this.debugEnabled;
    }
    if (this.debugCourseGroup) {
      this.debugCourseGroup.visible = this.debugEnabled;
    }
    for (const col of this.debugCourseColliders) {
      col.setEnabled(this.debugEnabled);
    }
    this.world.propagateModifiedBodyPositionsToColliders();
    this._updateDebugWireframe();
    return this.debugEnabled;
  }

  _updateDebugWireframe() {
    if (!this.debugEnabled || !this.debugLines) return;
    const { vertices, colors } = this.world.debugRender();
    const p = this.playerBody ? this.playerBody.translation() : { x: 0, y: 0, z: 0 };
    const maxR2 = 75 * 75;
    const keptV = [];
    const keptC = [];
    for (let i = 0, j = 0; i < vertices.length; i += 6, j += 8) {
      const dx = vertices[i] - p.x;
      const dz = vertices[i + 2] - p.z;
      if (dx * dx + dz * dz > maxR2) continue;
      keptV.push(vertices[i], vertices[i + 1], vertices[i + 2], vertices[i + 3], vertices[i + 4], vertices[i + 5]);
      keptC.push(
        colors[j], colors[j + 1], colors[j + 2], colors[j + 3],
        colors[j + 4], colors[j + 5], colors[j + 6], colors[j + 7]
      );
    }
    const geo = this.debugLines.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(keptV), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(keptC), 4));
    geo.computeBoundingSphere();
  }

  _spawnRooftopProps(city) {
    const crateGeo = new THREE.BoxGeometry(1.3, 1.3, 1.3);
    const crateMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.35,
      metalness: 0.72,
    });
    const stripGeo = new THREE.BoxGeometry(1.34, 0.22, 1.34);
    const stripMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

    const spots = city.isSwingverse
      ? [
          { x: -10, y: city.spawnPad.y + 0.5, z: city.spawnPad.z - 2 },
          { x: -12, y: city.spawnPad.y + 0.5, z: city.spawnPad.z },
          { x: 10, y: city.spawnPad.y + 0.5, z: city.spawnPad.z - 2 },
          { x: 12, y: city.spawnPad.y + 0.5, z: city.spawnPad.z },
          { x: 11, y: city.spawnPad.y + 2.0, z: city.spawnPad.z - 1 },
        ]
      : [
          { x: -16, y: 65.1, z: 10 },
          { x: -18, y: 65.1, z: 12 },
          { x: 16, y: 65.1, z: 10 },
          { x: 18, y: 65.1, z: 12 },
          { x: 17, y: 66.6, z: 11 },
        ];

    for (let i = 0; i < Math.min(8, city.rooftopPads.length); i++) {
      const pad = city.rooftopPads[(i * 3) % city.rooftopPads.length];
      spots.push({ x: pad.x - 2, y: pad.y + 0.9, z: pad.z });
      spots.push({ x: pad.x + 2, y: pad.y + 0.9, z: pad.z + 1.5 });
    }

    for (const s of spots) {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(crateGeo, crateMat), new THREE.Mesh(stripGeo, stripMat));
      mesh.children[0].castShadow = true;
      mesh.position.set(s.x, s.y, s.z);
      this.scene.add(mesh);

      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(s.x, s.y, s.z)
          .setLinearDamping(0.35)
          .setAngularDamping(0.4)
      );
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.65, 0.65, 0.65)
          .setDensity(1.4)
          .setRestitution(0.35)
          .setCollisionGroups(DYNAMIC_BODY_GROUP),
        body
      );
      this.dynamicColliderSet.add(collider);

      this.dynamicBodies.push({
        body,
        collider,
        mesh,
        life: 0,
        maxLife: Infinity,
        kind: 'prop',
        exploded: false,
      });
    }
  }

  _computeCapsuleDims(rigHeight, bulk = 1.0) {
    const totalH = Math.max(1.2, rigHeight * bulk);
    const radius = Math.min(totalH * 0.35, CHARACTER_PHYSICS_CONFIG.capsuleBaseRadius * bulk);
    const halfHeight = Math.max(0.12, (totalH - 2 * radius) * 0.5);
    const centerOffset = halfHeight + radius;
    return { radius, halfHeight, centerOffset };
  }

  createPlayerController(spawnPos, rigHeight = CHARACTER_PHYSICS_CONFIG.baseRigHeight, bulk = 1.0) {
    const dims = this._computeCapsuleDims(rigHeight, bulk);
    this.capsuleRadius = dims.radius;
    this.capsuleHalfHeight = dims.halfHeight;
    this.playerCenterOffset = dims.centerOffset;

    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnPos.x,
      spawnPos.y + this.playerCenterOffset,
      spawnPos.z
    );
    this.playerBody = this.world.createRigidBody(rbDesc);
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.capsuleHalfHeight, this.capsuleRadius).setCollisionGroups(DYNAMIC_BODY_GROUP),
      this.playerBody
    );

    const cfg = CHARACTER_PHYSICS_CONFIG;
    const ctrl = this.world.createCharacterController(cfg.controllerOffset);
    ctrl.setUp({ x: 0, y: 1, z: 0 });
    ctrl.setMaxSlopeClimbAngle((cfg.maxSlopeDeg * Math.PI) / 180);
    ctrl.setMinSlopeSlideAngle((cfg.minSlideDeg * Math.PI) / 180);
    ctrl.enableAutostep(cfg.stepHeight, cfg.stepMinWidth, true);
    ctrl.enableSnapToGround(cfg.snapToGroundDist);
    ctrl.setApplyImpulsesToDynamicBodies(true);
    ctrl.setCharacterMass(80);
    this.characterController = ctrl;
    return this.playerBody;
  }

  rebuildPlayerCapsule(rigHeight, bulk = 1.0) {
    if (!this.playerBody) return;
    const dims = this._computeCapsuleDims(rigHeight, bulk);
    if (this.playerCollider && this.capsuleRadius === dims.radius &&
        this.capsuleHalfHeight === dims.halfHeight) return;
    const oldOffset = this.playerCenterOffset;
    const t = this.playerBody.translation();
    const feetY = t.y - oldOffset;

    this.capsuleRadius = dims.radius;
    this.capsuleHalfHeight = dims.halfHeight;
    this.playerCenterOffset = dims.centerOffset;

    if (this.playerCollider) {
      this.world.removeCollider(this.playerCollider, true);
    }
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.capsuleHalfHeight, this.capsuleRadius).setCollisionGroups(DYNAMIC_BODY_GROUP),
      this.playerBody
    );

    // Keep feet aligned cleanly with the bottom of the new capsule
    this.playerBody.setTranslation(
      { x: t.x, y: feetY + this.playerCenterOffset, z: t.z },
      true
    );
  }

  setPlayerEnabled(enabled) {
    if (this.playerCollider) {
      this.playerCollider.setEnabled(enabled);
    }
  }

  setPlayerFeetPosition(feetPos) {
    if (!this.playerBody) return;
    this.playerBody.setTranslation(
      { x: feetPos.x, y: feetPos.y + this.playerCenterOffset, z: feetPos.z },
      true
    );
  }

  getPlayerFeetPosition(out = new THREE.Vector3()) {
    if (!this.playerBody) return out;
    const t = this.playerBody.translation();
    return out.set(t.x, t.y - this.playerCenterOffset, t.z);
  }

  // The pilot and loose debris do not obstruct a held bot. Roads, moving
  // cars and buildings do. Ignore initial contact when moving away from it.
  botSweep(position, radius, direction, distance) {
    this._botBall.radius = radius;
    const hit = this.world.castShape(position, { x: 0, y: 0, z: 0, w: 1 },
      direction, this._botBall, 0, distance, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, CAMERA_QUERY_GROUPS, this.playerCollider);
    return hit?.time_of_impact ?? Infinity;
  }

  // One sphere sweep per aerial hit. Reserve the bot's radius at the roof
  // or street and leave a margin below the player's flight ceiling.
  verticalBotTravel(pos, radius, distance) {
    const sign = Math.sign(distance);
    const limit = Math.max(0, Math.min(Math.abs(distance),
      sign > 0 ? 260 - pos.y - radius : pos.y - radius));
    if (!limit) return 0;
    const hit = this.world.castShape(pos, { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: sign, z: 0 }, new RAPIER.Ball(radius), 0, limit, false,
      RAPIER.QueryFilterFlags.ONLY_FIXED, CAMERA_QUERY_GROUPS, this.playerCollider);
    return sign * (hit ? Math.max(0, hit.time_of_impact - 0.05) : limit);
  }

  hasSlamClearance(height) {
    // Allow existing ground contact when casting away from the floor.
    return !this.world.castShape(
      this.playerBody.translation(), this.playerBody.rotation(), { x: 0, y: 1, z: 0 },
      this.playerCollider.shape, 0, height, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, PLAYER_QUERY_GROUPS, this.playerCollider
    );
  }

  // Project the lock onto the first solid roof or street below the apex.
  // Shorten the horizontal reach at a wall instead of targeting through it.
  projectSlamTarget(feet, target) {
    const origin = feet.clone();
    origin.y += this.playerCenterOffset;
    target.y = origin.y;
    target.copy(this.castCameraSphere(origin, target));
    target.y = this.surfaceBelow(target);
  }

  // One visual query per palm shot. Ignore the pilot, sensors and moving debris.
  palmSurface(origin, direction, range) {
    Object.assign(this.palmProbe.origin, origin);
    Object.assign(this.palmProbe.dir, direction);
    return this.world.castRayAndGetNormal(this.palmProbe, range, false,
      RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, CAMERA_QUERY_GROUPS);
  }

  surfaceBelow(target) {
    const ray = new RAPIER.Ray(target, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, 320, true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, PLAYER_QUERY_GROUPS, this.playerCollider);
    return hit ? target.y - hit.timeOfImpact : 0;
  }

  // Test only low passes over water. A solid deck directly under the feet
  // takes precedence, including the bridge, piers and elevated quay edges.
  _waterHoverHeight(x, feetY, z) {
    const clearance = CHARACTER_PHYSICS_CONFIG.waterHoverClearance;
    for (const area of this.waterAreas) {
      const target = area.y + area.h / 2 + clearance;
      if (feetY > target || Math.abs(x - area.x) > area.w / 2 || Math.abs(z - area.z) > area.d / 2) continue;
      const origin = this.waterProbe.origin;
      origin.x = x;
      origin.y = target;
      origin.z = z;
      const deck = this.world.castRay(this.waterProbe, clearance, true,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, PLAYER_QUERY_GROUPS, this.playerCollider);
      return deck ? null : target;
    }
    return null;
  }

  moveCharacter(desiredMove, allowSnapAndStep = true, waterLift = 0) {
    if (!this.characterController || !this.playerCollider || !this.playerBody) {
      return { x: desiredMove.x, y: desiredMove.y, z: desiredMove.z, grounded: false };
    }

    const cfg = CHARACTER_PHYSICS_CONFIG;
    if (allowSnapAndStep) {
      this.characterController.enableAutostep(cfg.stepHeight, cfg.stepMinWidth, true);
      this.characterController.enableSnapToGround(cfg.snapToGroundDist);
    } else {
      this.characterController.disableAutostep();
      this.characterController.disableSnapToGround();
    }

    const totalLen = Math.hypot(desiredMove.x, desiredMove.y, desiredMove.z);
    const substeps = totalLen > this.capsuleRadius * 1.4 ? Math.min(4, Math.ceil(totalLen / this.capsuleRadius)) : 1;
    const stepMove = {
      x: desiredMove.x / substeps,
      y: desiredMove.y / substeps,
      z: desiredMove.z / substeps,
    };

    const startT = this.playerBody.translation();
    let curX = startT.x;
    let curY = startT.y;
    let curZ = startT.z;
    let grounded = false;

    for (let s = 0; s < substeps; s++) {
      this.characterController.computeColliderMovement(
        this.playerCollider,
        stepMove,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        PLAYER_QUERY_GROUPS,
        (col) => {
          for (const item of this.dynamicBodies) {
            if (item.kind === 'ragdoll' && item.collider === col) return false;
          }
          return true;
        }
      );

      const corrected = this.characterController.computedMovement();
      curX += corrected.x;
      curY += corrected.y;
      curZ += corrected.z;
      this.playerBody.setTranslation({ x: curX, y: curY, z: curZ }, true);
      // The next sweep must start at the corrected position, before world.step().
      if (s + 1 < substeps) this.world.propagateModifiedBodyPositionsToColliders();
      grounded = this.characterController.computedGrounded();
    }

    const hoverY = waterLift > 0 && desiredMove.y <= 0
      ? this._waterHoverHeight(curX, curY - this.playerCenterOffset, curZ)
      : null;
    if (hoverY !== null) {
      // Arrest even a high-speed dive before submersion. Step off a low
      // quay with a gradual lift instead of snapping up to cruising height.
      curY = Math.min(hoverY + this.playerCenterOffset, startT.y + waterLift);
      this.playerBody.setTranslation({ x: curX, y: curY, z: curZ }, true);
      grounded = false;
    }
    this.playerBody.setNextKinematicTranslation({
      x: curX,
      y: curY,
      z: curZ,
    });

    return {
      x: curX - startT.x,
      y: curY - startT.y,
      z: curZ - startT.z,
      nextFeetX: curX,
      nextFeetY: curY - this.playerCenterOffset,
      nextFeetZ: curZ,
      waterHover: hoverY !== null,
      grounded,
    };
  }

  spawnPlayerRagdoll(feetPos, vel, colors) {
    this.clearRagdoll();
    this.setPlayerEnabled(false);

    const matPrimary = new THREE.MeshStandardMaterial({
      color: colors.primary,
      roughness: 0.25,
      metalness: 0.8,
    });
    const matSecondary = new THREE.MeshStandardMaterial({
      color: colors.secondary,
      roughness: 0.2,
      metalness: 0.85,
    });

    const addPart = (w, h, d, offset, mat, density = 1.5) => {
      const px = feetPos.x + offset.x;
      const py = feetPos.y + offset.y;
      const pz = feetPos.z + offset.z;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.castShadow = true;
      mesh.position.set(px, py, pz);
      this.scene.add(mesh);

      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(px, py, pz)
          .setLinvel(vel.x, Math.max(4, vel.y), vel.z)
          .setAngvel({
            x: (Math.random() - 0.5) * 6,
            y: (Math.random() - 0.5) * 6,
            z: (Math.random() - 0.5) * 6,
          })
          .setLinearDamping(0.35)
          .setAngularDamping(0.5)
      );
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w * 0.48, h * 0.48, d * 0.48)
          .setDensity(density)
          .setRestitution(0.28)
          .setFriction(0.6)
          .setCollisionGroups(DYNAMIC_BODY_GROUP),
        body
      );
      this.dynamicColliderSet.add(collider);

      this.dynamicBodies.push({
        body,
        collider,
        mesh,
        life: 0,
        maxLife: 18,
        kind: 'ragdoll',
        exploded: false,
      });
      return body;
    };

    const link = (b1, b2, a1, a2) => {
      const params = RAPIER.JointData.spherical(a1, a2);
      const joint = this.world.createImpulseJoint(params, b1, b2, true);
      this.ragdollJoints.push(joint);
    };

    const torso = addPart(0.84, 0.92, 0.48, { x: 0, y: 1.48, z: 0 }, matPrimary, 2.5);
    const head = addPart(0.42, 0.44, 0.44, { x: 0, y: 2.22, z: 0 }, matSecondary, 1.0);
    const armL = addPart(0.26, 0.85, 0.26, { x: -0.62, y: 1.48, z: 0 }, matPrimary, 0.9);
    const armR = addPart(0.26, 0.85, 0.26, { x: 0.62, y: 1.48, z: 0 }, matPrimary, 0.9);
    const legL = addPart(0.3, 0.95, 0.3, { x: -0.22, y: 0.52, z: 0 }, matSecondary, 1.2);
    const legR = addPart(0.3, 0.95, 0.3, { x: 0.22, y: 0.52, z: 0 }, matSecondary, 1.2);

    link(torso, head, { x: 0, y: 0.5, z: 0 }, { x: 0, y: -0.24, z: 0 });
    link(torso, armL, { x: -0.5, y: 0.36, z: 0 }, { x: 0, y: 0.4, z: 0 });
    link(torso, armR, { x: 0.5, y: 0.36, z: 0 }, { x: 0, y: 0.4, z: 0 });
    link(torso, legL, { x: -0.22, y: -0.48, z: 0 }, { x: 0, y: 0.48, z: 0 });
    link(torso, legR, { x: 0.22, y: -0.48, z: 0 }, { x: 0, y: 0.48, z: 0 });
  }

  clearRagdoll() {
    for (const j of this.ragdollJoints) {
      this.world.removeImpulseJoint(j, true);
    }
    this.ragdollJoints.length = 0;

    for (let i = this.dynamicBodies.length - 1; i >= 0; i--) {
      if (this.dynamicBodies[i].kind === 'ragdoll') {
        const item = this.dynamicBodies[i];
        if (item.collider) this.dynamicColliderSet.delete(item.collider);
        this.scene.remove(item.mesh);
        item.mesh.geometry?.dispose?.();
        item.mesh.material?.dispose?.();
        this.world.removeRigidBody(item.body);
        this.dynamicBodies.splice(i, 1);
      }
    }
  }

  // Visual debris only meets solid scenery. It never enters the player,
  // camera, aim or radial-impulse collections.
  fitScrapBody(body, { x, y, z }) {
    const bevel = Math.min(0.09, x * 0.6, y * 0.6, z * 0.6);
    if (body) {
      const collider = body.collider(0);
      collider.setHalfExtents({ x: x - bevel, y: y - bevel, z: z - bevel });
      collider.setRoundRadius(bevel);
      return body;
    }
    body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setEnabled(false).setCcdEnabled(true).setAngularDamping(0.85).setLinearDamping(0.24));
    const shape = RAPIER.ColliderDesc.roundCuboid(x - bevel, y - bevel, z - bevel, bevel)
      .setRestitution(0.42).setFriction(0.74)
      .setCollisionGroups(packGroup(GROUP_SCRAP, GROUP_CAMERA_WORLD));
    this.world.createCollider(shape, body);
    return body;
  }

  sweepWreck(pos, delta, radius) {
    this.wreckProbe ??= new RAPIER.Ball(radius);
    this.wreckProbe.radius = radius;
    return this.world.castShape(pos, { x: 0, y: 0, z: 0, w: 1 }, delta,
      this.wreckProbe, 0, 1, true, RAPIER.QueryFilterFlags.ONLY_FIXED |
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, CAMERA_QUERY_GROUPS);
  }

  spawnCrashingWreckage(pos, vel, radius, colorHex) {
    const hullGeo = new THREE.DodecahedronGeometry(Math.min(3.2, radius * 0.72), 0);
    const hullMat = new THREE.MeshStandardMaterial({
      color: '#27272a',
      emissive: colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.45,
      metalness: 0.7,
    });
    const mesh = new THREE.Mesh(hullGeo, hullMat);
    mesh.castShadow = true;
    mesh.position.copy(pos);
    this.scene.add(mesh);

    const r = Math.min(2.6, radius * 0.62);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinvel(
          vel.x * 0.6 + (Math.random() - 0.5) * 18,
          Math.max(4, vel.y * 0.4 + 8),
          vel.z * 0.6 + (Math.random() - 0.5) * 18
        )
        .setAngvel({
          x: (Math.random() - 0.5) * 9,
          y: (Math.random() - 0.5) * 9,
          z: (Math.random() - 0.5) * 9,
        })
        .setLinearDamping(0.25)
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(r)
        .setDensity(2.0)
        .setRestitution(0.48)
        .setCollisionGroups(DYNAMIC_BODY_GROUP),
      body
    );
    this.dynamicColliderSet.add(collider);

    this.dynamicBodies.push({
      body,
      collider,
      mesh,
      life: 0,
      maxLife: 4.5,
      kind: 'wreck',
      exploded: false,
      colorHex,
    });
  }

  applyRadialImpulse(origin, radius, strength) {
    for (const item of this.dynamicBodies) {
      const t = item.body.translation();
      const dx = t.x - origin.x;
      const dy = t.y - origin.y;
      const dz = t.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 0.01 && dist < radius) {
        const falloff = (1 - dist / radius) * strength;
        item.body.applyImpulse(
          {
            x: (dx / dist) * falloff,
            y: (dy / dist + 0.55) * falloff,
            z: (dz / dist) * falloff,
          },
          true
        );
      }
    }
  }

  applySingularityPull(origin, radius, strength, dt) {
    for (const item of this.dynamicBodies) {
      const t = item.body.translation();
      const dx = origin.x - t.x;
      const dy = origin.y - t.y;
      const dz = origin.z - t.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 0.8 && dist < radius) {
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        // Pull inward + swirl tangentially in orbit around singularity core
        const tanX = -nz;
        const tanZ = nx;
        const mag = (1 - dist / radius) * strength * dt;
        item.body.applyImpulse(
          {
            x: (nx + tanX * 0.75) * mag,
            y: (ny + 0.12) * mag,
            z: (nz + tanZ * 0.75) * mag,
          },
          true
        );
      }
    }
  }

  step(fixedDt) {
    this.world.timestep = fixedDt;
    this.world.step();

    for (let i = this.dynamicBodies.length - 1; i >= 0; i--) {
      const item = this.dynamicBodies[i];
      item.life += fixedDt;

      const t = item.body.translation();
      const r = item.body.rotation();
      item.mesh.position.set(t.x, t.y, t.z);
      item.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (item.kind === 'wreck') {
        if (Math.random() < 0.45) {
          this.vfx.spawnTrail(item.mesh.position, '#ff7b3b', 0.34);
        }
        const v = item.body.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        if (!item.exploded && item.life > 0.35 && (speed < 4 || t.y < 3.0)) {
          item.exploded = true;
          this.vfx.spawnExplosion(item.mesh.position, item.colorHex || '#ff9a44', 1.15, 16);
          this.sound.playExplosion(false);
        }
      }

      if (item.life >= item.maxLife || t.y < -25) {
        if (item.collider) this.dynamicColliderSet.delete(item.collider);
        this.scene.remove(item.mesh);
        if (item.kind === 'ragdoll' || item.kind === 'wreck') {
          item.mesh.geometry?.dispose?.();
          item.mesh.material?.dispose?.();
        }
        this.world.removeRigidBody(item.body);
        this.dynamicBodies.splice(i, 1);
      }
    }

    if ((this.debugStepCounter++ % 15) === 0) {
      this._updateDebugWireframe();
    }
  }

  /**
   * Sphere-cast from player pivot to desired camera position,
   * ignoring the player capsule and dynamic debris/props.
   */
  castCameraSphere(pivotPos, desiredCamPos) {
    const dir = new THREE.Vector3().subVectors(desiredCamPos, pivotPos);
    const maxDist = dir.length();
    if (maxDist < 0.05) return desiredCamPos.clone();
    dir.divideScalar(maxDist);

    const hit = this.world.castShape(
      { x: pivotPos.x, y: pivotPos.y, z: pivotPos.z },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: dir.x, y: dir.y, z: dir.z },
      this._camBall,
      0.0,
      maxDist,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      CAMERA_QUERY_GROUPS,
      this.playerCollider,
      undefined,
      (col) => !this.dynamicColliderSet.has(col)
    );

    if (hit) {
      const safeDist = Math.max(0, hit.time_of_impact - CHARACTER_PHYSICS_CONFIG.cameraCollisionOffset);
      return pivotPos.clone().addScaledVector(dir, safeDist);
    }
    return desiredCamPos.clone();
  }
}
