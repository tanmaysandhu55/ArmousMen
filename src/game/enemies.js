import * as THREE from 'three';

const ENEMY_TYPES = {
  scout: {
    name: 'Vulture Drone',
    hp: 45,
    speed: 26,
    radius: 2.1,
    score: 120,
    color: '#ef4444',
    bodyColor: '#27272a',
    fireInterval: 2.4,
    damage: 7,
    spireDps: 2.2,
  },
  interceptor: {
    name: 'Razor Wing',
    hp: 70,
    speed: 38,
    radius: 2.4,
    score: 210,
    color: '#fb923c',
    bodyColor: '#312e81',
    fireInterval: 1.75,
    damage: 10,
    spireDps: 3.0,
  },
  gunship: {
    name: 'Siege Gunship',
    hp: 175,
    speed: 17,
    radius: 3.6,
    score: 420,
    color: '#facc15',
    bodyColor: '#3f3f46',
    fireInterval: 1.9,
    damage: 14,
    spireDps: 5.5,
  },
  dreadnought: {
    name: 'Dreadnought Carrier',
    hp: 580,
    speed: 12,
    radius: 6.4,
    score: 1500,
    color: '#f43f5e',
    bodyColor: '#18181b',
    fireInterval: 1.15,
    damage: 18,
    spireDps: 10.0,
  },
};

export class CombatManager {
  constructor(scene, vfx, sound, physics = null) {
    this.scene = scene;
    this.vfx = vfx;
    this.sound = sound;
    this.physics = physics;

    // Container keeps dynamic combat spawns out of scene.children
    this.group = new THREE.Group();
    this.group.name = 'CombatContainer';
    this.scene.add(this.group);

    this.enemies = [];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];

    this.boltGeo = new THREE.SphereGeometry(0.32, 8, 8);
    this.missileGeo = new THREE.ConeGeometry(0.24, 1.1, 6);
    this.missileGeo.rotateX(Math.PI / 2);
    this.pickupGeo = new THREE.OctahedronGeometry(0.95, 0);

    // Shared materials prevent per-shot material allocation & WebGL program churn
    this.sharedTrimMat = new THREE.MeshStandardMaterial({
      color: '#9aaec7',
      roughness: 0.30,
      metalness: 0.56,
      envMapIntensity: 1.65,
    });
    this.sharedBarBgMat = new THREE.MeshBasicMaterial({ color: '#111827', side: THREE.DoubleSide });
    this.sharedMissileMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    this.sharedPickupMat = new THREE.MeshBasicMaterial({ color: '#34d399' });
    this._boltMats = new Map();
    this._barFillMats = new Map();
    this._eyeMats = new Map();
  }

  _getSharedMat(map, key, factory) {
    let mat = map.get(key);
    if (!mat) {
      mat = factory();
      map.set(key, mat);
    }
    return mat;
  }

  _buildEnemyMesh(typeKey) {
    const cfg = ENEMY_TYPES[typeKey];
    const group = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: cfg.bodyColor,
      roughness: 0.30,
      metalness: 0.52,
      envMapIntensity: 1.7,
    });
    const trimMat = this.sharedTrimMat;
    const eyeMat = this._getSharedMat(this._eyeMats, cfg.color, () =>
      new THREE.MeshStandardMaterial({
        color: cfg.color,
        emissive: cfg.color,
        emissiveIntensity: 3.0,
        roughness: 0.1,
      })
    );

    if (typeKey === 'scout') {
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 10), hullMat);
      hull.scale.set(1.2, 0.8, 1.35);
      const shroud = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.18, 8, 22), trimMat);
      shroud.rotation.x = Math.PI / 2;
      const finL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.6), hullMat);
      finL.position.set(-1.55, 0.15, -0.2);
      finL.rotation.z = 0.25;
      const finR = finL.clone();
      finR.position.x = 1.55;
      finR.rotation.z = -0.25;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), eyeMat);
      eye.position.z = 1.15;
      group.add(hull, shroud, finL, finR, eye);
    } else if (typeKey === 'interceptor') {
      const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 3.8, 8), hullMat);
      fuselage.rotation.x = Math.PI / 2;
      const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), eyeMat);
      cockpit.scale.set(0.85, 0.65, 1.6);
      cockpit.position.set(0, 0.35, 0.55);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.5), trimMat);
      wingL.position.set(-1.5, 0, -0.3);
      wingL.rotation.y = 0.38;
      const wingR = wingL.clone();
      wingR.position.x = 1.5;
      wingR.rotation.y = -0.38;
      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.5, 10), eyeMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.z = -2.0;
      group.add(fuselage, cockpit, wingL, wingR, thruster);
    } else if (typeKey === 'gunship') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.0, 5.4), hullMat);
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.7, 1.8, 6), trimMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = 3.2;
      for (const sx of [-2.9, 2.9]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.65, 3.8, 10), trimMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(sx, 0.25, -0.2);
        const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 10), eyeMat);
        glow.rotation.x = Math.PI / 2;
        glow.position.set(sx, 0.25, -2.15);
        group.add(pod, glow);
      }
      const visor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 0.35), eyeMat);
      visor.position.set(0, 0.25, 3.9);
      group.add(hull, nose, visor);
    } else {
      // Dreadnought Carrier Boss
      const hull = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.6, 13.5), hullMat);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(4.6, 5.5, 4), trimMat);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.z = Math.PI / 4;
      bow.position.z = 9.0;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.6, 4.6), trimMat);
      bridge.position.set(0, 2.9, -2.2);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 1), eyeMat);
      core.position.set(0, -1.3, 2.2);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.38, 8, 32), eyeMat);
      halo.rotation.x = Math.PI / 2;
      group.add(hull, bow, bridge, core, halo);
    }

    // Floating HP bar above enemy
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(cfg.radius * 1.9, 0.35),
      this.sharedBarBgMat
    );
    barBg.position.y = cfg.radius + 1.4;
    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(cfg.radius * 1.84, 0.24),
      this._getSharedMat(this._barFillMats, cfg.color, () =>
        new THREE.MeshBasicMaterial({ color: cfg.color, side: THREE.DoubleSide })
      )
    );
    barFill.position.z = 0.02;
    barBg.add(barFill);
    group.add(barBg);

    return { group, barBg, barFill, hullMat };
  }

  spawnEnemy(typeKey, pos, hpMult = 1) {
    const cfg = ENEMY_TYPES[typeKey];
    const { group, barBg, barFill, hullMat } = this._buildEnemyMesh(typeKey);
    group.position.copy(pos);
    this.group.add(group);

    const maxHp = Math.round(cfg.hp * hpMult);
    this.enemies.push({
      type: typeKey,
      cfg,
      mesh: group,
      barBg,
      barFill,
      hullMat,
      hp: maxHp,
      maxHp,
      vel: new THREE.Vector3(),
      fireTimer: 0.8 + Math.random() * cfg.fireInterval,
      orbitAngle: Math.random() * Math.PI * 2,
      targetMode: Math.random() > 0.42 ? 'spire' : 'player',
      hitFlash: 0,
    });
  }

  fireRepulsor(origin, dir, colorHex, damage) {
    const mat = this._getSharedMat(this._boltMats, colorHex, () => new THREE.MeshBasicMaterial({ color: colorHex }));
    const mesh = new THREE.Mesh(this.boltGeo, mat);
    mesh.position.copy(origin);
    mesh.scale.set(0.85, 0.85, 2.8);
    mesh.lookAt(origin.clone().add(dir));
    this.group.add(mesh);

    this.playerProjectiles.push({
      kind: 'repulsor',
      mesh,
      vel: dir.clone().multiplyScalar(215),
      damage,
      colorHex,
      life: 0,
      maxLife: 1.45,
      target: null,
    });
    this.sound.playRepulsor();
  }

  fireUnibeam(origin, dir, colorHex, damage) {
    const range = 260;
    const end = origin.clone().addScaledVector(dir, range);
    this.vfx.spawnBeam(origin, end, colorHex, 0.85, 0.36);
    this.vfx.spawnRing(origin.clone().addScaledVector(dir, 1.5), colorHex, 5.5, 0.3, end);
    this.sound.playUnibeam();

    const hits = [];
    const seg = new THREE.Line3(origin, end);
    const closest = new THREE.Vector3();

    for (const enemy of this.enemies) {
      seg.closestPointToPoint(enemy.mesh.position, true, closest);
      const dist = closest.distanceTo(enemy.mesh.position);
      if (dist <= enemy.cfg.radius + 3.2) {
        hits.push({ enemy, point: closest.clone() });
      }
    }

    for (const h of hits) {
      this.damageEnemy(h.enemy, damage, h.point, colorHex);
      this.physics?.applyRadialImpulse(h.point, 20, 70);
    }
  }

  fireMissileSalvo(origin, forwardDir, count, colorHex, damage) {
    this.sound.playMissile();
    const sorted = [...this.enemies].sort(
      (a, b) => a.mesh.position.distanceToSquared(origin) - b.mesh.position.distanceToSquared(origin)
    );

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.missileGeo, this.sharedMissileMat);
      const spread = new THREE.Vector3(
        (i - (count - 1) / 2) * 1.4,
        0.8 + (i % 2) * 0.7,
        0
      );
      mesh.position.copy(origin).add(spread);
      const initDir = forwardDir
        .clone()
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.28, (Math.random() - 0.5) * 0.45))
        .normalize();
      mesh.lookAt(mesh.position.clone().add(initDir));
      this.group.add(mesh);

      this.playerProjectiles.push({
        kind: 'missile',
        mesh,
        vel: initDir.multiplyScalar(92),
        damage,
        colorHex,
        life: 0,
        maxLife: 3.4,
        target: sorted.length > 0 ? sorted[i % sorted.length] : null,
      });
    }
  }

  damageEnemy(enemy, amount, hitPoint, colorHex) {
    enemy.hp -= amount;
    enemy.hitFlash = 0.14;
    this.vfx.spawnSpark(hitPoint, colorHex, 6);
    this.sound.playHit();
  }

  update(dt, player, spireCenter, camera, callbacks) {
    // Update player projectiles
    for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
      const p = this.playerProjectiles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this._removeProj(this.playerProjectiles, i);
        continue;
      }

      if (p.kind === 'missile') {
        if (p.target && p.target.hp > 0) {
          const desired = p.target.mesh.position
            .clone()
            .sub(p.mesh.position)
            .normalize()
            .multiplyScalar(118);
          p.vel.lerp(desired, 1 - Math.exp(-5.5 * dt));
        }
        p.mesh.lookAt(p.mesh.position.clone().add(p.vel));
        if (Math.random() < 0.65) {
          this.vfx.spawnTrail(p.mesh.position, '#fbbf24', 0.24);
        }
      }

      p.mesh.position.addScaledVector(p.vel, dt);

      // Hit check against enemies
      let hit = false;
      for (const e of this.enemies) {
        const hitRadius = e.cfg.radius + (p.kind === 'missile' ? 1.8 : 1.15);
        if (p.mesh.position.distanceToSquared(e.mesh.position) <= hitRadius * hitRadius) {
          this.damageEnemy(e, p.damage, p.mesh.position.clone(), p.colorHex);
          if (p.kind === 'missile') {
            this.vfx.spawnExplosion(p.mesh.position, '#fbbf24', 0.65, 10);
            this.physics?.applyRadialImpulse(p.mesh.position, 16, 55);
          }
          hit = true;
          break;
        }
      }
      if (hit) {
        this._removeProj(this.playerProjectiles, i);
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        const isBig = e.type === 'gunship' || e.type === 'dreadnought';
        this.vfx.spawnExplosion(e.mesh.position, e.cfg.color, isBig ? 1.9 : 1.05, isBig ? 28 : 16);
        this.sound.playExplosion(isBig);
        this.physics?.spawnCrashingWreckage(e.mesh.position, e.vel, e.cfg.radius, e.cfg.color);
        this.physics?.applyRadialImpulse(e.mesh.position, 22, isBig ? 110 : 65);

        // Drop Energy / Armor repair orb
        if (Math.random() < (isBig ? 0.95 : 0.42)) {
          this._spawnPickup(e.mesh.position.clone());
        }

        callbacks.onEnemyKilled(e);
        this.group.remove(e.mesh);
        e.hullMat.dispose();
        e.mesh.traverse((child) => {
          if (child.isMesh && child.geometry !== this.boltGeo && child.geometry !== this.missileGeo) {
            child.geometry.dispose();
          }
        });
        this.enemies.splice(i, 1);
        continue;
      }

      // Flash feedback
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        e.hullMat.emissive.set('#ffffff');
        e.hullMat.emissiveIntensity = 0.95;
      } else {
        e.hullMat.emissive.set('#2a1d3d');
        e.hullMat.emissiveIntensity = 0.38;
      }

      // AI orbit & attack either Spire or Player at Sunset City rooftop/skyline elevation
      e.orbitAngle += dt * (e.type === 'interceptor' ? 0.85 : 0.42);
      const focusPos = e.targetMode === 'spire' ? spireCenter : player.position;
      const orbitDist = e.type === 'dreadnought' ? 56 : e.type === 'gunship' ? 42 : 32;
      const minAltitude = Math.max(4, spireCenter.y - 4);
      const desiredPos = new THREE.Vector3(
        focusPos.x + Math.cos(e.orbitAngle) * orbitDist,
        Math.max(minAltitude, focusPos.y + Math.sin(e.orbitAngle * 1.3) * 14 + (e.type === 'dreadnought' ? 18 : 4)),
        focusPos.z + Math.sin(e.orbitAngle) * orbitDist
      );

      const toDesired = desiredPos.sub(e.mesh.position);
      if (toDesired.lengthSq() > 4) {
        toDesired.normalize().multiplyScalar(e.cfg.speed);
        e.vel.lerp(toDesired, 1 - Math.exp(-2.6 * dt));
      }
      e.mesh.position.addScaledVector(e.vel, dt);
      e.mesh.lookAt(focusPos);

      // Update floating HP bar facing camera
      e.barBg.lookAt(camera.position);
      const hpRatio = Math.max(0.01, e.hp / e.maxHp);
      e.barFill.scale.x = hpRatio;
      e.barFill.position.x = -(1 - hpRatio) * (e.cfg.radius * 0.92);

      // Enemy firing
      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        e.fireTimer = e.cfg.fireInterval * (0.85 + Math.random() * 0.3);
        const targetPos =
          e.mesh.position.distanceTo(player.position) < 95 ? player.position : spireCenter;
        this._fireEnemyBolt(e, targetPos);
      }
    }

    // Update enemy projectiles
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this._removeProj(this.enemyProjectiles, i);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);

      // Hit player?
      const playerCenter = player.position.clone().add(new THREE.Vector3(0, 1.3, 0));
      if (p.mesh.position.distanceTo(playerCenter) < 2.2) {
        player.takeDamage(p.damage, p.vel.clone().normalize());
        this.vfx.spawnSpark(p.mesh.position, '#ff5252', 8);
        this._removeProj(this.enemyProjectiles, i);
        continue;
      }

      // Hit Spire core?
      if (p.mesh.position.distanceTo(spireCenter) < 12.5) {
        callbacks.onSpireHit(p.damage);
        this.vfx.spawnSpark(p.mesh.position, '#38bdf8', 6);
        this._removeProj(this.enemyProjectiles, i);
      }
    }

    // Update repair/energy pickups
    const playerCenter = player.position.clone().add(new THREE.Vector3(0, 1.3, 0));
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life += dt;
      pk.mesh.rotation.y += dt * 2.5;
      if (pk.life > 18) {
        this.group.remove(pk.mesh);
        this.pickups.splice(i, 1);
        continue;
      }
      const dist = pk.mesh.position.distanceTo(playerCenter);
      if (dist < 18) {
        // Magnetic pull toward flying Iron Man
        pk.mesh.position.lerp(playerCenter, 1 - Math.exp(-7 * dt));
      }
      if (dist < 3.4) {
        player.hp = Math.min(player.maxHp, player.hp + 18);
        player.energy = Math.min(player.maxEnergy, player.energy + 35);
        this.vfx.spawnRing(pk.mesh.position, '#34d399', 4, 0.25, camera.position);
        this.sound.playEquip();
        this.group.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  _fireEnemyBolt(enemy, targetPos) {
    const dir = targetPos
      .clone()
      .add(new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4))
      .sub(enemy.mesh.position)
      .normalize();

    const mat = this._getSharedMat(this._boltMats, enemy.cfg.color, () =>
      new THREE.MeshBasicMaterial({ color: enemy.cfg.color })
    );
    const mesh = new THREE.Mesh(this.boltGeo, mat);
    mesh.position.copy(enemy.mesh.position);
    mesh.scale.set(0.95, 0.95, 2.2);
    mesh.lookAt(mesh.position.clone().add(dir));
    this.group.add(mesh);

    this.enemyProjectiles.push({
      mesh,
      vel: dir.multiplyScalar(78),
      damage: enemy.cfg.damage,
      life: 0,
      maxLife: 3.4,
    });
  }

  _spawnPickup(pos) {
    const mesh = new THREE.Mesh(this.pickupGeo, this.sharedPickupMat);
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.pickups.push({ mesh, life: 0 });
  }

  _removeProj(list, index) {
    const item = list[index];
    this.group.remove(item.mesh);
    list.splice(index, 1);
  }

  clear() {
    for (const e of this.enemies) {
      this.group.remove(e.mesh);
      e.hullMat.dispose();
    }
    for (const p of this.playerProjectiles) this.group.remove(p.mesh);
    for (const p of this.enemyProjectiles) this.group.remove(p.mesh);
    for (const pk of this.pickups) this.group.remove(pk.mesh);
    this.enemies.length = 0;
    this.playerProjectiles.length = 0;
    this.enemyProjectiles.length = 0;
    this.pickups.length = 0;
  }
}
