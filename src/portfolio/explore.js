export const INTRO_DURATION = 7.2;
const allowed = new Set(['KeyF','KeyT','KeyU','KeyP','KeyR']);
export const explorationKey = code => allowed.has(code);

function ease(t) {
  const u = Math.min(1,Math.max(0,t));
  return u*u*(3-2*u);
}

// Two linked shots. The aerial sweep stays above the gallery, then cuts
// inside the gantry for the assembly, ending behind the player's shoulder.
export function openingShot(time, camera, pad) {
  if (time < 3.6) {
    const t = ease(time/3.6);
    camera.position.set(pad.x+24-20*t, pad.y+65-51*t, pad.z+8-2*t);
    camera.lookAt(pad.x,pad.y+43-40*t,pad.z-47+46*t);
    camera.fov = 55+5*t;
  } else {
    const t = ease((time-3.6)/3.6);
    const a = 0.62 + t*2.2, r = 3.32+1.94*ease((t-.86)/.14);
    camera.position.set(pad.x+Math.sin(a)*r,pad.y+1.34+1.25*t,pad.z-Math.cos(a)*r);
    camera.lookAt(pad.x,pad.y+1.46+1.3*t,pad.z-13.95*ease((t-.8)/.2));
    camera.fov = 50 + 8*t;
  }
  camera.updateProjectionMatrix();
}

export function startOpening({camera,player,hall,hangar,finish}) {
  const panel = document.getElementById('opening');
  const skip = document.getElementById('skip-opening');
  let time = 0, assembling = false, ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    panel.hidden = true;
    skip.removeEventListener('click',end);
    window.removeEventListener('keydown',key);
    finish();
  };
  function key(e) {
    if (e.code === 'Enter' || e.code === 'Escape') {
      e.preventDefault();
      end();
    }
  }
  skip.addEventListener('click',end);
  window.addEventListener('keydown',key);
  panel.hidden = false;
  return dt => {
    if (ended) return;
    time += dt;
    if (time >= INTRO_DURATION) return end();
    if (!assembling && time >= 3.6) {
      assembling = true;
      hangar.select(true);
      hall.triggerSwapPulse(player.armor.colors.glow);
    }
    hangar.update(dt);
    player.rig.rotation.y = 0;
    openingShot(time,camera,hall.launchPoint);
  };
}
