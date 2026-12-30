import { blossoms, resolveBladeCut, returnBladeBolt } from './shogunBlade.js';
import { advanceThrow } from './enemyGrip.js';
import { advanceAirTarget } from './aerialCombo.js';
import * as THREE from 'three';

import { advancePowerEffects, modifyPowerDamage } from './powerCombat.js';
import { BotWrecks } from './botWrecks.js';
import { BotModels, poseBot } from './botRig.js';
import { PalmLaser } from './palmLaser.js';
import { hitTime } from './projectileCollision.js';

import { createObsidian, updateObsidian, stunObsidian } from './obsidian.js';
import { COMBAT, SWORD, OVERLOAD, ENEMY_TYPES, GUARD, METEOR, RIVAL } from './combatConfig.js';

export class CombatManager {
  constructor(scene, vfx, sound, physics = null, meteor = null, stage = null) {
    this.meteor = meteor;
    this.shockwave = null;
    this.scene = scene;
    this.vfx = vfx;
    this.sound = sound;
    this.physics = physics;
    this.destructibles = null;

    // Container keeps dynamic combat spawns out of scene.children
    this.group = new THREE.Group();
    this.group.name = 'CombatContainer';
    this.scene.add(this.group);

    this.enemies = [];
    this.rival = null;
    this.cinematics = null;
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pendingHits = [];
    this.pendingCuts = [];
    this.pickups = [];

    // Pooled projectile slots keep per-shot allocations & WebGL draw churn at zero
    this._playerCenter = new THREE.Vector3();
    this._boltPool = [];
    this.palmLaser = new PalmLaser(scene, vfx, stage);
    this._missilePool = [];
    this._enemyBoltPool = [];
    this._muzzle = new THREE.Vector3();

    this.missileGeo = new THREE.ConeGeometry(0.24, 1.1, 6);
    this.missileGeo.rotateX(Math.PI / 2);
    this.pickupGeo = new THREE.OctahedronGeometry(0.95, 0);
    this.warnGeo = new THREE.RingGeometry(0.45, 0.72, 16);

    // Shared materials prevent per-shot material allocation & WebGL program churn
    this.bots = new BotModels(stage?.quality);
    this.wrecks = new BotWrecks(this);
    this.sharedBarBgMat = new THREE.MeshBasicMaterial({ color: '#111827', side: THREE.DoubleSide });
    this.sharedMissileMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    this.sharedPickupMat = new THREE.MeshBasicMaterial({ color: '#34d399' });
    this.sharedWarnMat = new THREE.MeshBasicMaterial({
      color: '#ffedd5',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    this._barFillMats = new Map();
  }

  _acquireProjMesh(pool, geo, mat) {
    if (pool.length > 0) {
      const mesh = pool.pop();
      mesh.material = mat;
      mesh.visible = true;
      return mesh;
    }
    const mesh = new THREE.Mesh(geo, mat);
    this.group.add(mesh);
    return mesh;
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
    const bot = this.bots.create(typeKey, cfg);
    const hullMat = bot.armor.material;
    group.add(bot.group);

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

    // Attack warning telegraph reticle mounted forward of enemy nose/visor
    const warnMesh = new THREE.Mesh(this.warnGeo, this.sharedWarnMat);
    warnMesh.position.set(0, 0.2, cfg.radius + 0.9);
    warnMesh.visible = false;
    group.add(warnMesh);

    return { group, barBg, barFill, hullMat, warnMesh, bot };
  }

  spawnRival(player, fallback, hpMult = 1, practice = false) {
    if (this.rival) return this.rival;
    const origin = (player?.position ?? fallback).clone();
    origin.y += 2.5;
    const yaw = player?.yaw ?? 0;
    let pos;
    // Try the forward view first, then either side if a facade blocks it.
    for (const offset of [0, 0.85, -0.85, Math.PI]) {
      const angle = yaw + offset;
      const candidate = origin.clone().add(new THREE.Vector3(-30*Math.sin(angle), 6, -30*Math.cos(angle)));
      const clear = this.physics?.castCameraSphere(origin, candidate) ?? candidate;
      if (clear.distanceToSquared(candidate) < 0.01) {
        pos = candidate;
        break;
      }
    }
    if (!pos) pos = origin.clone().add(new THREE.Vector3(0, 18, 0));
    const rival = this.spawnEnemy('obsidian', pos, hpMult);
    rival.mesh.lookAt(origin);
    rival.practice = practice;
    return rival;
  }

  spawnEnemy(typeKey, pos, hpMult = 1) {
    if (typeKey === 'obsidian') {
      if (this.rival) return this.rival;
      this.rival = createObsidian(ENEMY_TYPES.obsidian, pos, hpMult);
      this.group.add(this.rival.mesh);
      this.enemies.push(this.rival);
      return this.rival;
    }
    const cfg = ENEMY_TYPES[typeKey];
    const { group, barBg, barFill, hullMat, warnMesh, bot } = this._buildEnemyMesh(typeKey);
    group.position.copy(pos);
    this.group.add(group);

    const maxHp = Math.round(cfg.hp * hpMult);
    this.enemies.push({
      type: typeKey,
      cfg,
      mesh: group,
      bot,
      barBg,
      barFill,
      hullMat,
      warnMesh,
      hp: maxHp,
      maxHp,
      vel: new THREE.Vector3(),
      stunTimer: 0,
      fireTimer: 0.8 + Math.random() * cfg.fireInterval,
      warningActive: false,
      warningTimer: 0,
      orbitAngle: Math.random() * Math.PI * 2,
      targetMode: Math.random() > 0.42 ? 'spire' : 'player',
      hitFlash: 0,
      hitRecoil: 0,
    });
  }

  fireRepulsor(origin, dir, colorHex, damage, chainBoost = false, palm = null) {
    // Only the simulation needs the old bolt's transform.
    const mesh = this._boltPool.pop() ?? new THREE.Object3D();
    mesh.position.copy(origin);
    const shot = {
      kind: 'repulsor',
      chainBoost,
      pool: this._boltPool,
      mesh,
      vel: dir.clone().multiplyScalar(215),
      damage,
      colorHex,
      life: 0,
      maxLife: 1.45,
      target: null,
    };
    this.playerProjectiles.push(shot);
    shot.laser = this.palmLaser.fire(shot, palm, this.physics);
    this.sound.playRepulsor();
  }

  fireOverload(origin, direction, color) {
    if (this.cinematics?.active || direction.lengthSq() < 1e-8) return 0;
    const dir = direction.clone().normalize();
    const surface = this.physics?.palmSurface?.(origin, dir, OVERLOAD.range);
    const range = Math.min(surface?.timeOfImpact ?? OVERLOAD.range, OVERLOAD.range);
    const end = origin.clone().addScaledVector(dir, range);
    this.sound.playOverloadRelease();
    this.vfx.spawnOverloadBeam(origin, end, color, OVERLOAD.radius);
    if (surface) this.vfx.spawnHeavyImpact(end, color, 1.1);

    let hits = 0;
    const offset = new THREE.Vector3();
    const impulse = dir.clone().multiplyScalar(38);
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      offset.subVectors(enemy.mesh.position, origin);
      const along = offset.dot(dir);
      if (along <= 0 || along > range) continue;
      const radius = OVERLOAD.radius + enemy.cfg.radius;
      if (offset.addScaledVector(dir, -along).lengthSq() > radius * radius) continue;
      // A wide beam can graze a target at a corner. Check its own sightline
      // too, so the outer band cannot reach through a neighbouring wall.
      const point = enemy.mesh.position.clone().sub(origin);
      const distance = point.length();
      point.divideScalar(distance);
      const cover = this.physics?.palmSurface?.(origin, point, distance);
      if (cover && cover.timeOfImpact < distance - enemy.cfg.radius) continue;
      point.multiplyScalar(Math.max(0, distance - enemy.cfg.radius)).add(origin);
      this.damageEnemy(enemy, OVERLOAD.damage, point, color, impulse, true, 'laser');
      hits++;
    }
    return hits;
  }

  fireUnibeam(origin, dir, colorHex, damage) {
    const range = 260;
    const end = origin.clone().addScaledVector(dir, range);
    this.vfx.spawnMuzzleFlash(origin, colorHex, 0.78);
    this.vfx.spawnRing(origin.clone().addScaledVector(dir, 1.5), colorHex, 3.1, 0.2, end);
    this.sound.playUnibeam();

    const hits = [];
    // Keep the full piercing ray for damage. Only draw as far as the last
    // impact, with a short visible pulse even when firing into open sky.
    let visualRange = 48;
    const seg = new THREE.Line3(origin, end);
    const closest = new THREE.Vector3();

    for (const enemy of this.enemies) {
      seg.closestPointToPoint(enemy.mesh.position, true, closest);
      const dist = closest.distanceTo(enemy.mesh.position);
      if (dist <= enemy.cfg.radius + 3.2) {
        visualRange = Math.max(visualRange, origin.distanceTo(closest) + enemy.cfg.radius);
        hits.push({ enemy, point: closest.clone() });
      }
    }

    const visualEnd = origin.clone().addScaledVector(dir, Math.min(range, visualRange));
    this.vfx.spawnBeam(origin, visualEnd, colorHex, 0.27, 0.19);
    for (const h of hits) {
      this.damageEnemy(h.enemy, damage, h.point, colorHex, dir.clone().multiplyScalar(26), true, 'laser');
      this.physics?.applyRadialImpulse(h.point, 20, 70);
      this.destructibles?.shatterAt?.(h.point, 14, dir, this.vfx, this.sound);
    }
    this.destructibles?.shatterAt?.(closest, 5, dir, this.vfx, this.sound, seg);
    return hits.length;
  }

  fireMissileSalvo(originOrList, forwardDir, count, colorHex, damage, explicitTargets = null, skyDome = false) {
    this.sound.playMissile();
    const origins = Array.isArray(originOrList) ? originOrList : [originOrList];
    const refOrigin = origins[0];
    const sorted =
      Array.isArray(explicitTargets) && explicitTargets.length > 0
        ? explicitTargets
        : [...this.enemies].sort(
            (a, b) => a.mesh.position.distanceToSquared(refOrigin) - b.mesh.position.distanceToSquared(refOrigin)
          );

    const total = skyDome && sorted.length > 0 ? Math.max(count, Math.min(12, sorted.length * 2)) : count;
    for (let i = 0; i < total; i++) {
      const podOrigin = origins[i % origins.length];
      const mesh = this._acquireProjMesh(this._missilePool, this.missileGeo, this.sharedMissileMat);
      mesh.scale.setScalar(skyDome ? 1.25 : 1);
      const spread = new THREE.Vector3(
        ((i % 2 === 0 ? -1 : 1) * (skyDome ? 0.55 : 0.28)) + (Math.random() - 0.5) * 0.4,
        (skyDome ? 0.58 : 0.22) + Math.floor(i / 2) * 0.22,
        0
      );
      mesh.position.copy(podOrigin).add(spread);
      const delay = skyDome ? i * 0.026 : 0;
      mesh.visible = delay === 0;
      if (mesh.visible) this.vfx.effects?.ignition?.(mesh.position);
      const initDir = forwardDir
        .clone()
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * (skyDome ? 1.35 : 0.45),
            skyDome ? 1.25 + (i % 3) * 0.25 : 0.34,
            (Math.random() - 0.5) * (skyDome ? 1.35 : 0.45)
          )
        )
        .normalize();
      mesh.lookAt(mesh.position.clone().add(initDir));
      (mesh.userData.trailStart ??= new THREE.Vector3()).copy(mesh.position);

      this.playerProjectiles.push({
        kind: 'missile',
        skyDome,
        pool: this._missilePool,
        mesh,
        vel: initDir.multiplyScalar(skyDome ? 78 : 92),
        damage: skyDome ? Math.round(damage * COMBAT.skyDomeMultiplier) : damage,
        colorHex,
        life: 0,
        maxLife: skyDome ? 4.4 : 3.4,
        delay, pod: i % origins.length, trailTimer: 0,
        staggerDelay: skyDome ? 0.16 + (i % 3) * 0.035 : 0,
        target: sorted.length > 0 ? sorted[i % sorted.length] : null,
      });
    }
  }

  performMeleeStrike(origin, forwardDir, range, radius, damage, knockbackImpulse, colorHex, camera = null, cut = null) {
    const stance = cut && SWORD[cut.stance];
    if (stance) {
      range *= stance.reach;
      radius *= stance.width;
    }
    const center = origin.clone().addScaledVector(forwardDir, range * 0.55);
    const lane = stance && new THREE.Line3(origin, center);
    let hitCount = 0;
    let killedCount = 0;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const contact = lane ? lane.closestPointToPoint(e.mesh.position, true, new THREE.Vector3()) : center;
      const dist = e.mesh.position.distanceTo(contact);
      if (dist <= e.cfg.radius + radius) {
        const hitPt = e.mesh.position.clone().lerp(contact, 0.35);
        const knockDir = e.mesh.position.clone().sub(origin).normalize();
        const impulse = knockDir.multiplyScalar(knockbackImpulse).add(new THREE.Vector3(0, 6, 0));
        if (stance) {
          const dir = e.mesh.position.clone().sub(origin);
          const distance = dir.length();
          if (dir.dot(forwardDir) < 0 || this.physics?.palmSurface?.(origin, dir.normalize(), distance)) continue;
          const mark = { enemy: e, cut, damage, color: colorHex, impulse, point: hitPt.sub(e.mesh.position) };
          if (stance.delayed && !cut.sheathed) {
            this.pendingCuts.push(mark);
            this.vfx.spawnSpark(e.mesh.position, colorHex, 4);
          } else resolveBladeCut(this, mark);
          hitCount++;
          if (e.hp <= 0) killedCount++;
          continue;
        }
        this.damageEnemy(e, damage, hitPt, colorHex, impulse, true, 'punch');
        // damageEnemy already emits the contact flash, smoke and shards.
        this.vfx.onStreetIncident?.(hitPt, 1.15, false);
        this.vfx.effects?.melee?.(hitPt, colorHex);
        hitCount += 1;
        if (e.hp <= 0) killedCount += 1;
      }
    }
    return { hitCount, killedCount };
  }

  startShockwave(origin, color) {
    this.shockwave = { origin, color, elapsed: 0, hit: new Set() };
    const center = origin.clone();
    center.y += 0.22;
    this.vfx.spawnRing(center, color, METEOR.radius, METEOR.waveTime, null, true);
    this.vfx.spawnGroundCracks(origin, 10, color, 3.4);
  }

  _advanceShockwave(dt) {
    const wave = this.shockwave;
    wave.elapsed += dt;
    const radius = METEOR.radius * Math.min(1, wave.elapsed / METEOR.waveTime);
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0 || wave.hit.has(enemy)) continue;
      const position = enemy.mesh.position;
      if (position.distanceToSquared(wave.origin) > (radius + enemy.cfg.radius) ** 2) continue;
      wave.hit.add(enemy);
      const impulse = position.clone().sub(wave.origin).normalize().multiplyScalar(52);
      impulse.y += 14;
      this.damageEnemy(enemy, METEOR.damage, position, wave.color, impulse, false);
    }
    if (wave.elapsed >= METEOR.waveTime) this.shockwave = null;
  }

  damageEnemy(enemy, amount, hitPoint, colorHex, knockVel = null, earnsCharge = true, attack = 'blast') {
    if (this.cinematics?.active || enemy.hp <= 0 || amount <= 0) return;
    amount = modifyPowerDamage(this, enemy, amount, attack);
    if (earnsCharge) this.meteor?.gain(METEOR.perHit);
    if (enemy.brain?.state === 'block') {
      amount *= 1 - RIVAL.blockedFraction;
      this.vfx.spawnSpark(hitPoint, '#a9bcff', 6);
    }
    enemy.hp -= amount;
    if (enemy.hp <= 0 && enemy.bot) {
      enemy.finalHit = { attack, point: hitPoint.clone(), impulse: knockVel?.clone() };
    }
    enemy.hitFlash = 0.16;
    enemy.hitRecoil = 1.0;
    if (knockVel && !enemy.brain) {
      enemy.vel.addScaledVector(knockVel, enemy.type === 'dreadnought' ? 0.25 : 0.75);
    }
    this.vfx.spawnHeavyImpact(hitPoint, colorHex, 0.85);
    this.sound.playHit();
  }

  update(dt, player, spireCenter, camera, callbacks) {
    if (this.cinematics?.active) return;
    // A Moon cut follows the target, not a saved world position or timeout.
    let cutLanded = false;
    for (let i = this.pendingCuts.length - 1; i >= 0; i--) {
      const mark = this.pendingCuts[i];
      if (!mark.cut.sheathed && mark.enemy.hp > 0 && player.hp > 0) continue;
      this.pendingCuts.splice(i, 1);
      if (player.hp > 0 && mark.enemy.hp > 0 && this.enemies.includes(mark.enemy)) {
        resolveBladeCut(this, mark);
        if (!cutLanded) {
          player.triggerCameraShake(0.3, mark.impulse);
          cutLanded = true;
        }
        this.vfx.spawnAnamorphicFlare(mark.enemy.mesh.position, mark.color, 4.2, 0.13);
      }
    }
    for (const e of this.enemies) {
      if (e.hp > 0 && (e.solarTicks || e.frozen || e.roarTime)) advancePowerEffects(this, e, dt);
    }
    if (this.shockwave) this._advanceShockwave(dt);
    // Update player projectiles
    for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
      const p = this.playerProjectiles[i];
      let step = dt;
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.delay > 0) continue;
        step = -p.delay;
        const origin = player.getMissilePodWorldPositions?.()[p.pod];
        if (origin) p.mesh.position.copy(origin);
        p.mesh.userData.trailStart.copy(p.mesh.position);
        p.mesh.visible = true;
        this.vfx.effects?.ignition?.(p.mesh.position);
      }
      p.life += step;
      if (p.life >= p.maxLife) {
        this._removeProj(this.playerProjectiles, i);
        continue;
      }

      if (p.kind === 'missile') {
        if (p.life >= (p.staggerDelay || 0)) {
          if ((!p.target || p.target.hp <= 0) && this.enemies.length > 0) {
            // Re-acquire nearest living target so staggered Sky-Dome missiles don't fly blind if primary target drops
            let best = null;
            let bestDist = Infinity;
            for (const cand of this.enemies) {
              if (cand.hp <= 0) continue;
              const dSq = cand.mesh.position.distanceToSquared(p.mesh.position);
              if (dSq < bestDist) {
                bestDist = dSq;
                best = cand;
              }
            }
            p.target = best;
          }
          if (p.target && p.target.hp > 0) {
            const desired = p.target.mesh.position
              .clone()
              .sub(p.mesh.position)
              .normalize()
              .multiplyScalar(p.skyDome ? 136 : 118);
            p.vel.lerp(desired, 1 - Math.exp(-(p.skyDome ? 8.2 : 5.5) * step));
          }
        }
        p.mesh.lookAt(p.mesh.position.clone().add(p.vel));
        p.trailTimer -= step;
      }

      let target = null;
      let first = Infinity;
      const missile = p.kind === 'missile';
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        const radius = enemy.cfg.radius + (missile ? 1.8 : 1.15);
        const time = hitTime(p.mesh.position, p.vel, step, enemy.mesh.position, radius);
        if (time < first) {
          first = time;
          target = enemy;
        }
      }
      p.mesh.position.addScaledVector(p.vel, Math.min(step, first));
      if (missile) this.vfx.effects?.missile?.(p, target);
      else this.palmLaser.advance(p, target);
      if (!target) continue;
      const push = p.vel.clone().normalize().multiplyScalar(missile ? 18 : 7);
      this.damageEnemy(target, p.damage, p.mesh.position.clone(), p.colorHex, push, true, missile ? 'missile' : 'laser');
      if (p.chainBoost) callbacks.onBoostHit?.(p.colorHex);
      if (missile) {
        this.vfx.spawnMissileImpact(p.mesh.position, p.skyDome ? p.colorHex || '#5ce1ff' : '#fbbf24', p.skyDome ? 0.95 : 0.72);
        if (p.skyDome) {
          this.vfx.spawnAnamorphicFlare(p.mesh.position, p.colorHex || '#5ce1ff', 10.5, 0.22, camera?.position || null);
        }
        this.physics?.applyRadialImpulse(p.mesh.position, 16, 55);
        this.destructibles?.shatterAt?.(p.mesh.position, p.skyDome ? 12 : 8, push, this.vfx, this.sound);
      }
      this._removeProj(this.playerProjectiles, i);
    }

    // Resolve thrown-body contacts before either bot can be scored or removed.
    for (const bot of this.enemies) {
      if (bot.thrown) advanceThrow(this, bot, dt);
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        // Hold the original rig until the last shot ends. The normal death path
        // owns score, loot and disposal, including after an Enter skip.
        if (this.cinematics && e === this.rival && !e.finished && player.hp > 0 && !player.isDying) continue;
        const isBig = e === this.rival || e.type === 'gunship' || e.type === 'dreadnought';
        if (e.bot && this.vfx.effects?.emit) {
          this.wrecks.start(e, camera);
          this.vfx.onStreetIncident?.(e.mesh.position, isBig ? 1.9 : 1.05, true);
        } else {
          this.vfx.spawnExplosion(e.mesh.position, e.cfg.color, isBig ? 1.9 : 1.05, isBig ? 28 : 16);
          this.vfx.spawnDebrisBreakup(
            e.mesh.position,
            e.cfg.bodyColor,
            '#9aaec7',
            isBig ? 14 : 7,
            e.vel
          );
          this.sound.playExplosion(isBig);
          this.physics?.spawnCrashingWreckage(e.mesh.position, e.vel, e.cfg.radius, e.cfg.color);
        }
        this.physics?.applyRadialImpulse(e.mesh.position, 22, isBig ? 110 : 65);
        callbacks.onEnemyBroken?.(e, isBig);

        // Drop Energy / Armor repair orb
        if (!e.practice && Math.random() < (isBig ? 0.95 : 0.42)) {
          this._spawnPickup(e.mesh.position.clone());
        }

        if (!e.practice) callbacks.onEnemyKilled(e);
        this._disposeEnemy(e);
        this.enemies.splice(i, 1);
        continue;
      }

      if (e === this.rival) {
        updateObsidian(this, e, player, dt);
        continue;
      }

      if (e.grippedBy || e.thrown) {
        if (e.grippedBy) {
          e.mesh.lookAt(player.position);
          e.mesh.rotateZ(-0.35 - 0.21 * Math.sin(e.grippedBy.age * 8));
        }
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.hitRecoil = Math.max(0, e.hitRecoil - dt * 5);
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.hullMat.emissive.set(e.thrown?.color ?? player.armor.colors.glow);
        e.hullMat.emissiveIntensity = 0.085 + 0.042 * Math.sin(e.bot.age * 20);
        this._updateHealthBar(e, camera);
        poseBot(e, dt, camera);
        continue;
      }

      if (advanceAirTarget(e, dt)) {
        e.mesh.lookAt(player.position);
        e.mesh.rotateX(e.vel.y > 0 ? -0.46 : 0.36);
        e.hitRecoil = Math.max(0, e.hitRecoil - dt * 5);
        e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.hullMat.emissive.set('#76e5ff');
        e.hullMat.emissiveIntensity = 0.42 + e.hitFlash * 8;
        this._updateHealthBar(e, camera);
        poseBot(e, dt, camera);
        continue;
      }

      if (e.stunTimer > 0) {
        this._updateHealthBar(e, camera);
        poseBot(e, dt, camera);
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.hullMat.emissive.set('#46dcff');
        e.hullMat.emissiveIntensity = 0.75 + 0.35 * Math.cos(e.stunTimer * 20);
        continue;
      }

      // Flash & warning telegraph feedback
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        e.hullMat.emissive.set('#ffffff');
        e.hullMat.emissiveIntensity = 0.35 + 2.25 * Math.max(0, e.hitFlash / 0.16) ** 2;
      } else if (e.warningActive) {
        const pulse = 0.5 + 0.5 * Math.sin(e.warningTimer * 38);
        e.hullMat.emissive.set('#ff5522');
        e.hullMat.emissiveIntensity = 0.45 + pulse * 0.65;
      } else {
        e.hullMat.emissive.set('#2a1d3d');
        e.hullMat.emissiveIntensity = 0.38;
      }

      // AI orbit & attack either Spire or Player at Sunset City rooftop/skyline elevation
      e.orbitAngle += dt * (e.type === 'interceptor' ? 0.85 : 0.42);
      const focusPos = e.targetMode === 'spire' || player.powers?.cloak ? spireCenter : player.position;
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

      if (e.hitRecoil > 0) {
        e.hitRecoil = Math.max(0, e.hitRecoil - dt * 5);
        e.mesh.rotateX(-e.hitRecoil * 0.32);
        e.mesh.rotateZ(0.28 * e.hitRecoil * Math.sin((1 - e.hitRecoil) * 8));
      }

      this._updateHealthBar(e, camera);

      // Enemy attack warning telegraph -> fire
      if (e.warningActive) {
        e.warningTimer -= dt;
        const warnScale = 0.8 + (1 - Math.max(0, e.warningTimer) / 0.5) * 1.4;
        e.warnMesh.visible = true;
        e.warnMesh.scale.setScalar(warnScale);
        e.warnMesh.rotation.z += dt * 9;
        if (e.warningTimer <= 0) {
          e.warningActive = false;
          e.warnMesh.visible = false;
          e.fireTimer = e.cfg.fireInterval * (0.85 + Math.random() * 0.3);
          const targetPos =
            !player.powers?.cloak && e.mesh.position.distanceTo(player.position) < 95 ? player.position : spireCenter;
          this._fireEnemyBolt(e, targetPos);
          e.bot.kick = 1;
        }
      } else {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.warningActive = true;
          e.warningTimer = e.type === 'gunship' || e.type === 'dreadnought' ? 0.55 : 0.42;
        }
      }
      poseBot(e, dt, camera);
    }

    // Update enemy projectiles
    const playerCenter = this._playerCenter.copy(player.position);
    playerCenter.y += 1.3;
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this._removeProj(this.enemyProjectiles, i);
        continue;
      }
      const playerTime = player.powers?.cloak ? Infinity : hitTime(p.mesh.position, p.vel, dt, playerCenter, 2.2);
      const coreTime = p.source?.practice ? Infinity : hitTime(p.mesh.position, p.vel, dt, spireCenter, 12.5);
      p.mesh.position.addScaledVector(p.vel, Math.min(dt, playerTime, coreTime));
      if (playerTime <= dt && playerTime <= coreTime) {
        p.contactTime = playerTime;
        this.pendingHits.push(p);
        this._removeProj(this.enemyProjectiles, i);
        continue;
      }

      // Hit Spire core?
      if (coreTime <= dt) {
        callbacks.onSpireHit(p.damage);
        this.vfx.spawnSpark(p.mesh.position, '#38bdf8', 6);
        this._removeProj(this.enemyProjectiles, i);
      }
    }

    // The first actual contact consumes a parry, regardless of projectile array order.
    if (this.pendingHits.length > 1) this.pendingHits.sort((a, b) => a.contactTime - b.contactTime);
    for (const shot of this.pendingHits) {
      if (shot.point && shot.source.stunTimer > 0) continue;
      const outcome = this.resolveEnemyHit(
        player, shot.source, shot.damage, shot.point ?? shot.mesh.position, shot.vel, shot.contactTime, shot.attack
      );
      if (outcome === 'parry' && player.sword?.active && !shot.point && shot.mesh) {
        returnBladeBolt(this, shot);
      }
      if (shot.attack === 'dash' && outcome !== 'clash') this.sound.playMelee(true);
    }
    this.pendingHits.length = 0;
    player.guard?.advance(dt);

    // Update repair/energy pickups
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
      if (dist < 3.4 && player.hp > 0 && !player.isDying) {
        player.hp = Math.min(player.maxHp, player.hp + 18);
        player.energy = Math.min(player.maxEnergy, player.energy + 35);
        this.vfx.spawnRing(pk.mesh.position, '#34d399', 4, 0.25, camera.position);
        this.sound.playEquip();
        this.group.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }
    this.palmLaser.update(dt);
    this.wrecks.update(dt, player, camera);
  }

  resolveEnemyHit(player, source, damage, point, direction, contactTime = 0, attack = null) {
    if (this.cinematics?.active) return 'paused';
    const glow = player.armor?.colors?.glow || '#5ce1ff';
    if (player.powers?.cloak > 0) return 'cloaked';
    if (player.dodgeInvulnTimer > 0) {
      this.vfx.spawnSpark(point, glow, 5);
      return 'dodge';
    }
    const outcome = player.guard?.intercept(player, damage, contactTime) ?? 'hit';
    if (outcome === 'parry') {
      if (player.sword?.active) blossoms(this.vfx.effects, point);
      player.meteor?.gain(METEOR.perParry);
      if (source?.hp > 0) {
        source.stunTimer = GUARD.stunDuration;
        source.vel.set(0, 0, 0);
        source.warningActive = false;
        source.warningTimer = 0;
        source.warnMesh.visible = false;
        // A new telegraph must play before the next attack.
        if (source.brain) stunObsidian(source);
        else source.fireTimer = source.cfg.fireInterval;
        this.vfx.spawnSpark(source.mesh.position, '#79efff', 9);
      }
      this.vfx.effects?.burst?.(point, '#fff1ab', 18, 15);
      this.vfx.spawnRing(point, glow, 3.4, 0.21, player.position);
    } else if (outcome === 'block') {
      this.vfx.effects?.burst?.(point, glow, 7, 8);
    } else if (this.cinematics && attack === 'dash' && source === this.rival &&
               !source.clashed && !player.meteor?.phase && !player.aerialSlamActive &&
               player.hp > 0 && !player.isDying) {
      source.clashPending = true;
      return 'clash';
    } else {
      player.takeDamage(damage, direction.clone().normalize());
      this.vfx.spawnSpark(point, '#ff5252', 8);
    }
    return outcome;
  }

  _updateHealthBar(e, camera) {
    // Update floating HP bar facing camera
    e.barBg.lookAt(camera.position);
    const hpRatio = Math.max(0.01, e.hp / e.maxHp);
    e.barFill.scale.x = hpRatio;
    e.barFill.position.x = -(1 - hpRatio) * (e.cfg.radius * 0.92);
  }

  _fireEnemyBolt(enemy, targetPos, origin = enemy.mesh.position) {
    const dir = enemy.brain ? targetPos.clone().sub(origin).normalize() : targetPos
      .clone()
      .add(new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4))
      .sub(enemy.mesh.position)
      .normalize();

    // Preserve the swept projectile transform. CombatBatch draws its light.
    const mesh = this._enemyBoltPool.pop() ?? new THREE.Object3D();
    mesh.position.copy(origin);
    // Obsidian already flashes at its animated hand. Ordinary bots fire
    // from their center, so put just the flash on the near hull surface.
    if (!enemy.brain) {
      this._muzzle.copy(origin).addScaledVector(dir, enemy.cfg.radius);
      this.vfx.spawnMuzzleFlash?.(this._muzzle, enemy.cfg.color, 0.82);
    }

    const speed = enemy.brain ? RIVAL.blast.speed : 78;
    let maxLife = 3.4;
    if (enemy.brain && this.physics) {
      const end = origin.clone().addScaledVector(dir, speed * maxLife);
      const stop = this.physics.castCameraSphere(origin, end);
      maxLife = origin.distanceTo(stop) / speed;
    }
    this.enemyProjectiles.push({
      pool: this._enemyBoltPool,
      mesh,
      vel: dir.multiplyScalar(speed),
      source: enemy,
      damage: enemy.cfg.damage,
      life: 0,
      maxLife,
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
    item.mesh.visible = false;
    if (item.pool) item.pool.push(item.mesh);
    else this.group.remove(item.mesh);
    list.splice(index, 1);
  }

  _disposeEnemy(enemy) {
    enemy.grippedBy?.drop();
    enemy.thrown = null;
    this.group.remove(enemy.mesh);
    if (enemy === this.rival) {
      enemy.rig.light.dispose();
      enemy.warnMesh.material.dispose();
      this.rival = null;
    }
    enemy.hullMat.dispose();
    if (enemy.bot) {
      enemy.bot.skeleton.dispose();
      enemy.bot.lights.material.dispose();
      enemy.barBg.geometry.dispose();
      enemy.barFill.geometry.dispose();
      return;
    }
    // Mirrored parts share geometry. Warning rings belong to the manager.
    const owned = new Set();
    enemy.mesh.traverse((part) => {
      if (part.isMesh && part.geometry !== this.warnGeo) owned.add(part.geometry);
    });
    for (const geometry of owned) geometry.dispose();
  }

  clear() {
    this.cloakOwner = null;
    this.pendingCuts.length = 0;
    this.cinematics?.cancel();
    this.palmLaser.clear();
    this.shockwave = null;
    for (const enemy of this.enemies) this._disposeEnemy(enemy);
    this.wrecks.clear();
    this.bots.clear();
    for (const p of this.playerProjectiles) {
      p.mesh.visible = false;
      if (p.pool) p.pool.push(p.mesh);
    }
    for (const p of this.enemyProjectiles) {
      p.mesh.visible = false;
      if (p.pool) p.pool.push(p.mesh);
    }
    for (const pk of this.pickups) this.group.remove(pk.mesh);
    this.enemies.length = 0;
    this.playerProjectiles.length = 0;
    this.enemyProjectiles.length = 0;
    this.pickups.length = 0;
  }
}
