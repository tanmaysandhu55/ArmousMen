import * as T from 'three';
import { SUIT_POWERS } from './combatConfig.js';
import { stunObsidian } from './obsidian.js';
import { STREAK } from './combatBatch.js';

// Reuse the same static-world ray as the palm laser. Test each lightning
// link independently, since a chain can bend around a corner.
function exposed(combat, from, enemy) {
  if (!combat.physics?.palmSurface) return true;
  const delta = enemy.mesh.position.clone().sub(from);
  const distance = delta.length();
  if (distance <= enemy.cfg.radius) return true;
  return !combat.physics.palmSurface(from, delta.normalize(), distance - enemy.cfg.radius);
}

function inReach(combat, origin, reach) {
  return combat.enemies.filter(e => e.hp > 0 &&
    e.mesh.position.distanceToSquared(origin) <= (reach + e.cfg.radius) ** 2 && exposed(combat, origin, e))
    .sort((a,b) => a.mesh.position.distanceToSquared(origin) - b.mesh.position.distanceToSquared(origin));
}

function bolt(vfx, from, to, color) {
  const count = vfx.effects.budget(10);
  const last = from.clone(), tip = new T.Vector3();
  const jitter = Math.min(1.6, from.distanceTo(to) * 0.07);
  for (let i = 1; i <= count; i++) {
    tip.lerpVectors(from, to, i / count);
    if (i < count) {
      tip.x += (Math.random() - 0.5) * jitter;
      tip.y += (Math.random() - 0.5) * jitter;
      tip.z += (Math.random() - 0.5) * jitter;
    }
    vfx.effects.emit(STREAK, last, color, 0.29, 0.17, tip);
    last.copy(tip);
  }
}

function interrupt(e, duration) {
  e.stunTimer = Math.max(e.stunTimer, duration);
  e.warningActive = false;
  e.warningTimer = 0;
  e.vel.set(0, 0, 0);
  if (e.brain) stunObsidian(e);
  else {
    e.warnMesh.visible = false;
    e.fireTimer = e.cfg.fireInterval;
  }
}

export function resolvePower(combat, player, event) {
  if (combat.cinematics?.active || player.isDying) return 0;
  const { key, direction, origin, start, color, beat } = event;
  const cfg = SUIT_POWERS[key];
  const { vfx } = combat;
  let hits = 0;
  function hit(e, impulse = null, attack = 'blast') {
    combat.damageEnemy(e, cfg.damage, e.mesh.position.clone(), color, impulse, true, attack);
    hits++;
  }

  switch (key) {
    case 'nighthawk':
      combat.cloakOwner = player;
      vfx.spawnRing(origin, '#ba8cff', 3, 0.24, player.position);
      break;

    case 'interceptor': {
      const visited = new Set();
      let from = origin;
      for (let i = 0; i < cfg.targets; i++) {
        const target = inReach(combat, from, i ? cfg.jump : cfg.range).find(e => !visited.has(e));
        if (!target) break;
        visited.add(target);
        bolt(vfx, from, target.mesh.position, '#56dfff');
        hit(target);
        from = target.mesh.position;
      }
      vfx.spawnRing(origin, color, 5, 0.26, origin.clone().add(direction));
      break;
    }

    case 'titan':
      vfx.spawnGroundCracks(origin, 9, color, 1.6);
      vfx.spawnLandingDust(origin, 20, 1.2);
      vfx.spawnShockwaveDome(origin, color, cfg.range, 0.5);
      vfx.spawnRing(origin, color, cfg.range, 0.48, null, true);
      for (const e of inReach(combat, origin, cfg.range)) {
        const impulse = e.mesh.position.clone().sub(origin).setY(0).normalize().multiplyScalar(12);
        hit(e, impulse.setY(cfg.lift), 'punch');
      }
      break;

    case 'starburst':
      vfx.spawnAnamorphicFlare(origin, '#ff9929', 11, 0.24);
      vfx.spawnRing(origin, color, cfg.range, 0.45, null, true);
      for (const e of inReach(combat, origin, cfg.range)) {
        hit(e);
        e.solarTicks = cfg.ticks;
        e.solarTime = cfg.interval;
        vfx.spawnSpark(e.mesh.position, '#ff8b18', 6);
      }
      break;

    case 'sentinel':
      vfx.spawnDiamondShards(origin, '#a9efff', 18, direction, 2);
      vfx.spawnShockwaveDome(origin, '#83e7ff', cfg.range, 0.52);
      for (const e of inReach(combat, origin, cfg.range)) {
        hit(e);
        if (e.hp <= 0) continue;
        e.frozen = e.brain ? cfg.bossFreeze : cfg.freeze;
        interrupt(e, e.frozen);
        vfx.spawnDiamondShards(e.mesh.position, '#96eeff', 6);
      }
      break;

    case 'Shogun': {
      // Cut the corridor actually swept by the capsule, plus sword reach.
      const end = origin.clone().addScaledVector(direction, cfg.reach);
      const line = new T.Line3(start, end);
      const closest = new T.Vector3();
      vfx.effects.emit(STREAK, start, color, 0.36, 0.24, end);
      vfx.spawnMeleeArc(origin, direction, color, 2.8, -0.18, 1);
      for (const e of combat.enemies) {
        if (e.hp <= 0) continue;
        if (closest.subVectors(e.mesh.position, start).dot(direction) < 0) continue;
        line.closestPointToPoint(e.mesh.position, true, closest);
        if (closest.distanceTo(e.mesh.position) <= cfg.radius + e.cfg.radius && exposed(combat, start, e)) {
          vfx.spawnMeleeArc(e.mesh.position, direction, color, 1.35, 0.36, -1);
          hit(e, direction.clone().multiplyScalar(20), 'laser');
        }
      }
      break;
    }

    case 'Oni':
      for (const side of [-1, 1]) {
        const horn = player.parts.head.localToWorld(new T.Vector3(0.18 * side, 0.24, -0.1));
        vfx.spawnAnamorphicFlare(horn, '#ff581c', 0.85, 0.2);
        vfx.spawnDiamondShards(horn, '#ff7c25', 5, direction, 0.45);
      }
      for (let i = 1; i <= 3; i++) {
        const center = origin.clone().addScaledVector(direction, 3 * i);
        vfx.spawnRing(center, '#ff4412', i * 4, 0.2 + i * 0.08, center.clone().add(direction));
      }
      for (const e of inReach(combat, origin, cfg.range)) {
        const out = e.mesh.position.clone().sub(origin).normalize();
        if (out.dot(direction) < cfg.cone) continue;
        hit(e, out.clone().multiplyScalar(cfg.push), 'punch');
        if (e.hp <= 0) continue;
        interrupt(e, cfg.stun);
        if (!e.brain) {
          e.vel.copy(out).multiplyScalar(cfg.push);
          e.roarTime = 0.3;
        }
      }
      break;

    case 'Tsuru': {
      const tilt = [-0.84, 0.84, 0][beat];
      const sign = beat === 1 ? -1 : 1;
      const target = inReach(combat, origin, cfg.range)[0];
      const aim = target ? target.mesh.position.clone().sub(origin).normalize() : direction;
      const hand = sign > 0 ? player.parts.armR.hand : player.parts.armL.hand;
      vfx.spawnDiamondShards(hand.getWorldPosition(new T.Vector3()), color, 4, aim, 0.5);
      vfx.spawnMeleeArc(origin, aim, color, 1.8, tilt, sign);
      if (target) {
        vfx.effects.emit(STREAK, origin, '#ebfbff', 0.11, 0.1, target.mesh.position);
        vfx.spawnMeleeArc(target.mesh.position, aim, color, 1.5, tilt, sign);
        vfx.spawnDiamondShards(target.mesh.position, color, 5, aim);
        hit(target, aim.clone().multiplyScalar(4), 'laser');
      }
      break;
    }

    case 'Raijin': {
      // Follow the three pairs of drums on the GLB's animated chest.
      const [x, y] = [[0.493, 0.431], [0.412, 0.646], [0.23, 0.784]][beat];
      for (const side of [-1, 1]) {
        const drum = player.parts.chest.localToWorld(new T.Vector3(x * side, y, -0.4));
        vfx.spawnAnamorphicFlare(drum, color, 1.15, 0.2);
        vfx.spawnSpark(drum, color, 3);
      }
      vfx.spawnRing(origin, color, 4 + beat * 2, 0.24, null, true);
      for (const e of inReach(combat, origin, cfg.range).slice(0, cfg.targets)) {
        const point = e.mesh.position;
        const top = point.clone();
        top.y += 46;
        bolt(vfx, top, point, color);
        vfx.spawnRing(point, '#cd82ff', 5, 0.28, null, true);
        hit(e, new T.Vector3(0, -6, 0));
      }
      break;
    }
  }
  return hits;
}

// These effects resolve through the existing damage path so score, boss
// protections, final-hit attribution and wreckage are handled exactly once.
export function modifyPowerDamage(combat, enemy, amount, attack) {
  if (attack === 'burn') return amount;
  const player = combat.cloakOwner;
  if (player?.powers.cloak > 0) {
    player.powers.reveal(player);
    amount *= SUIT_POWERS.nighthawk.multiplier;
    combat.vfx.spawnAnamorphicFlare(enemy.mesh.position, '#b588ff', 9, 0.2);
  }
  if (enemy.frozen > 0) {
    enemy.frozen = 0;
    combat.vfx.spawnDiamondShards(enemy.mesh.position, '#9feaff', 14);
    amount = enemy.brain ? amount + SUIT_POWERS.sentinel.bossShatter : Math.max(enemy.hp, amount);
  }
  return amount;
}

export function advancePowerEffects(combat, e, dt) {
  if (e.frozen > 0) e.frozen = Math.max(0, e.frozen - dt);
  if (e.roarTime > 0) {
    const step = Math.min(dt, e.roarTime);
    const next = e.mesh.position.clone().addScaledVector(e.vel, step);
    e.mesh.position.copy(combat.physics?.castCameraSphere?.(e.mesh.position, next) ?? next);
    e.roarTime -= step;
    if (e.roarTime <= 0) e.vel.set(0, 0, 0);
  }
  if (e.solarTicks > 0) {
    const cfg = SUIT_POWERS.starburst;
    e.solarTime -= dt;
    while (e.solarTime <= 1e-9 && e.solarTicks && e.hp > 0) {
      e.solarTime += cfg.interval;
      e.solarTicks--;
      combat.damageEnemy(e, cfg.burn, e.mesh.position.clone(), '#ff9028', null, false, 'burn');
    }
  }
}
