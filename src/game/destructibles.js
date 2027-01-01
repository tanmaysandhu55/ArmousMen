import { directory, plazaBeacon } from '../arcCity/wayfinding.js';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const ADDITIVE_WIRE = {
  color: '#38bdf8',
  wireframe: true,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};

/**
 * Manages destructible & Nanotech-rebuildable rooftop/plaza props (Key L)
 * with synchronized Rapier static colliders.
 */
export class DestructibleManager {
  constructor(scene, physics = null) {
    this.scene = scene;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = 'DestructibleProps';
    this.scene?.add(this.group);

    this.props = [];
    this.pulses = [];
    this.damagedCount = 0;

    this._geos = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      pulse: new THREE.BoxGeometry(1.18, 1.18, 1.18),
    };
    this._mats = {
      metal: new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.4 }),
      trim: new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.32 }),
      copper: new THREE.MeshStandardMaterial({ color: '#b45309', metalness: 0.55, roughness: 0.42 }),
      neon: new THREE.MeshStandardMaterial({
        color: '#5ce1ff',
        emissive: '#38bdf8',
        emissiveIntensity: 1.85,
        roughness: 0.2,
      }),
      amber: new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#f59e0b',
        emissiveIntensity: 1.65,
        roughness: 0.2,
      }),
    };
  }

  // Keep just the nearby facade anchors before Rapier consumes the city shapes.
  static facadeAnchors(shapes = []) {
    return shapes.filter(s => s.tag === 'building' && !s.yaw && !s.r &&
      s.h >= 14 && s.w >= 10 && s.d >= 10 && s.y - s.h / 2 < 3)
      .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
      .slice(0, 16)
      .map(s => new THREE.Vector3(s.x, s.y + s.h * 0.12 - 2,
        s.z + (s.z > 0 ? -1 : 1) * (s.d / 2 + 0.15)));
  }

  populateArcCity(rooftopPads = [], facadeAnchors = []) {
    const anchors = [];

    // Perimeter kiosks & relay pylons framing Arc Plaza (keeps central spawn pad unobstructed)
    const map = directory(), beacon = plazaBeacon();
    const plazaSpots = [
      { pos: new THREE.Vector3(-25, 0.35, -30), kind: 'kiosk', fixture: map },
      { pos: new THREE.Vector3(25, 0.35, -30), kind: 'kiosk', fixture: map },
      { pos: new THREE.Vector3(-28, 0.35, 2), kind: 'relay', fixture: beacon },
      { pos: new THREE.Vector3(28, 0.35, 2), kind: 'relay', fixture: beacon },
      { pos: new THREE.Vector3(-19.35, 0.35, 22.5), kind: 'billboard', fixture: map },
      { pos: new THREE.Vector3(19.35, 0.35, 22.5), kind: 'billboard', fixture: map },
    ];
    for (const s of plazaSpots) anchors.push(s);

    // Rooftop HVAC banks, water tanks, relay masts & holo boards across downtown pads
    const kinds = ['hvac', 'tank', 'relay', 'billboard'];
    let idx = 0;
    for (const pad of rooftopPads) {
      if (pad.y < 3.0) continue; // skip ground spawn pad
      const side = idx % 2 === 0 ? -1 : 1;
      anchors.push({
        pos: new THREE.Vector3(pad.x + side * 4.5, pad.y, pad.z + ((idx % 3) - 1) * 4.0),
        kind: kinds[idx % kinds.length],
      });
      if (idx < 14) {
        anchors.push({
          pos: new THREE.Vector3(pad.x - side * 5.0, pad.y, pad.z - 4.2),
          kind: kinds[(idx + 1) % kinds.length],
        });
      }
      idx++;
      if (anchors.length >= 34) break;
    }

    for (const pos of facadeAnchors) anchors.push({ pos, kind: 'facade' });
    for (let i = 0; i < anchors.length; i++) {
      this._createProp(anchors[i].pos, anchors[i].kind, i, anchors[i].fixture);
    }
  }

  _createProp(basePos, kind, index, fixture) {
    const grp = new THREE.Group();
    grp.position.copy(basePos);
    let w = 2.6;
    let h = 2.2;
    let d = 2.2;

    if (fixture) {
      [w,h,d] = kind === 'relay' ? [1.6,4.6,1.6] : [3.4,3.2,1.2];
      grp.add(fixture.clone());
    } else if (kind === 'facade') {
      w = 7.2; h = 4; d = 0.34;
      const frame = new THREE.Mesh(this._geos.box, this._mats.trim);
      frame.scale.set(w, h, d);
      frame.position.y = h / 2;
      const glass = new THREE.Mesh(this._geos.box, this._mats.metal);
      glass.scale.set(w - 0.32, h - 0.38, d + 0.06);
      glass.position.y = h / 2;
      const sill = new THREE.Mesh(this._geos.box, index % 2 ? this._mats.neon : this._mats.amber);
      sill.scale.set(w, 0.085, d + 0.15);
      sill.position.y = 0.15;
      grp.add(frame, glass, sill);
    } else if (kind === 'hvac') {
      w = 3.2; h = 1.9; d = 2.2;
      const body = new THREE.Mesh(this._geos.box, this._mats.metal);
      body.scale.set(w, h, d);
      body.position.y = h * 0.5;
      const fan = new THREE.Mesh(this._geos.cyl, this._mats.trim);
      fan.scale.set(1.3, 0.35, 1.3);
      fan.position.set(0.6, h + 0.15, 0);
      grp.add(body, fan);
    } else if (kind === 'tank') {
      w = 2.4; h = 3.6; d = 2.4;
      const legs = new THREE.Mesh(this._geos.box, this._mats.trim);
      legs.scale.set(1.7, 1.2, 1.7);
      legs.position.y = 0.6;
      const barrel = new THREE.Mesh(this._geos.cyl, this._mats.copper);
      barrel.scale.set(2.1, 2.3, 2.1);
      barrel.position.y = 2.35;
      grp.add(legs, barrel);
    } else if (kind === 'relay') {
      w = 1.6; h = 4.6; d = 1.6;
      const base = new THREE.Mesh(this._geos.box, this._mats.trim);
      base.scale.set(1.5, 1.2, 1.5);
      base.position.y = 0.6;
      const mast = new THREE.Mesh(this._geos.cyl, this._mats.metal);
      mast.scale.set(0.32, 3.2, 0.32);
      mast.position.y = 2.7;
      const beacon = new THREE.Mesh(this._geos.box, index % 2 === 0 ? this._mats.neon : this._mats.amber);
      beacon.scale.set(0.75, 0.65, 0.75);
      beacon.position.y = 4.3;
      grp.add(base, mast, beacon);
    } else {
      // Holo billboard / Cyber kiosk
      w = 3.4; h = 3.2; d = 1.2;
      const frame = new THREE.Mesh(this._geos.box, this._mats.trim);
      frame.scale.set(w, 0.85, d);
      frame.position.y = 0.425;
      const screen = new THREE.Mesh(this._geos.box, index % 2 === 0 ? this._mats.neon : this._mats.amber);
      screen.scale.set(w * 0.92, 2.1, 0.28);
      screen.position.y = 2.05;
      grp.add(frame, screen);
    }

    this.group?.add(grp);

    let collider = null;
    if (this.physics?.world && kind !== 'facade') {
      const colBody = this.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(basePos.x, basePos.y + h * 0.5, basePos.z)
      );
      collider = this.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5),
        colBody
      );
    }

    this.props.push({
      mesh: grp,
      collider,
      pos: basePos.clone(),
      center: basePos.clone().add(new THREE.Vector3(0, h * 0.5, 0)),
      size: new THREE.Vector3(w, h, d),
      kind,
      intact: true,
      rebuildTimer: 0,
      rebuildDuration: 0.45,
    });
  }

  pullIntoOrbit(center, radius, elapsed, capture) {
    for (const p of this.props) {
      if (p.kind === 'facade') continue;
      if (p.intact) {
        if (!capture || p.center.distanceToSquared(center) > radius * radius || p.rebuildTimer > 0) continue;
        p.intact = false;
        p.orbit = center;
        p.collider?.setEnabled(false);
        this.damagedCount++;
      }
      if (p.orbit !== center) continue;
      const x = p.center.x - center.x, z = p.center.z - center.z;
      const t = Math.min(1, elapsed / 1.9);
      const angle = t * t * 9;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const shrink = (1 - t) ** 2;
      p.mesh.position.set(
        center.x + (x * cos - z * sin) * shrink,
        THREE.MathUtils.lerp(p.pos.y, center.y, 1 - shrink) + Math.sin(t * Math.PI) * 3,
        center.z + (x * sin + z * cos) * shrink
      );
      p.mesh.rotation.set(angle * 0.42, angle, -angle * 0.73);
      p.mesh.scale.setScalar(Math.max(0.02, 1 - t * t));
      if (t >= 1) {
        p.mesh.visible = false;
        p.orbit = null;
      }
    }
  }

  shatterAt(origin, radius, impulseDir = null, vfx = null, sound = null, segment = null) {
    let broken = 0;
    const rSq = radius * radius;
    for (const p of this.props) {
      if (!p.intact) continue;
      if (segment) segment.closestPointToPoint(p.center, true, origin);
      if (p.center.distanceToSquared(origin) > rSq) continue;
      p.intact = false;
      p.mesh.visible = false;
      if (p.collider) p.collider.setEnabled(false);
      this.damagedCount += 1;
      broken += 1;

      if (vfx) {
        const mainCol = p.kind === 'tank' ? '#b45309' : '#475569';
        const trimCol = p.kind === 'facade' || p.kind === 'kiosk' ? '#38bdf8' : '#94a3b8';
        vfx.spawnDebrisBreakup(p.center, mainCol, trimCol, 8, impulseDir);
        vfx.spawnInkSmoke(p.center, 3, 0.72, impulseDir);
        vfx.spawnDiamondShards(p.center, '#fbbf24', 5, impulseDir, 0.9);
      }
    }
    if (broken > 0) sound?.playExplosion?.(false);
    return broken;
  }

  rebuildAll(vfx = null, sound = null, onOverlapPlayer = null, playerPos = null) {
    let restored = 0;
    for (const p of this.props) {
      if (p.intact) continue;
      p.intact = true;
      p.orbit = null;
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.set(0, 0, 0);
      p.mesh.visible = true;
      p.mesh.scale.set(1.06, 0.08, 1.06);
      p.rebuildTimer = p.rebuildDuration;
      if (p.kind !== 'facade' && playerPos && onOverlapPlayer) {
        const inX = Math.abs(playerPos.x - p.center.x) < p.size.x * 0.5 + 0.55;
        const inZ = Math.abs(playerPos.z - p.center.z) < p.size.z * 0.5 + 0.55;
        const inY = playerPos.y >= p.pos.y - 0.5 && playerPos.y < p.pos.y + p.size.y - 0.1;
        if (inX && inZ && inY) {
          onOverlapPlayer(p.pos.y + p.size.y + 0.12);
        }
      }
      if (p.collider) p.collider.setEnabled(true);
      restored += 1;

      const wireMat = new THREE.MeshBasicMaterial(ADDITIVE_WIRE);
      const wire = new THREE.Mesh(this._geos.pulse, wireMat);
      wire.position.copy(p.center);
      wire.scale.copy(p.size);
      this.group?.add(wire);
      this.pulses.push({ mesh: wire, mat: wireMat, life: 0, maxLife: 0.6 });

      vfx?.spawnSpark?.(p.center, '#5ce1ff', 4);
    }
    this.damagedCount = 0;
    if (restored > 0) sound?.playEquip?.();
    return restored;
  }

  update(dt) {
    for (const p of this.props) {
      if (p.rebuildTimer > 0) {
        p.rebuildTimer = Math.max(0, p.rebuildTimer - dt);
        const t = 1 - p.rebuildTimer / p.rebuildDuration;
        const ease = t * t * (3 - 2 * t);
        p.mesh.scale.set(1 + (1 - ease) * 0.08, Math.max(0.08, ease), 1 + (1 - ease) * 0.08);
        if (p.rebuildTimer <= 0) p.mesh.scale.set(1, 1, 1);
      }
    }

    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const w = this.pulses[i];
      w.life += dt;
      const t = w.life / w.maxLife;
      if (t >= 1) {
        this.group?.remove(w.mesh);
        w.mat.dispose();
        this.pulses.splice(i, 1);
        continue;
      }
      w.mesh.scale.multiplyScalar(1 + dt * 0.35);
      w.mat.opacity = 0.92 * (1 - t);
    }
  }
}
