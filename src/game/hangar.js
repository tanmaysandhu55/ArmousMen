import { MathUtils } from 'three';
import { setInspectionStance } from './suitModel.js';
import { powerKey, SUIT_POWERS } from './combatConfig.js';
import { createHangarPose } from './hangarPose.js';
import { drawSuitUp } from './hangarEffects.js';

export function powerDetails(armor) {
  const key = powerKey(armor);
  const p = SUIT_POWERS[key];
  if (!p) return null;
  const descriptions = {
    vanguard: () => `Fire a wide chest beam that pierces every bot in its path for ${p.damage} damage each.`,
    interceptor: () => `Dash forward and chain a lightning arc through up to ${p.targets} enemies.`,
    titan: () => `Strike the ground to launch nearby bots within ${p.range} m. Land before activating.`,
    nighthawk: () => `Cloak for ${p.duration} seconds. Your next hit deals ${p.multiplier}× damage and breaks the cloak.`,
    starburst: () => `Release a solar pulse that burns nearby enemies for ${p.interval * p.ticks} seconds.`,
    sentinel: () => `Freeze bots for ${p.freeze} seconds and shatter them on your next hit. Bosses take bonus damage instead.`,
    Shogun: () => `Draw the katana and dash up to ${Math.round(p.dash * p.speed)} m, cutting through bots along your path.`,
    Oni: () => `Roar in a forward cone to knock bots back and stun them for ${p.stun} seconds.`,
    Tsuru: () => `Strike with twin blades ${p.beats} times, targeting the closest enemy within ${p.range} m on each cut.`,
    Raijin: () => `Call down lightning on up to ${p.targets} nearby enemies with each of ${p.beats} drumbeats.`,
  };
  return { ...p, description: descriptions[key]() };
}

// Frame the turntable in the open space between the panels, including on
// portrait screens. Keep the camera on-axis so the gantry arms stay clear.
export function frameHangar(camera, position, width, height, rect, remaining, bulk, suit) {
  // Keep room for the extended weapons on narrow screens.
  const spread = MathUtils.smoothstep(remaining, 0, 0.23);
  const horizontal = suit === 'Shogun' || suit === 'Oni' || suit === 'Tsuru' || suit === 'Raijin'
    ? MathUtils.smoothstep(remaining, 0, 0.12) : spread;
  const extra = Math.max(0, bulk - 1);
  const span = Math.max((2.9 + extra * 1.5 + spread * 1.06) / rect.height,
    (1.98 + extra + horizontal * 1.54) / rect.width);
  const distance = 5.8;
  camera.fov = MathUtils.radToDeg(2 * Math.atan(span * height / (2 * distance)));
  camera.setViewOffset(width, height, (width - rect.width) / 2 - rect.left,
    (height - rect.height) / 2 - rect.top, width, height);
  const y = position.y + 1.54 + extra * 0.5 + spread * 0.32;
  camera.position.set(position.x, y + 0.32, position.z + distance);
  camera.lookAt(position.x, y, position.z);
}

export function createHangar(player, camera, hall, sound) {
  const pose = createHangarPose(player);
  const view = document.getElementById('model-view');
  const spin = document.getElementById('spin');
  const replay = document.getElementById('replay');
  const help = document.getElementById('hangar-help');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let rotating = !reduced.matches;
  let yaw = -0.32, drag = null, rect = null, width = 0, height = 0;
  const resize = () => { rect = null; };
  new ResizeObserver(resize).observe(view);
  function setRotation(on) {
    rotating = on;
    spin.textContent = on ? 'Pause rotation' : 'Rotate suit';
  }
  setRotation(rotating);
  spin.addEventListener('click', () => setRotation(!rotating));
  view.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, yaw };
    view.setPointerCapture(e.pointerId);
    setRotation(false);
  });
  view.addEventListener('pointermove', e => {
    if (drag?.id === e.pointerId) yaw = drag.yaw + (e.clientX - drag.x) * 0.012;
  });
  view.addEventListener('lostpointercapture', () => { drag = null; });
  document.getElementById('btn-controls').addEventListener('click', () => help.showModal());
  replay.addEventListener('click', () => {
    sound.ensureContext();
    yaw = -0.32;
    pose.start();
    hall.triggerSwapPulse(player.armor.colors.glow);
  });

  return {
    select(animate) {
      yaw = -0.32;
      pose.restore();
      setInspectionStance(player.parts, Boolean(player.armor.frame?.design));
      if (animate && !reduced.matches) pose.start();
    },
    show() {
      resize();
      yaw = -0.32;
      hall.setInspection(true);
      player.rig.position.y = 0.39;
    },
    hide() {
      drag = null;
      if (help.open) help.close();
      pose.restore();
      player.vfx.effects.batch.mesh.visible = false;
      player.finishArmorAssembly();
      setInspectionStance(player.parts, false);
      player.rig.position.y = 0;
      player.rig.rotation.set(0, player.facingYaw + Math.PI, 0);
      hall.setInspection(false);
      camera.clearViewOffset();
      camera.fov = 58;
      camera.updateProjectionMatrix();
    },
    update(dt) {
      pose.restore();
      player.stepArmoryIdle(dt);
      const remaining = player.armorAssemblyTimer ? player.armorAssemblyTimer / player.assemblyDuration : 0;
      if (rotating && !remaining && !drag) yaw = (yaw + dt * 0.38) % (Math.PI * 2);
      player.rig.rotation.set(0, yaw, 0);
      if (remaining) {
        pose.apply(1 - remaining);
        drawSuitUp(player, pose.key, 1 - remaining);
      } else {
        player.vfx.effects.batch.mesh.visible = false;
      }
      if (!rect || width !== innerWidth || height !== innerHeight) {
        rect = view.getBoundingClientRect();
        width = innerWidth;
        height = innerHeight;
      }
      if (rect.width && rect.height) {
        frameHangar(camera, player.position, width, height, rect, remaining, player.rig.scale.x, pose.key);
      }
    },
  };
}
