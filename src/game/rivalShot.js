import { createPulse } from './finishEffects.js';
import { botFrame } from './botFinisher.js';
import * as THREE from 'three';
import { SCENES } from './combatConfig.js';

const { smoothstep, lerp } = THREE.MathUtils;

// A single draw of animated impact streaks, independent of gameplay's VFX clock.
function streaks() {
  const points = [];
  for (let i = 0; i < 36; i++) {
    const a = i * 2.4;
    const r = 0.45 + ((i * 17) % 23) / 25;
    const x = Math.sin(a) * r,
      y = Math.cos(a) * r,
      z = Math.sin(i * 13.4) * 0.66;
    points.push(x * 0.38, y * 0.38, z * 0.38, x, y, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      color: '#ffdd8e',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

export class RivalShot {
  constructor(kind, player, enemy, camera, combat, drop = 0) {
    this.kind = kind;
    this.drop = drop;
    this.player = player;
    this.enemy = enemy;
    this.camera = camera;
    this.combat = combat;
    this.restoreList = [];
    this.center = enemy.mesh.position.clone();
    this.forward = new THREE.Vector3().subVectors(player.position, this.center);
    this.forward.y = 0;
    if (this.forward.lengthSq() < 0.001) this.forward.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
    this.forward.normalize();
    this.right = new THREE.Vector3(this.forward.z, 0, -this.forward.x);
    this.yaw = Math.atan2(this.forward.x, this.forward.z);
    this.focus = new THREE.Vector3();
    this.eye = new THREE.Vector3();
    this.contact = new THREE.Vector3();
    this.hand = new THREE.Vector3();
    this.fov = camera.fov;
    this.emission = enemy.hullMat.emissive.clone();
    this.intensity = enemy.hullMat.emissiveIntensity;
    const r = enemy.rig,
      p = player.parts;
    const hidden = enemy.bot ? [
      p.armL.palmFlame, p.armR.palmFlame, p.legL.bootFlame, p.legR.bootFlame,
      p.armL.palmOrb, p.armR.palmOrb, p.legL.bootOrb, p.legR.bootOrb, p.dashAura, p.orbitalRingGroup,
    ] : [];
    const nodes = [
      ...hidden,
      p.armR.katana, player.katanaRig?.saya, player.weapons?.group,
      camera,
      enemy.mesh,
      ...(enemy.bot ? [enemy.barBg, enemy.warnMesh, ...Object.values(enemy.bot.parts)] :
        [r.torso, ...r.arms, ...r.legs.map(x => x.jet), r.guide, r.warnMesh]),
      player.rig,
      p.pelvisPivot,
      p.spinePivot,
      p.chest,
      p.head,
      p.armL.shoulder,
      p.armL.elbow,
      p.armR.shoulder,
      p.armR.elbow,
      p.armR.hand,
      p.legL.leg,
      p.legR.leg,
      p.legL.knee,
      p.legR.knee,
      p.armL.blade,
      p.armR.blade,
      combat.vfx.group,
    ];
    for (const node of nodes) {
      if (!node) continue;
      this.restoreList.push({
        node,
        position: node.position.clone(),
        rotation: node.rotation.clone(),
        scale: node.scale.clone(),
        visible: node.visible,
      });
    }
    if (p.armR.katana) p.armR.katana.visible = false;
    if (player.katanaRig) player.katanaRig.saya.visible = false;
    if (player.weapons?.group) player.weapons.group.visible = false;
    if (enemy.bot) {
      for (const fx of hidden) if (fx) fx.visible = false;
      p.pelvisPivot.position.y = 1.02;
      this.pulse = createPulse(this);
      enemy.warnMesh.visible = enemy.barBg.visible = false;
    } else {
      r.guide.visible = r.warnMesh.visible = false;
      r.torso.position.y = 0;
    }
    combat.vfx.group.visible = false;
    enemy.mesh.rotation.set(0, this.yaw, 0);
    if (kind !== 'entrance') {
      // Stage only the visual rig. Never move the player's Rapier body.
      player.rig.rotation.set(0, this.yaw + Math.PI, 0);
      for (const bone of [p.pelvisPivot, p.spinePivot, p.chest, p.head, p.armR.hand])
        bone.rotation.set(0, 0, 0);
      for (const arm of [p.armL, p.armR]) if (arm.blade) arm.blade.visible = false;
      p.armL.shoulder.rotation.set(-0.6, 0, -0.22);
      p.armL.elbow.rotation.x = -1.36;
      p.legL.leg.rotation.x = -0.66;
      p.legR.leg.rotation.x = 0.35;
      p.legL.knee.rotation.x = 1.1;
      p.legR.knee.rotation.x = 0.44;
      this.burst = streaks();
      combat.group.add(this.burst);
    }
  }

  restore(keepWreckPose = false) {
    for (const { node, position, rotation, scale, visible } of this.restoreList) {
      // A completed finisher hands the last pose to BotWrecks. Interruptions restore everything.
      if (keepWreckPose && (node === this.enemy.mesh || this.enemy.bot.skeleton.bones.includes(node))) continue;
      node.position.copy(position);
      node.rotation.copy(rotation);
      node.scale.copy(scale);
      node.visible = visible;
    }
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.enemy.hullMat.emissive.copy(this.emission);
    this.enemy.hullMat.emissiveIntensity = this.intensity;
    for (const effect of [this.burst, this.pulse, this.trails?.mesh]) {
      if (!effect) continue;
      effect.removeFromParent();
      effect.geometry.dispose();
      effect.material.dispose();
    }
  }

  frame(time, result, taps) {
    if (this.enemy.bot) botFrame(this, time);
    else if (this.kind === 'entrance') this.entrance(time);
    else this.duel(time, result, taps);
    // Clip the camera boom against the same city colliders as normal play.
    this.eye.y = Math.max(0.6, this.eye.y);
    const physics = this.combat.physics;
    let safe = physics?.castCameraSphere(this.focus, this.eye) ?? this.eye;
    if (physics && safe.distanceToSquared(this.focus) < 5) {
      // A wall behind the lens can put the camera inside a fighter.
      const alternate = this.eye;
      alternate.x = 2 * this.focus.x - alternate.x;
      alternate.z = 2 * this.focus.z - alternate.z;
      const other = physics.castCameraSphere(this.focus, alternate);
      if (other.distanceToSquared(this.focus) > safe.distanceToSquared(this.focus)) safe = other;
    }
    this.camera.position.copy(safe);
    this.camera.lookAt(this.focus);
    this.camera.updateProjectionMatrix();
  }

  entrance(t) {
    const { mesh, rig, hullMat } = this.enemy;
    const u = t / SCENES.entrance;
    const brake = smoothstep(t, 0.1, 1.4);
    mesh.position.copy(this.center);
    mesh.position.y += 5 * (1 - brake) + 0.16 * Math.sin(t * 4);
    rig.torso.rotation.set(0.62 * (1 - brake), -0.23 * (1 - u), 0);
    for (let i = 0; i < 2; i++) {
      rig.arms[i].rotation.set(
        0.4 - brake * 0.65,
        0,
        (i * 2 - 1) * (0.17 + 0.55 * Math.sin(brake * Math.PI)),
      );
      rig.legs[i].jet.scale.y = 2.8 - brake * 1.9;
    }
    hullMat.emissive.set('#ff1038');
    hullMat.emissiveIntensity = 0.05 + 0.4 * Math.sin(brake * Math.PI);
    this.focus.copy(mesh.position);
    this.focus.y += 0.3 + u * 0.44;
    const angle = lerp(-0.96, 0.26, smoothstep(u, 0, 1));
    const range = lerp(8.2, 4.9, brake);
    this.eye
      .copy(this.focus)
      .addScaledVector(this.right, range * Math.sin(angle))
      .addScaledVector(this.forward, range * Math.cos(angle));
    this.eye.y -= 1.85 - u;
    this.camera.fov = lerp(46, 36, u);
  }

  duel(t, result, taps) {
    const clash = this.kind === 'clash';
    const { mesh, rig, hullMat } = this.enemy;
    const p = this.player.parts;
    const strikeTime = clash ? SCENES.tapStart : 1.48;
    const wind = smoothstep(t, 0.04, strikeTime * 0.65);
    const strike = smoothstep(t, strikeTime * 0.65, strikeTime);
    // Hold the final strike in slow motion before the suit breaks apart.
    const release = clash
      ? smoothstep(t, SCENES.tapEnd, SCENES.tapEnd + 0.78)
      : 0.19 * smoothstep(t, strikeTime, 3.14) + 0.81 * smoothstep(t, 3.14, 4.2);
    const lost = result === 'rival';
    const recoil = lost ? 0 : release;
    const struggle = clash && !result && t >= strikeTime ? Math.sin(t * 37) * 0.025 : 0;
    const shift = clash ? (0.5 - taps / SCENES.tapsToWin) * 0.26 * strike : 0;
    mesh.position.copy(this.center).addScaledVector(this.forward, shift - 2.4 * recoil);
    mesh.position.y += recoil * 0.55;
    rig.torso.rotation.set(-0.64 * recoil, 0.24 * recoil, struggle + 0.2 * recoil);
    rig.arms[0].rotation.set(
      clash ? lerp(0.42, -1.55, strike) : 0.25 + 0.8 * recoil,
      0,
      clash ? 0.31 : -0.32,
    );
    rig.arms[1].rotation.set(-0.46 + recoil, 0, 0.38 + recoil * 0.54);
    hullMat.emissive.set(clash ? '#ff1439' : '#ffd1a1');
    hullMat.emissiveIntensity =
      0.08 + 0.68 * strike * (1 - release) * (0.6 + 0.4 * Math.cos((t - strikeTime) * 12));
    // Match the actual palm of each customized suit to the knuckles or chest.
    if (clash) rig.arms[0].localToWorld(this.contact.set(0, -1.63, 0.07));
    else rig.torso.localToWorld(this.contact.set(0, 0.35, 0.75));
    p.spinePivot.rotation.set(
      0.15 + struggle - (lost ? 0.48 * release : 0),
      0.42 * wind - 0.66 * strike,
      0,
    );
    p.armR.shoulder.rotation.set(0.56 * wind - 2.28 * strike, 0, 0.06);
    p.armR.elbow.rotation.x = -1.4 * (1 - strike);
    p.armL.shoulder.rotation.x = -0.6 + strike * 1.02;
    const hero = this.player.rig;
    hero.position.set(0, 0, 0);
    p.armR.palmGlow.getWorldPosition(this.hand);
    hero.position
      .subVectors(this.contact, this.hand)
      .addScaledVector(this.forward, (1 - strike) * (clash ? 2.5 : 4.7) + release * (lost ? 3.4 : 2.6));
    hero.position.y += 1.65 * (1 - strike) - recoil * 0.45;
    this.burst.visible = t >= strikeTime && release < 0.93;
    if (this.burst.visible) {
      if (!this.hit) {
        this.hit = true;
        this.combat.sound.playMelee(true);
      }
      this.burst.position.copy(this.contact);
      this.burst.scale.setScalar(
        clash ? 0.48 + 0.18 * Math.cos(t * 23) + release * 2 : 0.65 + release * 3,
      );
      this.burst.rotation.y = t * (clash ? 3 : 0.54);
      this.burst.material.opacity = 1 - release;
    }
    this.focus.copy(this.contact).addScaledVector(this.forward, release * 1.1);
    if (clash) this.focus.y = Math.max(this.focus.y, this.center.y + 0.5);
    const orbit = clash ? 0.3 * Math.sin(t * 1.6) : lerp(-0.92, 0.95, smoothstep(t, 0, 4.2));
    const range = clash ? 5.6 - strike * 1.7 + release * 3.5 : 8.4 - 4.6 * strike + release * 4;
    this.eye
      .copy(this.focus)
      .addScaledVector(this.right, -range * Math.cos(orbit))
      .addScaledVector(this.forward, range * Math.sin(orbit));
    this.eye.y += clash ? 0.22 : 1.4 * Math.cos(t * 1.1);
    this.camera.fov = clash ? 47 : 43;
  }
}
