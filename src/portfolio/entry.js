const mode = new URLSearchParams(location.search).get('mode');
const profile = document.querySelector('#profile');
for (const button of document.querySelectorAll('#arrival [data-profile], #loading-city [data-profile]')) {
  button.addEventListener('click', () => profile.showModal());
}
if (mode === 'explore' || mode === 'tour' || mode === 'combat') {
  const loading = document.querySelector('#loading-city');
  document.querySelector('#arrival').hidden = true;
  loading.hidden = false;
  document.title = mode === 'combat' ? 'Iron Men — Dusk Skyline Defense'
    : mode === 'tour' ? 'Tanmay Sandhu — Guided flight' : 'Arc City — Free flight';
  const progress = loading.querySelector('progress');
  const status = loading.querySelector('strong');
  const report = value => {
    progress.value = Math.min(100,Math.round(value*100));
    status.textContent = 'Loading Arc City · ' + progress.value + '%';
  };
  // Only a 3D route needs Three.js, Rapier, armour or city resources.
  import('../main.js').then(async game => {
    await game.boot(mode, report);
    loading.hidden = true;
  }).catch(error => {
    console.error('Arc City failed to load', error);
    document.querySelector('#app').hidden = true;
    progress.hidden = true;
    status.textContent = 'Couldn’t start the 3D city.';
  });
} else {
  const cover = document.querySelector('.cover');
  const art = cover.querySelector('.suit-art');
  const wave = animateName(cover.querySelector('h1'));
  animatePortrait(art, wave);
  const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  function reset() {
    art.style.removeProperty('--drift-x');
    art.style.removeProperty('--drift-y');
  }
  // Keep the two layers independent without a permanent render loop.
  cover.addEventListener('pointermove', event => {
    if (!motion.matches || event.pointerType === 'touch') return;
    const rect = cover.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - .5;
    const y = (event.clientY - rect.top) / rect.height - .5;
    art.style.setProperty('--drift-x', (x * 22).toFixed(1) + 'px');
    art.style.setProperty('--drift-y', (y * 10).toFixed(1) + 'px');
  });
  cover.addEventListener('pointerleave', reset);
  motion.addEventListener('change', reset);
}

function animateName(heading) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const letters = [];
  for (const [row,word] of heading.querySelectorAll(':scope > span').entries()) {
    const lift = row === 0 ? '-.065em' : '.065em';
    word.replaceChildren(...Array.from(word.textContent, (character, column) => {
      const glyph = document.createElement('span');
      const delay = row * 140 + column * 55;
      glyph.textContent = character;
      glyph.style.setProperty('--delay', delay + 'ms');
      letters.push({glyph, delay, lift});
      return glyph;
    }));
  }

  // Keep the original inline spacing and move the two lines away from each
  // other, so the tail of the y never crosses the second line.
  function wave() {
    if (!motion.matches || heading.getAnimations({subtree:true}).length) return;
    for (const {glyph, delay, lift} of letters) {
      glyph.animate([
        {top:'0em',color:'var(--ink)'},
        {top:lift,color:'var(--signal)',offset:.38},
        {top:'0em',color:'var(--ink)'},
      ], {duration:590,delay,easing:'ease-in-out'});
    }
  }
  heading.addEventListener('pointerenter', wave);
  motion.addEventListener('change',()=>{
    if (!motion.matches) heading.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
  });
  return wave;
}

async function animatePortrait(art, wave) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  if (!motion.matches || navigator.connection?.saveData) return;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2',{alpha:true,antialias:true,failIfMajorPerformanceCaveat:true});
  if (context) {
    try {
      const {startPortrait} = await import('./portrait.js');
      await startPortrait(art,profile,motion,canvas,context,wave);
      return;
    } catch {
      context.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
  animateHelmet(art);
}

// 24 poses rendered from the Shogun rig, arranged in six columns.
// Hold each frame exactly, including the jump between rows of the atlas.
async function animateHelmet(art) {
  const helmet = art.querySelector('.helmet');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  if (!motion.matches || navigator.connection?.saveData || !CSS.supports('selector(:has(*))')) return;
  const atlas = new Image();
  atlas.fetchPriority = 'low';
  atlas.src = import.meta.env.BASE_URL + 'shogun-turn.webp';
  try {
    await atlas.decode();
  } catch {
    return; // Keep the complete static portrait on slow or broken connections.
  }
  const cycle = 12000, delay = 950, returnAt = 1720, returnDuration = 980;
  const columns = 6, rows = 4, last = columns * rows - 1;
  const frames = [];
  function turn(from, direction, start, duration) {
    for (let i = 0; i <= last; i++) {
      const pose = from + direction * i;
      const t = Math.acos(1 - 2 * i / last) / Math.PI;
      const x = (pose % columns) * 100 / (columns - 1);
      const y = Math.floor(pose / columns) * 100 / (rows - 1);
      frames.push({
        backgroundPosition: x + '% ' + y + '%',
        offset: (start + duration * t) / cycle,
        easing: 'steps(1, end)',
      });
    }
  }
  turn(0, 1, 0, 900);
  turn(last, -1, returnAt, returnDuration);
  helmet.classList.add('ready');
  const glance = helmet.animate(frames, {duration:cycle, delay, iterations:Infinity});
  function sync() {
    if (!motion.matches || document.hidden || profile.open) glance.pause();
    else glance.play();
  }
  function lookUp() {
    const time = (glance.currentTime - delay) % cycle;
    if (time > returnAt + returnDuration && motion.matches) glance.currentTime = delay;
  }
  art.addEventListener('pointerenter', lookUp);
  art.addEventListener('pointerdown', lookUp);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  profile.addEventListener('toggle', sync);
  sync();
}
