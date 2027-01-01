import { skyprint } from './skyprint.js';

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
  const canvas = document.querySelector('#skyprint');
  const redraw = () => skyprint(canvas);
  redraw();
  new ResizeObserver(redraw).observe(canvas);
}
