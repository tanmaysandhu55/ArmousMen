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
