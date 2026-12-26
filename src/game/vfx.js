import * as THREE from 'three';
import { CombatEffects } from './combatEffects.js';
import { COMBAT } from './combatConfig.js';

export class VFXManager {
  constructor(scene) {
    this.scene = scene;
    // Isolate dynamic VFX inside a dedicated container so particle updates never
    // trigger Swingverse's scene childadded/childremoved static-batch filter rebuild.
    this.group = new THREE.Group();
    this.group.name = 'VFXContainer';
    this.scene.add(this.group);
    this.effects = new CombatEffects(this.group);

    this.particles = [];
    this.beams = [];
    this.rings = [];
    this.cracks = [];
    this.arcs = [];
    this.domes = [];
    this.singularities = [];

    this._spherePool = [];
    this._trailPool = [];
    this._trailCorePool = [];
    this._streakPool = [];
    this._ringPool = [];
    this._crackPool = [];
    this._debrisPool = [];
    this._arcPool = [];
    this._arcCorePool = [];
    this._domePool = [];
    this._shardPool = [];
    this._flarePool = [];
    this._singDir = new THREE.Vector3();
    this._singTan = new THREE.Vector3();

    this.sphereGeo = new THREE.SphereGeometry(1, 8, 8);
    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    this.streakGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 5, 1, true);
    this.streakGeo.rotateX(Math.PI / 2);
    this.trailGeo = new THREE.CylinderGeometry(0.015, 0.095, 1, 6, 1, true);
    this.trailGeo.rotateX(Math.PI / 2);
    this.trailCoreGeo = new THREE.CylinderGeometry(0.008, 0.044, 1, 6, 1, true);
    this.trailCoreGeo.rotateX(Math.PI / 2);
    this.arcGeo = new THREE.RingGeometry(0.54, 1.0, 22, 1, -Math.PI * 0.45, Math.PI * 0.9);
    this.arcCoreGeo = new THREE.RingGeometry(0.74, 0.93, 22, 1, -Math.PI * 0.4, Math.PI * 0.8);
    this.domeGeo = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this.shardGeo = new THREE.OctahedronGeometry(0.22, 0);
    this.shardGeo.scale(0.55, 0.55, 1.85);
    this.flareGeo = new THREE.PlaneGeometry(1, 0.14);
    this.debrisGeo = new THREE.BoxGeometry(0.62, 0.22, 0.88);
    this.crackGeo = this._createGroundCrackGeo();

    // Cached Sky-Dome Multi-Lock Holographic Wireframe Dome (CustomBlending for clean alpha)
    const domeWireGeo = new THREE.SphereGeometry(76, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.skyDomeMat = new THREE.MeshBasicMaterial({
      color: '#5ce1ff',
      wireframe: true,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.skyDomeMesh = new THREE.Mesh(domeWireGeo, this.skyDomeMat);
    this.skyDomeMesh.visible = false;
    this.group.add(this.skyDomeMesh);
  }

  _createGroundCrackGeo() {
    // Pooled multi-segment jagged crack fissure lines in the XZ plane for hero landings
    const positions = [];
    const pushSeg = (x0, z0, x1, z1, w0, w1) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz) || 1;
      const px = -dz / len;
      const pz = dx / len;
      const aL = [x0 + px * w0, z0 + pz * w0];
      const aR = [x0 - px * w0, z0 - pz * w0];
      const bL = [x1 + px * w1, z1 + pz * w1];
      const bR = [x1 - px * w1, z1 - pz * w1];
      positions.push(aL[0], 0, aL[1], bL[0], 0, bL[1], bR[0], 0, bR[1]);
      positions.push(aL[0], 0, aL[1], bR[0], 0, bR[1], aR[0], 0, aR[1]);
    };

    const rays = 10;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.14);
      const len = 0.72 + ((i * 37) % 9) * 0.03;
      const a1 = a0 + (i % 2 === 0 ? 0.18 : -0.16);
      const a2 = a1 + (i % 3 === 0 ? -0.22 : 0.19);
      const p1x = Math.cos(a1) * (len * 0.36);
      const p1z = Math.sin(a1) * (len * 0.36);
      const p2x = Math.cos(a2) * (len * 0.7);
      const p2z = Math.sin(a2) * (len * 0.7);
      const p3x = Math.cos(a0 + (i % 2 === 0 ? -0.08 : 0.08)) * len;
      const p3z = Math.sin(a0 + (i % 2 === 0 ? -0.08 : 0.08)) * len;

      pushSeg(Math.cos(a0) * 0.08, Math.sin(a0) * 0.08, p1x, p1z, 0.015, 0.012);
      pushSeg(p1x, p1z, p2x, p2z, 0.012, 0.008);
      pushSeg(p2x, p2z, p3x, p3z, 0.008, 0.002);

      if (i % 2 === 0) {
        const ba = a1 + (i % 4 === 0 ? 0.45 : -0.48);
        const bx = p1x + Math.cos(ba) * (len * 0.34);
        const bz = p1z + Math.sin(ba) * (len * 0.34);
        pushSeg(p1x, p1z, bx, bz, 0.009, 0.002);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }

  _acquire(pool, geo, doubleSided = false, additive = false) {
    if (pool.length > 0) {
      const slot = pool.pop();
      // Smoke and luminous particles share sphere geometry and free slots.
      slot.mat.blendDst = additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
      slot.mesh.visible = true;
      return slot;
    }
    // Keep hdr.a = 1.0 across all VFX sprites so finish.frag preserves bloom and sky without edgeActor ink borders
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(geo, mat);
    this.group.add(mesh);
    return { mesh, mat, pool };
  }

  _release(slot) {
    slot.mesh.visible = false;
    slot.pool.push(slot);
  }

  spawnExplosion(pos, colorHex = '#ff9a44', scale = 1.0, count = 18) {
    this.onStreetIncident?.(pos, scale, true);
    this.spawnRing(pos, colorHex, scale * 6.5, 0.35);
    this.spawnAnamorphicFlare(pos, colorHex, scale * 8.0, 0.2);
    this.spawnInkSmoke(pos, Math.max(4, Math.round(count * 0.35)), scale);
    this.spawnDiamondShards(pos, colorHex, Math.max(5, Math.round(count * 0.45)), null, scale);

    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._spherePool, this.sphereGeo, false, true);
      slot.mat.color.set(i % 3 === 0 ? '#ffe8c2' : colorHex).multiplyScalar(1.85);
      slot.mat.opacity = 1;
      const mesh = slot.mesh;
      const size = (0.35 + Math.random() * 0.75) * scale;
      mesh.scale.setScalar(size);
      mesh.position.copy(pos);

      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.35,
        Math.random() - 0.5
      ).normalize();
      const speed = (14 + Math.random() * 34) * scale;

      this.particles.push({
        slot,
        mesh,
        vel: dir.multiplyScalar(speed),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
        startScale: size,
        gravity: 16,
      });
    }
  }

  spawnSpark(pos, colorHex = '#5ce1ff', count = 6) {
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._spherePool, this.sphereGeo, false, true);
      slot.mat.color.set(colorHex);
      slot.mat.opacity = 0.95;
      const mesh = slot.mesh;
      const size = 0.16 + Math.random() * 0.22;
      mesh.scale.setScalar(size);
      mesh.position.copy(pos);
      const vel = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5
      )
        .normalize()
        .multiplyScalar(12 + Math.random() * 18);
      this.particles.push({
        slot,
        mesh,
        vel,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.14,
        startScale: size,
        gravity: 4,
      });
    }
  }

  spawnTrail(pos, colorHex = '#5ce1ff', size = 0.28, velDir = null, suitTrail = false) {
    const dir = velDir && velDir.lengthSq() > 0.01 ? velDir.clone().normalize() : new THREE.Vector3(0, 1, 0);
    // The chase camera follows directly behind the jets. Fade their
    // ribbons before they reach the lens, leaving missile trails intact.
    const len = (1.35 + size * 4.4) * (suitTrail ? 0.56 : 1);
    const width = Math.max(0.42, size * 2.15) * (suitTrail ? 0.62 : 1);
    const outerOpacity = suitTrail ? 0.36 : 0.56;
    const coreOpacity = suitTrail ? 0.52 : 0.85;

    // Outer saturated painter ribbon
    const slot = this._acquire(this._trailPool, this.trailGeo, true, true);
    slot.mat.color.set(colorHex);
    slot.mat.opacity = outerOpacity;
    const mesh = slot.mesh;
    mesh.scale.set(width, width, len);
    mesh.position.copy(pos).addScaledVector(dir, -len * 0.55);
    mesh.lookAt(mesh.position.clone().add(dir));
    this.particles.push({
      slot,
      mesh,
      vel: dir.clone().multiplyScalar(-12),
      life: 0,
      maxLife: suitTrail ? 0.085 : 0.17,
      startScale: width,
      isStreak: true,
      streakLen: len,
      baseOpacity: outerOpacity,
      gravity: 0,
    });

    // Bright pure white inner energy ribbon core
    const core = this._acquire(this._trailCorePool, this.trailCoreGeo, true, true);
    core.mat.color.set('#ffffff');
    core.mat.opacity = coreOpacity;
    const cMesh = core.mesh;
    cMesh.scale.set(width, width, len * 0.92);
    cMesh.position.copy(pos).addScaledVector(dir, -len * 0.5);
    cMesh.lookAt(cMesh.position.clone().add(dir));
    this.particles.push({
      slot: core,
      mesh: cMesh,
      vel: dir.clone().multiplyScalar(-10),
      life: 0,
      maxLife: suitTrail ? 0.065 : 0.13,
      startScale: width,
      isStreak: true,
      streakLen: len * 0.92,
      baseOpacity: coreOpacity,
      gravity: 0,
    });
  }

  spawnInkSmoke(pos, count = 6, scale = 1.0, dir = null, tintHex = null) {
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._spherePool, this.sphereGeo, false, false);
      if (tintHex) slot.mat.color.set(tintHex);
      else slot.mat.color.set(i % 2 === 0 ? '#1b1626' : '#2a2238');
      slot.mat.opacity = 0.58;
      const size = (0.34 + Math.random() * 0.45) * scale;
      slot.mesh.scale.setScalar(size);
      slot.mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.9 * scale,
        pos.y + Math.random() * 0.45 * scale,
        pos.z + (Math.random() - 0.5) * 0.9 * scale
      );
      const out = new THREE.Vector3(Math.random() - 0.5, 0.25 + Math.random() * 0.7, Math.random() - 0.5).normalize();
      if (dir) out.addScaledVector(dir, -0.6).normalize();
      this.particles.push({
        slot,
        mesh: slot.mesh,
        vel: out.multiplyScalar((4 + Math.random() * 9) * scale),
        life: 0,
        maxLife: 0.36 + Math.random() * 0.24,
        startScale: size,
        growRate: 1.65,
        baseOpacity: 0.58,
        gravity: -1.8,
      });
    }
  }

  spawnDiamondShards(pos, colorHex = '#5ce1ff', count = 10, dir = null, speedScale = 1.0) {
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._shardPool, this.shardGeo, false, true);
      slot.mat.color.set(i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? colorHex : '#ffd166');
      slot.mat.opacity = 0.98;
      const size = (0.42 + Math.random() * 0.55) * Math.max(0.7, speedScale);
      slot.mesh.scale.setScalar(size);
      slot.mesh.position.copy(pos);
      const vDir = new THREE.Vector3(
        Math.random() - 0.5,
        (Math.random() - 0.3) * 0.9,
        Math.random() - 0.5
      ).normalize();
      if (dir) vDir.addScaledVector(dir, 0.55).normalize();
      const vel = vDir.multiplyScalar((16 + Math.random() * 24) * speedScale);
      slot.mesh.lookAt(pos.clone().add(vel));
      this.particles.push({
        slot,
        mesh: slot.mesh,
        vel,
        angVel: new THREE.Vector3(0, 0, (Math.random() - 0.5) * 18),
        life: 0,
        maxLife: 0.24 + Math.random() * 0.2,
        startScale: size,
        baseOpacity: 0.98,
        gravity: 8.0,
      });
    }
  }

  spawnChargeSwirl(pos, colorHex = '#5ce1ff', count = 4) {
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._shardPool, this.shardGeo, false, true);
      slot.mat.color.set(i % 2 === 0 ? '#ffffff' : colorHex);
      slot.mat.opacity = 0.95;
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * 0.65;
      const startPos = new THREE.Vector3(
        pos.x + Math.cos(ang) * rad,
        pos.y + (Math.random() - 0.5) * 0.5,
        pos.z + Math.sin(ang) * rad
      );
      slot.mesh.position.copy(startPos);
      slot.mesh.scale.setScalar(0.32);
      // Shoot inward toward palm orb center + spin tangent
      const vel = pos.clone().sub(startPos).multiplyScalar(7.5);
      vel.x += -Math.sin(ang) * 4.2;
      vel.z += Math.cos(ang) * 4.2;
      slot.mesh.lookAt(pos);
      this.particles.push({
        slot,
        mesh: slot.mesh,
        vel,
        life: 0,
        maxLife: 0.14,
        startScale: 0.32,
        baseOpacity: 0.95,
        gravity: 0,
      });
    }
  }

  spawnAnamorphicFlare(pos, colorHex = '#5ce1ff', width = 7.5, duration = 0.2, lookAt = null) {
    const outer = this._acquire(this._flarePool, this.flareGeo, true, true);
    outer.mat.color.set(colorHex);
    outer.mat.opacity = 0.92;
    outer.mesh.position.copy(pos);
    if (lookAt) outer.mesh.lookAt(lookAt);
    else outer.mesh.rotation.set(0, Math.random() * Math.PI, 0);
    outer.mesh.scale.set(width, 1.35, 1);

    const core = this._acquire(this._flarePool, this.flareGeo, true, true);
    core.mat.color.set('#ffffff');
    core.mat.opacity = 1.0;
    core.mesh.position.copy(pos);
    core.mesh.quaternion.copy(outer.mesh.quaternion);
    core.mesh.scale.set(width * 0.65, 0.55, 1);

    this.particles.push(
      {
        slot: outer,
        mesh: outer.mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: duration,
        startScale: width,
        isFlare: true,
        flareHeight: 1.35,
        baseOpacity: 0.92,
        gravity: 0,
      },
      {
        slot: core,
        mesh: core.mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: duration * 0.85,
        startScale: width * 0.65,
        isFlare: true,
        flareHeight: 0.55,
        baseOpacity: 1.0,
        gravity: 0,
      }
    );
  }

  spawnMeleeArc(pos, forwardDir, colorHex = '#5ce1ff', scale = 1.0, rollAngle = 0.35, spinDir = 1) {
    const fwd = forwardDir && forwardDir.lengthSq() > 0.01 ? forwardDir.clone().normalize() : new THREE.Vector3(0, 0, -1);
    const outer = this._acquire(this._arcPool, this.arcGeo, true, true);
    const core = this._acquire(this._arcCorePool, this.arcCoreGeo, true, true);

    outer.mat.color.set(colorHex);
    outer.mat.opacity = 0.95;
    core.mat.color.set('#ffffff');
    core.mat.opacity = 1.0;

    const orient = new THREE.Object3D();
    orient.position.copy(pos).addScaledVector(fwd, 0.65 * scale);
    orient.lookAt(orient.position.clone().add(fwd));
    orient.rotateX(Math.PI / 2);
    orient.rotateZ(rollAngle);

    outer.mesh.position.copy(orient.position);
    outer.mesh.quaternion.copy(orient.quaternion);
    outer.mesh.scale.setScalar(2.4 * scale);

    core.mesh.position.copy(orient.position);
    core.mesh.quaternion.copy(orient.quaternion);
    core.mesh.scale.setScalar(2.38 * scale);

    this.arcs.push({
      outer,
      core,
      life: 0,
      maxLife: 0.24,
      startScale: 2.4 * scale,
      spinRate: spinDir * 7.5,
    });
    this.spawnDiamondShards(pos.clone().addScaledVector(fwd, 1.4 * scale), colorHex, 6, fwd, 0.85 * scale);
    this.spawnInkSmoke(pos.clone().addScaledVector(fwd, 1.0 * scale), 3, 0.65 * scale, fwd);
  }

  spawnShockwaveDome(pos, colorHex = '#5ce1ff', maxRadius = 11, duration = 0.46) {
    const dome = this._acquire(this._domePool, this.domeGeo, true, true);
    dome.mat.color.set(colorHex);
    dome.mat.opacity = 0.46;
    dome.mesh.position.copy(pos);
    dome.mesh.scale.setScalar(0.6);

    const innerDome = this._acquire(this._domePool, this.domeGeo, true, true);
    innerDome.mat.color.set('#ffffff');
    innerDome.mat.opacity = 0.34;
    innerDome.mesh.position.copy(pos);
    innerDome.mesh.scale.setScalar(0.45);

    this.domes.push(
      { slot: dome, mesh: dome.mesh, life: 0, maxLife: duration, maxRadius, baseOpacity: 0.46 },
      { slot: innerDome, mesh: innerDome.mesh, life: 0, maxLife: duration * 0.78, maxRadius: maxRadius * 0.82, baseOpacity: 0.34 }
    );
  }

  spawnSpeedStreak(centerPos, velDir, colorHex = '#ffd2b3', intensity = 1.0) {
    const slot = this._acquire(this._streakPool, this.streakGeo, false, true);
    const baseOpacity = 0.28 * Math.min(1.2, intensity);
    slot.mat.color.set(colorHex);
    slot.mat.opacity = baseOpacity;
    const mesh = slot.mesh;
    const len = 1.6 + Math.min(1.5, intensity) * 2.4;
    mesh.scale.set(0.58, 0.58, len);
    const offset = new THREE.Vector3(
      (Math.random() - 0.5) * 8.5,
      (Math.random() - 0.4) * 5.0,
      (Math.random() - 0.5) * 8.5
    );
    mesh.position.copy(centerPos).add(offset).addScaledVector(velDir, 6);
    mesh.lookAt(mesh.position.clone().add(velDir));
    this.particles.push({
      slot,
      mesh,
      vel: velDir.clone().multiplyScalar(-28 - intensity * 35),
      life: 0,
      maxLife: 0.11,
      startScale: 0.58,
      isStreak: true,
      streakLen: len,
      baseOpacity,
      gravity: 0,
    });
  }

  spawnLandingDust(feetPos, count = 16, intensity = 1.0) {
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._spherePool, this.sphereGeo);
      slot.mat.color.set(i % 2 === 0 ? '#cbb6a6' : '#8d7f8f');
      slot.mat.opacity = 0.42;
      const mesh = slot.mesh;
      const size = (0.35 + Math.random() * 0.45) * intensity;
      mesh.scale.setScalar(size);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      mesh.position.set(
        feetPos.x + Math.cos(angle) * 0.85,
        feetPos.y + 0.3,
        feetPos.z + Math.sin(angle) * 0.85
      );
      const speed = (7 + Math.random() * 11) * intensity;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        1.2 + Math.random() * 3.0,
        Math.sin(angle) * speed
      );
      this.particles.push({
        slot,
        mesh,
        vel,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.25,
        startScale: size,
        baseOpacity: 0.42,
        gravity: 5.5,
      });
    }
  }

  spawnRing(pos, colorHex = '#5ce1ff', maxRadius = 8, duration = 0.35, lookAt = null, flatGround = false) {
    const slot = this._acquire(this._ringPool, this.ringGeo, true, true);
    slot.mat.color.set(colorHex);
    slot.mat.opacity = 0.9;
    const mesh = slot.mesh;
    mesh.position.copy(pos);
    if (flatGround) {
      mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    } else if (lookAt) {
      mesh.lookAt(lookAt);
    } else {
      mesh.rotation.x = Math.random() * Math.PI;
      mesh.rotation.y = Math.random() * Math.PI;
    }
    mesh.scale.setScalar(0.5);
    this.rings.push({ slot, mesh, life: 0, maxLife: duration, maxRadius });
  }

  showSlamTarget(position, color, progress) {
    // Two persistent rings for the entire session. Never rebuild them per dive.
    if (!position) {
      if (this.slamTarget) this.slamTarget.visible = false;
      return;
    }
    if (!this.slamTarget) {
      this.slamTarget = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide,
      });
      const rim = new THREE.Mesh(new THREE.RingGeometry(4.7, 5, 48), mat);
      const center = new THREE.Mesh(this.ringGeo, mat);
      this.slamTarget.add(rim, center);
      this.slamTarget.rotation.x = -Math.PI / 2;
      this.group.add(this.slamTarget);
    }
    const marker = this.slamTarget;
    marker.visible = true;
    marker.position.copy(position);
    marker.position.y += 0.16;
    marker.children[0].material.color.set(color);
    marker.children[1].scale.setScalar(0.7 + 3.6 * progress);
  }

  spawnGroundCracks(feetPos, radius = 4.6, glowHex = '#ff9a44', duration = 2.6) {
    // Dark charred crack layer + glowing inner fissure layer (pooled)
    const layers = [
      { color: '#1b141b', scale: radius, op: 0.92, y: 0.04, additive: false },
      { color: glowHex, scale: radius * 0.72, op: 0.65, y: 0.048, additive: true },
    ];
    const yaw = Math.random() * Math.PI * 2;
    for (const cfg of layers) {
      const slot = this._acquire(this._crackPool, this.crackGeo, true, cfg.additive);
      slot.mat.color.set(cfg.color);
      slot.mat.opacity = cfg.op;
      slot.mesh.position.set(feetPos.x, feetPos.y + cfg.y, feetPos.z);
      slot.mesh.rotation.set(0, yaw, 0);
      slot.mesh.scale.setScalar(0.2);
      this.cracks.push({
        slot,
        mesh: slot.mesh,
        life: 0,
        maxLife: duration,
        targetScale: cfg.scale,
        baseOpacity: cfg.op,
      });
    }
  }

  spawnHeroLanding(feetPos, glowHex = '#5ce1ff', intensity = 1.0) {
    const clamped = Math.max(0.8, Math.min(1.8, intensity));
    const groundPos = new THREE.Vector3(feetPos.x, feetPos.y + 0.14, feetPos.z);
    this.effects.landing(feetPos, clamped);
    this.spawnInkSmoke(groundPos, 3, clamped);
    this.spawnShockwaveDome(groundPos, glowHex, 9.5 * clamped, 0.46);
    this.spawnAnamorphicFlare(new THREE.Vector3(feetPos.x, feetPos.y + 0.65, feetPos.z), glowHex, 10.5 * clamped, 0.24);
    this.spawnRing(groundPos, glowHex, 8.2 * clamped, 0.44, null, true);
    this.spawnRing(
      new THREE.Vector3(feetPos.x, feetPos.y + 0.18, feetPos.z),
      '#ffe5c4',
      4.8 * clamped,
      0.3,
      null,
      true
    );
    this.spawnGroundCracks(feetPos, 3.65 * clamped, glowHex, 2.6);
    this.spawnDiamondShards(groundPos, glowHex, Math.round(12 * clamped), new THREE.Vector3(0, 1, 0), clamped);
    this.spawnSpark(groundPos, glowHex, 12);
  }

  spawnMuzzleFlash(pos, colorHex = '#5ce1ff', scale = 1.0) {
    const core = this._acquire(this._spherePool, this.sphereGeo, false, true);
    core.mat.color.set('#ffffff');
    core.mat.opacity = 1.0;
    const coreSize = 0.42 * scale;
    core.mesh.scale.setScalar(coreSize);
    core.mesh.position.copy(pos);
    this.particles.push({
      slot: core,
      mesh: core.mesh,
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.08,
      startScale: coreSize,
      gravity: 0,
    });

    const halo = this._acquire(this._spherePool, this.sphereGeo, false, true);
    halo.mat.color.set(colorHex);
    halo.mat.opacity = 0.78;
    const haloSize = 0.72 * scale;
    halo.mesh.scale.setScalar(haloSize);
    halo.mesh.position.copy(pos);
    this.particles.push({
      slot: halo,
      mesh: halo.mesh,
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.11,
      startScale: haloSize,
      baseOpacity: 0.78,
      gravity: 0,
    });
  }

  spawnMissileImpact(pos, tint, scale) {
    this.onStreetIncident?.(pos, scale, true);
    this.effects.missileImpact(pos, tint, scale);
  }

  spawnMissileSmoke(pos, size = 0.42) {
    const slot = this._acquire(this._spherePool, this.sphereGeo, false, false);
    slot.mat.color.set('#cbd5e1');
    slot.mat.opacity = 0.38;
    slot.mesh.scale.setScalar(size);
    slot.mesh.position.copy(pos);
    this.particles.push({
      slot,
      mesh: slot.mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 2.4,
        0.6 + Math.random() * 1.4,
        (Math.random() - 0.5) * 2.4
      ),
      life: 0,
      maxLife: 0.42 + Math.random() * 0.22,
      startScale: size,
      growRate: 1.45,
      baseOpacity: 0.38,
      gravity: -0.6,
    });
  }

  spawnHeavyImpact(pos, colorHex = '#5ce1ff', scale = 1.0, lookAt = null) {
    this.onStreetIncident?.(pos, scale, false);
    this.spawnMuzzleFlash(pos, colorHex, 1.35 * scale);
    this.spawnAnamorphicFlare(pos, colorHex, 6.8 * scale, 0.18, lookAt);
    this.spawnRing(pos, colorHex, 5.8 * scale, 0.28, lookAt);
    this.spawnDiamondShards(pos, colorHex, Math.round(10 * scale), null, scale);
    this.spawnInkSmoke(pos, Math.max(3, Math.round(4 * scale)), 0.75 * scale);
    this.spawnSpark(pos, colorHex, Math.round(10 * scale));
  }

  spawnDebrisBreakup(pos, hullColorHex = '#3f3f46', trimColorHex = '#9aaec7', count = 8, baseVel = null) {
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._debrisPool, this.debrisGeo, false, false);
      slot.mat.color.set(i % 2 === 0 ? hullColorHex : trimColorHex);
      slot.mat.opacity = 1.0;
      const sx = 0.7 + Math.random() * 1.1;
      const sy = 0.7 + Math.random() * 0.9;
      const sz = 0.7 + Math.random() * 1.1;
      slot.mesh.scale.set(sx, sy, sz);
      slot.mesh.position.copy(pos);
      slot.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const outDir = new THREE.Vector3(
        Math.random() - 0.5,
        0.2 + Math.random() * 0.85,
        Math.random() - 0.5
      ).normalize();
      const vel = outDir.multiplyScalar(14 + Math.random() * 22);
      if (baseVel) vel.addScaledVector(baseVel, 0.45);
      this.particles.push({
        slot,
        mesh: slot.mesh,
        vel,
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
        life: 0,
        maxLife: 1.1 + Math.random() * 0.7,
        startScale: 1,
        debrisScale: [sx, sy, sz],
        baseOpacity: 1.0,
        gravity: 24,
      });
    }
  }

  spawnBeam(start, end, colorHex = '#5ce1ff', radius = 0.55, duration = 0.28) {
    const dist = start.distanceTo(end);
    if (dist < 0.5) return;
    const geo = new THREE.CylinderGeometry(radius, radius * 1.25, dist, 10, 1, true);
    geo.translate(0, dist / 2, 0);
    geo.rotateX(Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start);
    mesh.lookAt(end);

    const coreGeo = new THREE.CylinderGeometry(radius * 0.38, radius * 0.38, dist, 8, 1, true);
    coreGeo.translate(0, dist / 2, 0);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#fff4e6',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    coreMat.color.multiplyScalar(2.6);
    const core = new THREE.Mesh(coreGeo, coreMat);
    mesh.add(core);

    this.group.add(mesh);
    this.beams.push({ mesh, coreGeo, coreMat, life: 0, maxLife: duration });
  }

  spawnHeelSparks(pos, velDir = null, count = 5) {
    const back = velDir && velDir.lengthSq() > 0.01 ? velDir.clone().normalize().negate() : new THREE.Vector3(0, 0.3, -1);
    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._shardPool, this.shardGeo, false, true);
      slot.mat.color.set(i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#fbbf24' : '#38bdf8');
      slot.mat.opacity = 0.95;
      const size = 0.28 + Math.random() * 0.25;
      slot.mesh.scale.setScalar(size);
      slot.mesh.position.set(pos.x + (Math.random() - 0.5) * 0.4, pos.y + 0.12, pos.z + (Math.random() - 0.5) * 0.4);
      const vel = back.clone().multiplyScalar(10 + Math.random() * 14);
      vel.y += 2.5 + Math.random() * 5.0;
      vel.x += (Math.random() - 0.5) * 5.0;
      vel.z += (Math.random() - 0.5) * 5.0;
      slot.mesh.lookAt(slot.mesh.position.clone().add(vel));
      this.particles.push({
        slot,
        mesh: slot.mesh,
        vel,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.14,
        startScale: size,
        baseOpacity: 0.95,
        gravity: 16,
      });
    }
  }

  setSkyDomeLock(active, originPos = null, colorHex = '#5ce1ff', dt = 0.016) {
    if (!this.skyDomeMesh) return;
    this.skyDomeMesh.visible = Boolean(active);
    if (!active || !originPos) return;
    this.skyDomeMesh.position.set(originPos.x, Math.max(0, originPos.y - 6), originPos.z);
    this.skyDomeMat.color.set(colorHex);
    this.skyDomeMesh.rotation.y += dt * 0.28;
    this.skyDomeMat.opacity = 0.22 + Math.sin(performance.now() * 0.008) * 0.06;
  }

  spawnSingularity(originPos, dir, accentColor = '#a855f7', onDetonate = null) {
    const coreMat = new THREE.MeshBasicMaterial({ color: '#0b031a' });
    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), coreMat);

    const haloMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const accretion = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.21, 8, 48, Math.PI * 1.73), haloMat);
    accretion.rotation.x = Math.PI * 0.36;

    const vortexMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      wireframe: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    // Twist concentric rings into a funnel. Local Z becomes height after rotation.
    const funnel = new THREE.RingGeometry(1.35, 12.5, 40, 6);
    const vertices = funnel.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i);
      const radius = Math.hypot(x, y);
      const depth = (12.5 - radius) / 11.15;
      const angle = Math.atan2(y, x) + depth * 1.75;
      vertices.setXYZ(i, radius * Math.cos(angle), radius * Math.sin(angle), depth ** 3);
    }
    funnel.computeBoundingSphere();
    const groundVortex = new THREE.Mesh(funnel, vortexMat);
    groundVortex.visible = false;
    groundVortex.rotation.x = -Math.PI / 2;

    const root = new THREE.Group();
    root.position.copy(originPos);
    root.add(coreMesh, accretion, groundVortex);
    this.group.add(root);

    this.singularities.push({
      root,
      coreMesh,
      accretion,
      groundVortex,
      coreMat,
      haloMat,
      vortexMat,
      vel: dir.clone().normalize().multiplyScalar(48),
      life: 0,
      flightTime: 0.48,
      maxLife: 2.55,
      pullRadius: 42,
      accentColor,
      onDetonate,
      swirlTick: 0,
    });
    this.spawnAnamorphicFlare(originPos, accentColor, 8.0, 0.22);
  }

  update(dt, physics = null, enemies = null, combat = null, simulateTraps = true) {
    this.effects.tick(dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this._release(p.slot);
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.angVel) {
        p.mesh.rotation.x += p.angVel.x * dt;
        p.mesh.rotation.y += p.angVel.y * dt;
        p.mesh.rotation.z += p.angVel.z * dt;
      }
      if (p.isStreak) {
        const w = (p.startScale || 1) * (1 - t * 0.75);
        p.mesh.scale.set(w, w, p.streakLen * (1 - t * 0.45));
      } else if (p.isFlare) {
        p.mesh.scale.set(p.startScale * (1.0 + t * 0.45), (p.flareHeight || 1) * (1 - t), 1);
      } else if (p.debrisScale) {
        const shrink = t > 0.7 ? Math.max(0.02, 1 - (t - 0.7) / 0.3) : 1;
        p.mesh.scale.set(
          p.debrisScale[0] * shrink,
          p.debrisScale[1] * shrink,
          p.debrisScale[2] * shrink
        );
      } else if (p.growRate) {
        p.mesh.scale.setScalar(p.startScale * (1 + t * p.growRate));
      } else {
        p.mesh.scale.setScalar(Math.max(0.01, p.startScale * (1 - t)));
      }
      p.slot.mat.opacity = (p.baseOpacity ?? (p.isStreak ? 0.45 : 1)) * (1 - t);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this._release(r.slot);
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      r.mesh.scale.setScalar(0.5 + r.maxRadius * t);
      r.slot.mat.opacity = (1 - t) * 0.85;
    }

    for (let i = this.cracks.length - 1; i >= 0; i--) {
      const c = this.cracks[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this._release(c.slot);
        this.cracks.splice(i, 1);
        continue;
      }
      const t = c.life / c.maxLife;
      const expandT = Math.min(1, c.life / 0.08);
      c.mesh.scale.setScalar(c.targetScale * (0.3 + 0.7 * expandT));
      const fade = t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);
      c.slot.mat.opacity = c.baseOpacity * fade;
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.group.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
        b.coreGeo.dispose();
        b.coreMat.dispose();
        this.beams.splice(i, 1);
        continue;
      }
      const t = b.life / b.maxLife;
      b.mesh.material.opacity = (1 - t) * 0.55;
      b.coreMat.opacity = (1 - t) * 0.85;
      const s = 1 - t * 0.55;
      b.mesh.scale.set(s, s, 1);
    }

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life += dt;
      if (a.life >= a.maxLife) {
        this._release(a.outer);
        this._release(a.core);
        this.arcs.splice(i, 1);
        continue;
      }
      const t = a.life / a.maxLife;
      const sc = a.startScale * (0.72 + t * 0.75);
      a.outer.mesh.scale.setScalar(sc);
      a.core.mesh.scale.setScalar(sc * 0.99);
      a.outer.mesh.rotateZ(a.spinRate * dt);
      a.core.mesh.rotateZ(a.spinRate * dt);
      a.outer.mat.opacity = 0.95 * (1 - t);
      a.core.mat.opacity = 1.0 * (1 - t * t);
    }

    for (let i = this.domes.length - 1; i >= 0; i--) {
      const d = this.domes[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this._release(d.slot);
        this.domes.splice(i, 1);
        continue;
      }
      const t = d.life / d.maxLife;
      const easeOut = 1 - Math.pow(1 - t, 3);
      d.mesh.scale.setScalar(0.5 + d.maxRadius * easeOut);
      d.slot.mat.opacity = d.baseOpacity * (1 - t);
    }

    if (!simulateTraps) return;
    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i];
      const flightStep = Math.min(dt, s.flightTime - s.life);
      s.life += dt;
      if (flightStep > 0) {
        const floor = physics?.surfaceBelow?.(s.root.position) ?? 0;
        const decay = Math.exp(-2.8 * flightStep);
        s.root.position.addScaledVector(s.vel, (1 - decay) / 2.8);
        s.vel.multiplyScalar(decay);
        s.accretion.rotation.z += flightStep * 12;
        const minSurfaceY = floor + 1.4;
        if (s.root.position.y < minSurfaceY) {
          s.root.position.y = minSurfaceY;
          s.vel.set(0, 0, 0);
          s.flightTime = s.life;
        }
      }
      if (s.life >= s.flightTime) {
        const pullT = (s.life - s.flightTime) / Math.max(0.1, s.maxLife - s.flightTime);
        const pulse = 1.0 + Math.sin(s.life * 14) * 0.16 + pullT * 0.45;
        s.coreMesh.scale.setScalar(0.85 + pullT * 0.9);
        s.accretion.scale.setScalar(pulse * 1.45);
        s.accretion.rotation.z += dt * 7.5;
        s.accretion.rotation.y += dt * 4.2;
        s.groundVortex.rotation.z -= dt * 5.2;
        const center = s.root.position;
        const capture = !s.groundVortex.visible;
        if (capture) {
          const floor = physics?.surfaceBelow?.(center) ?? 0;
          s.groundVortex.position.y = floor + 0.12 - center.y;
          s.groundVortex.visible = true;
        }
        const size = 1.0 + Math.sin(s.life * 8) * 0.12;
        s.groundVortex.scale.set(size, size, Math.min(7, Math.abs(s.groundVortex.position.y)));
        combat?.destructibles?.pullIntoOrbit(center, s.pullRadius * 0.72, s.life - s.flightTime, capture);
        for (const p of this.particles) {
          if (!p.debrisScale) continue;
          this._singDir.subVectors(center, p.mesh.position);
          if (this._singDir.lengthSq() > s.pullRadius ** 2) continue;
          this._singTan.set(-this._singDir.z, 0, this._singDir.x).normalize();
          p.vel.lerp(this._singDir.multiplyScalar(2.8).addScaledVector(this._singTan, 20), 1 - Math.exp(-10 * dt));
        }
        physics?.applySingularityPull?.(center, s.pullRadius, 52, dt);

        if (enemies && enemies.length > 0) {
          for (const e of enemies) {
            if (e.hp <= 0 || !e.mesh || e.brain) continue;
            this._singDir.subVectors(center, e.mesh.position);
            const dist = this._singDir.length();
            if (dist > 0.01 && dist < s.pullRadius) {
              this._singDir.divideScalar(dist);
              this._singTan.set(-this._singDir.z, 0, this._singDir.x).normalize();
              const strength = (1 - dist / s.pullRadius) * (e.type === 'dreadnought' ? 19 : 40);
              const inward = Math.min(strength, (dist - 2.5) * 3.5);
              const desired = this._singDir.multiplyScalar(inward).addScaledVector(this._singTan, strength * 0.48);
              // Stun suspends the AI integrator, so the vortex owns motion until release.
              e.vel.lerp(desired, 1 - Math.exp(-9 * dt));
              e.mesh.position.addScaledVector(e.vel, dt);
              e.mesh.position.y = Math.max(1.6, e.mesh.position.y);
              e.stunTimer = Math.max(e.stunTimer || 0, 0.2);
            }
          }
        }

        s.swirlTick += dt;
        if (s.swirlTick >= 0.08) {
          s.swirlTick = 0;
          this.spawnChargeSwirl(center, s.accentColor, 2);
          if (Math.random() < 0.5) {
            this.spawnInkSmoke(center, 1, 0.9, null, '#180c2e');
          }
        }
      }

      if (s.life >= s.maxLife) {
        const detPos = s.root.position.clone();
        this.spawnShockwaveDome(detPos, s.accentColor, 26, 0.56);
        this.spawnAnamorphicFlare(detPos, '#38bdf8', 14, 0.34);
        this.spawnExplosion(detPos, s.accentColor, 2.2, 26);
        this.spawnDiamondShards(detPos, '#38bdf8', 16, new THREE.Vector3(0, 1, 0), 1.4);
        physics?.applyRadialImpulse?.(detPos, s.pullRadius, 155);
        s.onDetonate?.(detPos, s.pullRadius);
        if (combat && enemies) {
          for (const e of enemies) {
            if (e.hp <= 0) continue;
            const d = e.mesh.position.distanceTo(detPos);
            if (d <= s.pullRadius) {
              const dmg = Math.round(COMBAT.singularityDamage * (1 - (d / s.pullRadius) * 0.45));
              const push = e.mesh.position.clone().sub(detPos).normalize().multiplyScalar(42);
              combat.damageEnemy(e, dmg, e.mesh.position.clone(), s.accentColor, push);
            }
          }
        }
        this.group.remove(s.root);
        s.coreMesh.geometry.dispose();
        s.accretion.geometry.dispose();
        s.groundVortex.geometry.dispose();
        s.coreMat.dispose();
        s.haloMat.dispose();
        s.vortexMat.dispose();
        this.singularities.splice(i, 1);
      }
    }
  }

  clear() {
    this.effects.clear();
    this.showSlamTarget(null);
    this.setSkyDomeLock(false);
    for (const p of this.particles) this._release(p.slot);
    for (const r of this.rings) this._release(r.slot);
    for (const c of this.cracks) this._release(c.slot);
    for (const a of this.arcs) {
      this._release(a.outer);
      this._release(a.core);
    }
    for (const d of this.domes) this._release(d.slot);
    for (const b of this.beams) {
      this.group.remove(b.mesh);
      b.mesh.geometry.dispose();
      b.mesh.material.dispose();
      b.coreGeo.dispose();
      b.coreMat.dispose();
    }
    this.particles.length = 0;
    this.rings.length = 0;
    this.cracks.length = 0;
    this.arcs.length = 0;
    this.domes.length = 0;
    this.beams.length = 0;
    for (const s of this.singularities) {
      this.group.remove(s.root);
      s.coreMesh.geometry.dispose();
      s.accretion.geometry.dispose();
      s.groundVortex.geometry.dispose();
      s.coreMat.dispose();
      s.haloMat.dispose();
      s.vortexMat.dispose();
    }
    this.singularities.length = 0;
  }
}
