import { skyControl } from './skyControl.js';
import { groups, stops, makeRoute, flightPath, readingTime, sampleValue } from './itinerary.js';
import { createPilot } from './pilot.js';
import { createContact } from './contact.js';
import { districts } from './districts.js';
import { PROJECTS } from './exhibits.js';
import './guided.css';

export function startGuidedTour({city,player,hangar,hall,selectedId,headquarters,finish}) {
  const {sites} = headquarters;
  const points = makeRoute(hall.launchPoint,sites);
  const route = stops.map((stop,i)=>({...stop,position:points[i]}));
  const pilot = createPilot(player,city.camera,sites);
  const dialog = document.createElement('dialog');
  dialog.id = 'guided-tour';
  dialog.setAttribute('aria-label','Arc City guided flight');
  dialog.innerHTML = `
    <header><a href="./">Arc City</a><span>Guided flight</span>
      <button class="fly">Take control ↗</button></header>
    <section>
      <small><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg><span></span></small>
      <div role="group" class="tabs"></div>
      <div aria-live="polite" aria-atomic="true">
        <h1></h1><strong></strong><p></p>
      </div>
      <label class="adjust" hidden><span></span><input type="range" step="1"></label>
      <div class="reach"></div>
    </section>
    <div class="tour-view"><span class="reading" hidden></span></div>
    <div class="enroute" hidden><small>Flying to</small><b></b><button>Skip flight →</button></div>
    <footer>
      <nav aria-label="Tour stops"></nav>
      <div class="playback">
        <button class="prev" aria-label="Previous stop">←</button>
        <button class="play" autofocus></button>
        <button class="next" aria-label="Next stop">→</button>
        <span class="count"></span>
      </div>
    </footer>`;
  const find = selector => dialog.querySelector(selector);
  find('header a').prepend(document.querySelector('#arrival .identity svg').cloneNode(true));
  const view = find('.tour-view'), reading = find('.reading'), panel = find('section');
  const play = find('.play'), next = find('.next'), prev = find('.prev'), tabs = find('.tabs');
  const flying = find('.enroute'), count = find('.count');
  const adjust = find('.adjust'), slider = adjust.querySelector('input');
  const draft = createContact(()=>{if (!ended) setPaused(true);});
  find('.reach').before(draft);
  const contact = document.querySelector('#profile .contacts');
  find('.fly').before(contact.querySelector('[download]').cloneNode(true));
  find('.fly').before(headquarters.aura.launcher(stop=>visit(stops.indexOf(stop))));
  skyControl(find('header'),city,invalidate);
  find('header .ask-aura').before(find('.sky-control'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches, dirty = true, ended = false, index = 0, time = 0, elapsed = 0;
  let leg, bounds, lastValue, override, pose, opened = false;

  function button(label,onClick) {
    const el = document.createElement('button');
    el.textContent = label;
    el.onclick = onClick;
    return el;
  }
  const steps = groups.map(group=>{
    const step = button(group,()=>visit(route.findIndex(s=>s.group===group)));
    step.title = group;
    return step;
  });
  find('nav').append(...steps);
  function setPaused(value) {
    paused = value;
    play.dataset.action = ended ? 'replay' : paused ? 'play' : 'pause';
    play.textContent = ended ? 'Replay' : paused ? 'Play' : 'Pause';
  }
  slider.addEventListener('input',()=>{
    override = slider.valueAsNumber;
    setPaused(true);
    dirty = true;
  });
  function present() {
    const stop = route[index];
    const group = groups.indexOf(stop.group);
    find('section small span').textContent = stop.location;
    panel.classList.toggle('plaza',index===0);
    if (!reduced.matches && dialog.open) {
      find('[aria-live]').animate([
        {opacity:0,transform:'translateY(-8px)'},
        {opacity:1,transform:'translateY(0)'},
      ], {duration:340,easing:'ease-out'});
    }
    find('h1').textContent = stop.title;
    find('strong').textContent = stop.tools?.join(' · ') || '';
    find('p').textContent = stop.text;
    draft.hidden = !stop.contact;
    const reach = find('.reach');
    reach.hidden = index!==route.length-1 && !stop.link;
    if (stop.link) {
      const link = document.createElement('a');
      link.href = stop.link;
      link.textContent = stop.action+' ↗';
      link.target = '_blank';
      link.rel = 'noopener';
      reach.replaceChildren(link);
    } else if (!reach.hidden) reach.replaceChildren(...Array.from(contact.querySelectorAll('a:not([href^="mailto:"])'),el=>el.cloneNode(true)));
    tabs.setAttribute('aria-label',stop.group);
    const items = route.filter(s=>s.group===stop.group);
    tabs.hidden = items.length===1;
    if (tabs.dataset.group!==stop.group) {
      tabs.dataset.group = stop.group;
      tabs.replaceChildren(...items.map(item=>button(item.label,()=>visit(route.indexOf(item)))));
    }
    Array.from(tabs.children).forEach((el,i)=>el.setAttribute('aria-pressed',items[i]===stop));
    prev.disabled = index===0;
    next.disabled = index===route.length-1;
    count.textContent = 'Stop '+(index+1)+' of '+route.length;
    steps.forEach((step,i)=>{
      step.setAttribute('aria-current',i===group ? 'step' : 'false');
      step.style.setProperty('--played',i<group ? '100%' : '0%');
    });
    if (stop.bay===PROJECTS) headquarters.showProject(stop.tab);
    if (stop.site<districts.length) headquarters.showProject(stop.site);
    panel.scrollTop = 0;
    reading.hidden = adjust.hidden = !sites[stop.site]?.read;
    if (!adjust.hidden) {
      const site = sites[stop.site];
      adjust.querySelector('span').textContent = site.label;
      slider.min = site.min;
      slider.max = site.max;
    }
    override = lastValue = undefined;
    bounds = null;
  }

  function arrive() {
    leg = null;
    flying.hidden = true;
    dialog.classList.remove('travelling');
    panel.inert = false;
    time = 0;
    dirty = true;
    present();
  }
  function visit(i) {
    if (!route[i]) return;
    const from = route[index], to = route[i];
    const interrupted = !!leg;
    index = i;
    ended = false;
    setPaused(paused);
    dirty = true;
    if (paused || reduced.matches || interrupted || from.position.distanceTo(to.position)<2) {
      city.stage.cut();
      arrive();
      return;
    }
    leg = {...flightPath(from,to,from.position,to.position),from,time:0};
    flying.hidden = false;
    flying.querySelector('b').textContent = to.site!==undefined ? to.location : to.group;
    dialog.classList.add('travelling');
    panel.inert = true;
    reading.hidden = true;
    prev.disabled = next.disabled = false;
    count.textContent = 'Flight to stop '+(index+1);
  }
  function toggle() {
    if (ended) visit(0);
    setPaused(!paused);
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
  reduced.addEventListener('change',()=>{
    if (reduced.matches) {
      setPaused(true);
      if (leg) arrive();
    }
    invalidate();
  },options);
  prev.onclick = ()=>visit(index-1);
  next.onclick = ()=>leg ? arrive() : visit(index+1);
  flying.querySelector('button').onclick = arrive;
  play.onclick = toggle;
  play.setAttribute('aria-keyshortcuts','P');
  play.title = 'Play or pause (P)';
  find('.fly').onclick = ()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if (e.target.closest('a')) setPaused(true);
  });
  dialog.addEventListener('keydown',e=>{
    if (draft.contains(e.target)) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.target===slider && e.key.startsWith('Arrow')) return;
    if (e.key==='ArrowLeft') prev.click();
    else if (e.key==='ArrowRight') next.click();
    else if (e.code==='KeyP') toggle();
    else return;
    e.preventDefault();
  });
  dialog.addEventListener('close',()=>{
    observer.disconnect();
    events.abort();
    dialog.remove();
    for (const site of sites) site.animate(0,site.value);
    finish(player.position.clone(),pose);
  },{once:true});
  document.body.append(dialog);
  setPaused(paused);
  hangar.hide();
  player.rig.visible = true;
  arrive();

  return rawDt=>{
    if (document.hidden) return;
    if (!opened) {
      dialog.showModal();
      opened = true;
    }
    if (!dialog.open || (paused && !dirty)) return;
    const dt = paused || dirty ? 0 : Math.min(rawDt,.25);
    dirty = false;
    if (leg) {
      leg.time += dt;
      if (leg.time>=leg.seconds) arrive();
    } else {
      time += dt;
      if (time>=readingTime(route[index])) {
        if (index+1<route.length) visit(index+1);
        else {
          ended = true;
          setPaused(true);
        }
      }
    }
    const stop = route[index];
    const progress = Math.min(1,time/readingTime(stop));
    const motion = reduced.matches ? 0 : dt;
    elapsed += motion;
    if (!leg) {
      const first = route.findIndex(s=>s.group===stop.group);
      const size = tabs.childElementCount;
      steps[groups.indexOf(stop.group)].style.setProperty('--played',100*(index-first+progress)/size+'%');
    }
    bounds ??= {...view.getBoundingClientRect().toJSON(),fullWidth:innerWidth,fullHeight:innerHeight};
    pose = pilot(motion,stop,stop.position,leg,bounds,reduced.matches);
    for (const [i,site] of sites.entries()) {
      site.group.visible = site.projection.visible = site.pad.distanceToSquared(player.position)<140**2;
      const showing = !leg && i===stop.site && !!site.read;
      const value = showing ? override ?? sampleValue(i,reduced.matches ? .6 : progress) : site.value;
      if (site.group.visible) site.animate(motion,value);
      if (showing && lastValue!==value) {
        reading.textContent = site.pages ? site.read(value) : (i===2 ? value+' innings' : site.label)+' · '+site.read(value);
        slider.value = value;
        slider.setAttribute('aria-valuetext',reading.textContent);
        lastValue = value;
      }
    }
    city.update(motion,elapsed);
    hall.update(motion,elapsed,selectedId,city.camera);
    city.transit.update(motion,player.position,false,pose.speed);
    city.render(elapsed,motion,player.position,player.rig);
  };
}
