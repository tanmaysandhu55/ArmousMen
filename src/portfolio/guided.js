import { duration, stops, playhead, sampleValue, frameStop } from './itinerary.js';
import { exhibits } from './exhibits.js';
import './guided.css';

const clock = seconds => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');

export function startGuidedTour({city,player,hangar,hall,selectedId,sites,finish}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'guided-tour';
  dialog.setAttribute('aria-label','Arc City guided portfolio tour');
  dialog.innerHTML = `
    <header><a href="./">Arc City</a><span>Guided tour</span>
      <button class="fly">Take control ↗</button></header>
    <section aria-live="polite" aria-atomic="true">
      <small></small><h1></h1><strong></strong><p></p>
      <div class="reach"></div>
    </section>
    <div class="tour-view"><span class="reading" hidden></span></div>
    <footer>
      <nav aria-label="Tour stops"></nav>
      <div class="playback">
        <button class="prev" aria-label="Previous stop">←</button>
        <button class="play" autofocus></button>
        <button class="next" aria-label="Next stop">→</button>
        <time></time>
      </div>
    </footer>`;
  const find = selector => dialog.querySelector(selector);
  const header = find('header'), view = find('.tour-view'), reading = find('.reading');
  const play = find('.play'), next = find('.next'), prev = find('.prev'), time = find('time');
  const contact = document.querySelector('#profile .contacts');
  find('.reach').append(...Array.from(contact.children,el=>el.cloneNode(true)));
  const resume = contact.querySelector('[download]').cloneNode(true);
  header.insertBefore(resume,find('.fly'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches, dirty = true, state = playhead(0), current = -1;
  let bounds, lastValue, elapsed = 0;
  const steps = stops.map((stop,i) => {
    const button = document.createElement('button');
    button.textContent = stop.name;
    button.setAttribute('aria-label',(i+1)+' · '+stop.name);
    button.title = stop.name;
    button.onclick = () => seek(i);
    find('nav').append(button);
    return button;
  });
  function setPaused(value) {
    paused = value;
    play.textContent = state.ended ? 'Replay' : paused ? 'Play' : 'Pause';
  }
  function seek(i) {
    if (!stops[i]) return;
    state = playhead(stops[i].at);
    dirty = true;
    setPaused(paused);
  }
  function toggle() {
    if (state.ended) {
      seek(0);
      setPaused(false);
    } else setPaused(!paused);
  }
  function present({index,stop}) {
    const site = sites[stop.site];
    const bay = exhibits[stop.bay];
    current = index;
    dialog.style.setProperty('--tone',site?.color || bay?.accent || '#ffcc89');
    find('small').textContent = '0'+(index+1)+' / 0'+stops.length+'    '+(site?.name || stop.name);
    find('h1').textContent = stop.title;
    find('strong').textContent = stop.tag;
    find('p').textContent = stop.text;
    find('.reach').hidden = index !== stops.length-1;
    reading.hidden = !site;
    lastValue = undefined;
    find('section').scrollTop = 0;
    prev.disabled = index === 0;
    next.disabled = index === stops.length-1;
    steps.forEach((step,i) => {
      step.setAttribute('aria-current',i===index ? 'step' : 'false');
      step.style.setProperty('--played',i<index ? '100%' : '0%');
    });
    if (index===0) {
      hangar.show();
      hangar.select(!reduced.matches);
      hall.triggerSwapPulse(player.armor.colors.glow);
    } else hangar.hide();
    player.rig.visible = index===0;
    for (const roof of sites) roof.group.visible = roof.projection.visible = roof === site;
    city.stage.cut();
    bounds = null;
  }
  function invalidate() {
    dirty = true;
    bounds = null;
  }
  const observer = new ResizeObserver(invalidate);
  observer.observe(view);
  const events = new AbortController();
  const options = {signal:events.signal};
  document.addEventListener('visibilitychange',invalidate,options);
  reduced.addEventListener('change',() => {
    if (reduced.matches) setPaused(true);
    invalidate();
  },options);
  prev.onclick = () => seek(state.index-1);
  next.onclick = () => seek(state.index+1);
  play.onclick = toggle;
  play.setAttribute('aria-keyshortcuts','P');
  play.title = 'Play or pause (P)';
  find('.fly').onclick = () => dialog.close();
  dialog.addEventListener('click',e => {
    if (e.target.closest('a')) setPaused(true);
  });
  dialog.addEventListener('keydown',e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.key==='ArrowLeft') seek(state.index-1);
    else if (e.key==='ArrowRight') seek(state.index+1);
    else if (e.code==='KeyP') toggle();
    else return;
    e.preventDefault();
  });
  dialog.addEventListener('close',() => {
    observer.disconnect();
    events.abort();
    dialog.remove();
    player.rig.visible = true;
    for (const site of sites) site.animate(0,site.value);
    finish();
  },{once:true});
  document.body.append(dialog);
  setPaused(paused);

  return rawDt => {
    if (document.hidden) return;
    if (current===-1) dialog.showModal();
    if (!dialog.open || (paused && !dirty)) return;
    const dt = paused || dirty ? 0 : rawDt;
    dirty = false;
    state = playhead(state.seconds+dt);
    const {index,stop,seconds,progress,ended} = state;
    if (index!==current) present(state);
    if (ended) setPaused(true);
    const label = clock(seconds)+' / '+clock(duration);
    if (time.textContent!==label) time.textContent = label;
    steps[index].style.setProperty('--played',progress*100+'%');
    const motion = reduced.matches ? 0 : Math.min(dt,.1);
    const t = reduced.matches ? .6 : progress;
    elapsed += motion;
    if (index===0) {
      hangar.update(motion);
      player.rig.rotation.y = 0;
    }
    const site = sites[stop.site];
    if (site) {
      const value = sampleValue(stop.site,t);
      site.animate(motion,value);
      if (lastValue!==value) {
        const prefix = stop.site===2 ? value+' innings' : site.label;
        reading.textContent = prefix+' · '+site.read(value);
        lastValue = value;
      }
    }
    bounds ??= view.getBoundingClientRect();
    frameStop(city.camera,stop,t,innerWidth,innerHeight,bounds,player.position,site);
    city.update(motion,elapsed);
    hall.update(motion,elapsed,selectedId,city.camera);
    city.transit.update(motion,player.position,false,0);
    city.render(elapsed,motion,site?.pad || player.position,player.rig);
  };
}
