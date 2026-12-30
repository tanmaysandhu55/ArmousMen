import * as THREE from 'three';
import { CombatEffects } from './combatEffects.js';
import { BOLT, REACTOR, FIRE, FLARE, PLUME, SMOKE, STREAK, WAVE } from './combatBatch.js';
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
    this._direction = new THREE.Vector3();
    this._origin = new THREE.Vector3();
    this.rings = [];
    this.cracks = [];
    this.arcs = [];
    this.domes = [];
    this.singularities = [];

    this._streakPool = [];
    this._ringPool = [];
    this._crackPool = [];
    this._debrisPool = [];
    this._arcPool = [];
    this._arcCorePool = [];
    this._domePool = [];
    this._singDir = new THREE.Vector3();
    this._singTan = new THREE.Vector3();

    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    this.streakGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 5, 1, true);
    this.streakGeo.rotateX(Math.PI / 2);
    this.arcGeo = new THREE.RingGeometry(0.54, 1.0, 22, 1, -Math.PI * 0.45, Math.PI * 0.9);
    this.arcCoreGeo = new THREE.RingGeometry(0.74, 0.93, 22, 1, -Math.PI * 0.4, Math.PI * 0.8);
    this.domeGeo = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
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
    this.effects.emit(WAVE, pos, colorHex, 0.25, 0.35, pos, scale * 6.5);
    this.spawnAnamorphicFlare(pos, colorHex, scale * 8.0, 0.2);
    this.spawnInkSmoke(pos, Math.max(4, Math.round(count * 0.35)), scale);
    this.spawnDiamondShards(pos, colorHex, Math.max(5, Math.round(count * 0.45)), null, scale);

    this.effects.emit(FIRE, pos, colorHex, 1.1 * scale, 0.24, pos, 1.55 * scale);
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const size = (0.35 + Math.random() * 0.75) * scale;
      const dir = this._direction.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5);
      const speed = (14 + Math.random() * 34) * scale;
      const duration = 0.35 + Math.random() * 0.35;
      // Sample the same random sequence on each tier before thinning visuals.
      if (i >= limit) continue;
      // A few flame lobes, cooler embers and rolling soot keep the center readable.
      const kind = i % 3 === 0 ? FIRE : i % 3 === 1 ? SMOKE : STREAK;
      const tint = kind === SMOKE ? 0x403648 : colorHex;
      const radius = size * (kind === STREAK ? 0.14 : kind === FIRE ? 0.61 : 0.86);
      const s = this.effects.emit(kind, pos, tint, radius, duration, pos, kind === SMOKE ? size : 0);
      if (kind === FIRE) s.color.multiplyScalar(1.35);
      s.velocity.copy(dir).normalize().multiplyScalar(speed * 0.54);
      if (kind === STREAK) s.to.addScaledVector(s.velocity, 0.025);
      s.gravity = kind === SMOKE ? -2 : 16;
    }
  }

  spawnSpark(pos, colorHex = '#5ce1ff', count = 6) {
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const size = 0.16 + Math.random() * 0.22;
      const dir = this._direction.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
      const speed = 12 + Math.random() * 18;
      const duration = 0.18 + Math.random() * 0.14;
      if (i >= limit) continue;
      const s = this.effects.emit(STREAK, pos, colorHex, size * 0.29, duration);
      s.velocity.copy(dir).normalize().multiplyScalar(speed);
      s.to.addScaledVector(s.velocity, 0.027);
      s.gravity = 4;
    }
  }

  spawnTrail(pos, colorHex = '#5ce1ff', size = 0.28, velDir = null, suitTrail = false) {
    const dir = this._direction.set(0, 1, 0);
    if (velDir?.lengthSq() > 0.01) dir.copy(velDir).normalize();
    const length = (1.35 + size * 4.4) * (suitTrail ? 0.56 : 1);
    const width = Math.max(0.09, size * 0.7) * (suitTrail ? 0.72 : 1);
    const jet = this.effects.emit(PLUME, pos, colorHex, width, suitTrail ? 0.085 : 0.17, pos, -width * 0.65);
    jet.to.addScaledVector(dir, -length);
    jet.velocity.copy(dir).multiplyScalar(-11);
  }

  spawnInkSmoke(pos, count = 6, scale = 1.0, dir = null, tintHex = null) {
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const size = (0.34 + Math.random() * 0.45) * scale;
      const origin = this._origin.set(
        pos.x + (Math.random() - 0.5) * 0.9 * scale,
        pos.y + Math.random() * 0.45 * scale,
        pos.z + (Math.random() - 0.5) * 0.9 * scale
      );
      const out = this._direction.set(Math.random() - 0.5, 0.25 + Math.random() * 0.7, Math.random() - 0.5);
      const speed = (4 + Math.random() * 9) * scale;
      const duration = 0.36 + Math.random() * 0.24;
      if (i >= limit) continue;
      out.normalize();
      if (dir) out.addScaledVector(dir, -0.6).normalize();
      const tint = tintHex ?? (i % 2 ? 0x2a2238 : 0x1b1626);
      const s = this.effects.emit(SMOKE, origin, tint, size, duration, origin, size * 1.65);
      s.velocity.copy(out).multiplyScalar(speed);
      s.gravity = -1.8;
    }
  }

  spawnDiamondShards(pos, colorHex = '#5ce1ff', count = 10, dir = null, speedScale = 1.0) {
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const size = (0.42 + Math.random() * 0.55) * Math.max(0.7, speedScale);
      const out = this._direction.set(Math.random() - 0.5, (Math.random() - 0.3) * 0.9, Math.random() - 0.5);
      const speed = (16 + Math.random() * 24) * speedScale;
      const phase = Math.random() * 6.28;
      const duration = 0.24 + Math.random() * 0.2;
      if (i >= limit) continue;
      out.normalize();
      if (dir) out.addScaledVector(dir, 0.55).normalize();
      const tint = i % 3 === 0 ? 0xffffff : i % 3 === 1 ? colorHex : 0xffd166;
      const s = this.effects.emit(PLUME, pos, tint, size * 0.18, duration);
      s.velocity.copy(out).multiplyScalar(speed);
      s.to.addScaledVector(s.velocity, -0.036);
      s.seed = phase;
      s.gravity = 8;
    }
  }

  spawnReactorCharge(pos, color) {
    this.effects.emit(WAVE, pos, color, 0.61, 0.14, pos, -0.48);
    this.effects.emit(STREAK, pos, color, 0.23, 0.12, pos, 0.12);
    this.spawnChargeSwirl(pos, color, 6);
  }

  spawnChargeSwirl(pos, colorHex = '#5ce1ff', count = 4) {
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.55 + Math.random() * 0.65;
      const height = (Math.random() - 0.5) * 0.5;
      if (i >= limit) continue;
      const x = Math.cos(angle), z = Math.sin(angle);
      const origin = this._origin.set(pos.x + x * radius, pos.y + height, pos.z + z * radius);
      const s = this.effects.emit(STREAK, origin, i % 2 ? colorHex : 0xffffff, 0.08, 0.14);
      s.velocity.subVectors(pos, origin).multiplyScalar(7.5);
      s.velocity.x -= z * 4.2;
      s.velocity.z += x * 4.2;
      s.to.addScaledVector(s.velocity, 0.018);
    }
  }

  spawnAnamorphicFlare(pos, colorHex = '#5ce1ff', width = 7.5, duration = 0.2) {
    this.effects.emit(FLARE, pos, colorHex, width * 0.35, duration, pos, width * 0.12);
  }

  spawnMeleeArc(pos, forwardDir, colorHex = '#5ce1ff', scale = 1.0, rollAngle = 0.35, spinDir = 1, bank = 0) {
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
    // Bank the cutting plane around the attack direction before spinning the arc.
    orient.rotateZ(bank);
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
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const size = (0.35 + Math.random() * 0.45) * intensity;
      const angle = (i / limit) * Math.PI * 2 + Math.random() * 0.4;
      const speed = (7 + Math.random() * 11) * intensity;
      const lift = 1.2 + Math.random() * 3;
      const duration = 0.4 + Math.random() * 0.25;
      if (i >= limit) continue;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const origin = this._origin.set(feetPos.x + dx * 0.85, feetPos.y + 0.3, feetPos.z + dz * 0.85);
      const s = this.effects.emit(SMOKE, origin, i % 2 ? 0x8d7f8f : 0xcbb6a6, size, duration, origin, size);
      s.velocity.set(dx * speed, lift, dz * speed);
      s.gravity = 5.5;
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
    const flash = this.effects.emit(STREAK, pos, colorHex, 0.73 * scale, 0.105, pos, -0.4 * scale);
    flash.color.multiplyScalar(2.25);
  }

  spawnMissileImpact(pos, tint, scale) {
    this.onStreetIncident?.(pos, scale, true);
    this.effects.missileImpact(pos, tint, scale);
  }

  spawnMissileSmoke(pos, size = 0.42) {
    const dir = this._direction.set(
      (Math.random() - 0.5) * 2.4,
      0.6 + Math.random() * 1.4,
      (Math.random() - 0.5) * 2.4
    );
    const s = this.effects.emit(SMOKE, pos, 0xcbd5e1, size, 0.42 + Math.random() * 0.22, pos, size * 1.45);
    s.velocity.copy(dir);
    s.gravity = -0.6;
  }

  spawnHeavyImpact(pos, colorHex = '#5ce1ff', scale = 1.0, lookAt = null) {
    this.onStreetIncident?.(pos, scale, false);
    this.spawnMuzzleFlash(pos, colorHex, 1.35 * scale);
    this.spawnAnamorphicFlare(pos, colorHex, 6.8 * scale, 0.18);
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

  spawnOverloadBeam(start, end, color, radius) {
    const length = start.distanceTo(end);
    this.spawnMuzzleFlash(start, color, 0.58);
    if (length < 0.1) return;
    const dir = this._direction.subVectors(end, start).divideScalar(length);
    // The narrow near end leaves the reticle readable. Two counterwound
    // filaments outline the wide strike, in the existing pooled GPU batch.
    const throat = start.clone().addScaledVector(dir, Math.min(length * 0.45, 7));
    const fx = this.effects;
    fx.emit(REACTOR, start, color, Math.min(radius, Math.max(0.36, length * 0.14)), 0.24, end);
    this.spawnRing(throat, color, radius * 0.68, 0.22, end);
    const side = new THREE.Vector3(Math.abs(dir.y) > 0.95 ? 1 : 0, Math.abs(dir.y) > 0.95 ? 0 : 1, 0);
    side.cross(dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, side);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const count = fx.budget(24);
    for (const sign of [-1, 1]) {
      a.copy(start);
      for (let i = 1; i <= count; i++) {
        const t = i / count, turn = t * Math.PI * 3;
        const spread = sign * Math.min(radius, length * 0.14) * Math.min(t * 3, 1);
        b.lerpVectors(start, end, t)
          .addScaledVector(side, spread * Math.cos(turn))
          .addScaledVector(up, spread * Math.sin(turn));
        fx.emit(STREAK, a, sign < 0 ? color : 0xffbb43, 0.055 + t * 0.15, 0.15 + t * 0.12, b);
        a.copy(b);
      }
    }
  }

  spawnBeam(start, end, colorHex = '#5ce1ff', radius = 0.55, duration = 0.28) {
    const dist = start.distanceTo(end);
    if (dist < 0.5) return;
    // Damage is instantaneous. Only the compact light packet travels.
    const dir = this._direction.subVectors(end, start).divideScalar(dist);
    const length = Math.min(dist, 6.5);
    const pulse = this.effects.emit(BOLT, start, colorHex, radius * 2.1, duration);
    pulse.to.addScaledVector(dir, length);
    pulse.velocity.copy(dir).multiplyScalar((dist - length) / duration);
    pulse.color.multiplyScalar(1.65);
  }

  spawnHeelSparks(pos, velDir = null, count = 5) {
    const back = this._direction.set(0, 0.3, -1);
    if (velDir?.lengthSq() > 0.01) back.copy(velDir).normalize().negate();
    const limit = this.effects.budget(count);
    for (let i = 0; i < count; i++) {
      const size = 0.28 + Math.random() * 0.25;
      const origin = this._origin.set(
        pos.x + (Math.random() - 0.5) * 0.4, pos.y + 0.12, pos.z + (Math.random() - 0.5) * 0.4
      );
      const speed = 10 + Math.random() * 14;
      const lift = 2.5 + Math.random() * 5;
      const dx = (Math.random() - 0.5) * 5, dz = (Math.random() - 0.5) * 5;
      const duration = 0.22 + Math.random() * 0.14;
      if (i >= limit) continue;
      const tint = i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xfbbf24 : 0x38bdf8;
      const s = this.effects.emit(STREAK, origin, tint, size * 0.18, duration);
      s.velocity.set(dx, lift, dz).addScaledVector(back, speed);
      s.to.addScaledVector(s.velocity, 0.03);
      s.gravity = 16;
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
      } else if (p.debrisScale) {
        const shrink = t > 0.7 ? Math.max(0.02, 1 - (t - 0.7) / 0.3) : 1;
        p.mesh.scale.set(
          p.debrisScale[0] * shrink,
          p.debrisScale[1] * shrink,
          p.debrisScale[2] * shrink
        );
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
            if (e.hp <= 0 || !e.mesh || e.brain || e.grippedBy || e.thrown) continue;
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
    this.particles.length = 0;
    this.rings.length = 0;
    this.cracks.length = 0;
    this.arcs.length = 0;
    this.domes.length = 0;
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
