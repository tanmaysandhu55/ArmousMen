import * as THREE from 'three';

export class VFXManager {
  constructor(scene) {
    this.scene = scene;
    // Isolate dynamic VFX inside a dedicated container so particle updates never
    // trigger Swingverse's scene childadded/childremoved static-batch filter rebuild.
    this.group = new THREE.Group();
    this.group.name = 'VFXContainer';
    this.scene.add(this.group);

    this.particles = [];
    this.beams = [];
    this.rings = [];

    this._spherePool = [];
    this._trailPool = [];
    this._streakPool = [];
    this._ringPool = [];

    this.sphereGeo = new THREE.SphereGeometry(1, 8, 8);
    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    this.streakGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 5, 1, true);
    this.streakGeo.rotateX(Math.PI / 2);
    this.trailGeo = new THREE.CylinderGeometry(0.015, 0.095, 1, 6, 1, true);
    this.trailGeo.rotateX(Math.PI / 2);
  }

  _acquire(pool, geo, doubleSided = false, additive = false) {
    if (pool.length > 0) {
      const slot = pool.pop();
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
    this.spawnRing(pos, colorHex, scale * 6.5, 0.35);

    for (let i = 0; i < count; i++) {
      const slot = this._acquire(this._spherePool, this.sphereGeo, false, true);
      slot.mat.color.set(i % 3 === 0 ? '#ffe8c2' : colorHex);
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

  spawnTrail(pos, colorHex = '#5ce1ff', size = 0.28, velDir = null) {
    const slot = this._acquire(this._trailPool, this.trailGeo, true, true);
    slot.mat.color.set(colorHex);
    slot.mat.opacity = 0.45;
    const dir = velDir && velDir.lengthSq() > 0.01 ? velDir.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const len = 1.1 + size * 3.8;
    const width = Math.max(0.45, size * 2.1);
    const mesh = slot.mesh;
    mesh.scale.set(width, width, len);
    mesh.position.copy(pos).addScaledVector(dir, -len * 0.55);
    mesh.lookAt(mesh.position.clone().add(dir));
    this.particles.push({
      slot,
      mesh,
      vel: dir.multiplyScalar(-12),
      life: 0,
      maxLife: 0.14,
      startScale: width,
      isStreak: true,
      streakLen: len,
      baseOpacity: 0.45,
      gravity: 0,
    });
  }

  spawnSpeedStreak(centerPos, velDir, colorHex = '#ffd2b3', intensity = 1.0) {
    const slot = this._acquire(this._streakPool, this.streakGeo, false, true);
    const baseOpacity = 0.45 * Math.min(1.2, intensity);
    slot.mat.color.set(colorHex);
    slot.mat.opacity = baseOpacity;
    const mesh = slot.mesh;
    const len = 3.2 + intensity * 6.0;
    mesh.scale.set(1, 1, len);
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
      maxLife: 0.16,
      startScale: 1,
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
      slot.mat.opacity = 0.65;
      const mesh = slot.mesh;
      const size = (0.45 + Math.random() * 0.65) * intensity;
      mesh.scale.setScalar(size);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      mesh.position.set(
        feetPos.x + Math.cos(angle) * 0.8,
        feetPos.y + 0.35,
        feetPos.z + Math.sin(angle) * 0.8
      );
      const speed = (6 + Math.random() * 12) * intensity;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        1.5 + Math.random() * 3.8,
        Math.sin(angle) * speed
      );
      this.particles.push({
        slot,
        mesh,
        vel,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.3,
        startScale: size,
        baseOpacity: 0.65,
        gravity: 5.5,
      });
    }
  }

  spawnRing(pos, colorHex = '#5ce1ff', maxRadius = 8, duration = 0.35, lookAt = null) {
    const slot = this._acquire(this._ringPool, this.ringGeo, true, true);
    slot.mat.color.set(colorHex);
    slot.mat.opacity = 0.9;
    const mesh = slot.mesh;
    mesh.position.copy(pos);
    if (lookAt) {
      mesh.lookAt(lookAt);
    } else {
      mesh.rotation.x = Math.random() * Math.PI;
      mesh.rotation.y = Math.random() * Math.PI;
    }
    mesh.scale.setScalar(0.5);
    this.rings.push({ slot, mesh, life: 0, maxLife: duration, maxRadius });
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
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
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
      opacity: 1,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    mesh.add(core);

    this.group.add(mesh);
    this.beams.push({ mesh, coreGeo, coreMat, life: 0, maxLife: duration });
  }

  update(dt) {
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
      if (p.isStreak) {
        const w = (p.startScale || 1) * (1 - t * 0.75);
        p.mesh.scale.set(w, w, p.streakLen * (1 - t * 0.45));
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
      b.mesh.material.opacity = (1 - t) * 0.9;
      b.coreMat.opacity = 1 - t;
      const s = 1 - t * 0.55;
      b.mesh.scale.set(s, s, 1);
    }
  }

  clear() {
    for (const p of this.particles) this._release(p.slot);
    for (const r of this.rings) this._release(r.slot);
    for (const b of this.beams) {
      this.group.remove(b.mesh);
      b.mesh.geometry.dispose();
      b.mesh.material.dispose();
      b.coreGeo.dispose();
      b.coreMat.dispose();
    }
    this.particles.length = 0;
    this.rings.length = 0;
    this.beams.length = 0;
  }
}
