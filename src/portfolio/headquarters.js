import { exhibits, frameExhibit, nearbyExhibit, PROJECTS } from './exhibits.js';
import { mountMurals } from './murals.js';
import { createSubway } from '../arcCity/subway.js';
import { skyControl } from './skyControl.js';
import { createAura } from './aura.js';
import { createTour } from './tour.js';
import './headquarters.css';

function button(label, onClick) {
  const element = document.createElement('button');
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}

export function createHeadquarters(city, player, suspendFlight) {
  const { camera } = city;
  const murals = mountMurals(city.scene);
  const guide = document.querySelector('#flight-guide');
  skyControl(guide,city);
  const subway=createSubway(city,suspendFlight,guide);
  const aura = createAura(suspendFlight);
  const visit = guide.querySelector('#visit-hq');
  const prompt = visit.querySelector('span');
  const dialog = document.createElement('dialog');
  dialog.id = 'spire-hq';
  dialog.setAttribute('aria-label','Arc Spire headquarters');
  dialog.innerHTML = `
    <header>
      <strong>Arc Spire</strong>
      <nav aria-label="Exhibits"></nav>
      <form method="dialog"><button>Back to flight <kbd>Esc</kbd></button></form>
    </header>
    <div class="hq-view" aria-hidden="true"></div>
    <article>
      <p class="hq-caption"></p>
      <h2></h2>
      <p class="hq-subtitle"></p>
      <div class="hq-options" role="group"></div>
      <section aria-live="polite" aria-atomic="true">
        <h3></h3><p></p><ul></ul>
        <button class="demo-launch">View rooftop demo ↗</button>
        <a target="_blank" rel="noopener"></a>
      </section>
      <label class="city-directory">City directory<select><option value="">Choose a destination</option></select></label>
      <footer><a href="./Tanmay-Sandhu-Resume.pdf" download>Résumé ↓</a>
        <a href="https://github.com/tanmaysandhu55" target="_blank" rel="noopener">GitHub ↗</a>
        <a href="mailto:tanmaysandhu55@gmail.com">Email ↗</a></footer>
    </article>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const view = find('.hq-view');
  const choices = find('.hq-options');
  const tabs = exhibits.map((bay,i) => button(bay.name, () => selectBay(i)));
  find('nav').append(...tabs);
  let nearby = -1, current = PROJECTS;
  const selected = exhibits.map(() => 0);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let shot, fromX, progress, dirty;
  const saved = camera.clone(false);
  const tour = createTour(city,player,guide,dialog);
  const demo = find('.demo-launch');
  const directory = find('.city-directory select');
  tour.sites.forEach((site,i)=>directory.add(new Option(site.name,String(i))));
  directory.onchange = ()=>{
    if (directory.value==='') return;
    const index = Number(directory.value);
    if (!tour.sites[index].pages) selected[PROJECTS]=index;
    startDemo(index);
  };
  function startDemo(index = selected[PROJECTS], page = 0) {
    const site = tour.sites[index];
    directory.value=String(index);
    tour.show(index,page);
    find('.hq-caption').textContent = tour.sites[index].name;
    find('h2').textContent = tour.sites[index].project;
    find('.hq-subtitle').textContent = site.category ? '' : 'Rooftop demo';
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',exhibits[i].name===(site.category ?? 'Projects')));
    find('article').scrollTop = 0;
    reframe();
    const control = find('#demo-input:not([hidden])') ||
      find('.landmark-tabs button[aria-pressed=true]') || find('.tower-message:not([hidden]) a') || directory;
    control.focus({preventScroll:true});
  }
  demo.addEventListener('click',()=>startDemo());

  function pick(i) {
    demo.hidden = current !== PROJECTS;
    selected[current] = i;
    const item = exhibits[current].items[i];
    Array.from(choices.children).forEach((child,j) => child.setAttribute('aria-pressed', i === j));
    find('h3').textContent = item.title;
    find('section p').textContent = item.text;
    find('ul').replaceChildren(...item.tools.map(label => {
      const li = document.createElement('li');
      li.textContent = label;
      return li;
    }));
    const link = find('section > a');
    link.hidden = !item.link;
    if (item.link) {
      link.href = item.link;
      link.textContent = item.action + ' ↗';
    }
    if (current === PROJECTS) {
      murals.showProject(i);
      dirty = true;
    }
  }

  function reframe() {
    const bounds = view.getBoundingClientRect();
    shot = frameExhibit(exhibits[current],innerWidth,innerHeight,bounds);
    dirty = true;
  }

  function selectBay(i, initial = false) {
    const bay = exhibits[i];
    initial ||= tour.active;
    tour.show(-1);
    directory.value='';
    fromX = initial ? bay.x : camera.position.x;
    progress = initial || reducedMotion.matches ? 1 : 0;
    current = i;
    tabs.forEach((tab,j) => tab.setAttribute('aria-pressed', j === current));
    find('.hq-caption').textContent = '0' + (i+1) + '   /   ' + bay.name;
    find('h2').textContent = bay.title;
    find('.hq-subtitle').textContent = bay.subtitle;
    choices.setAttribute('aria-label',bay.name);
    choices.replaceChildren(...bay.items.map((item,j) => button(item.label, () => pick(j))));
    pick(selected[current]);
    find('article').scrollTop = 0;
    reframe();
  }

  function open(stop) {
    if (dialog.open || guide.hidden) return;
    suspendFlight();
    saved.copy(camera,false);
    guide.hidden = true;
    dialog.showModal();
    if (stop) {
      showStop(stop);
    } else if (tour.nearby >= 0) {
      if (!tour.sites[tour.nearby].pages) selected[PROJECTS] = tour.nearby;
      selectBay(PROJECTS,true);
      startDemo(tour.nearby);
    } else {
      selectBay(nearby === -1 ? current : nearby,true);
      tabs[current].focus();
    }
    murals.group.visible = true;
    city.stage.cut();
  }
  function showStop(stop) {
    if (stop.site!==undefined) {
      const site = tour.sites[stop.site];
      if (!site.pages) selected[PROJECTS] = stop.site;
      const page = site.pages?.findIndex(item=>item.label===stop.label) ?? 0;
      startDemo(stop.site,page);
    } else {
      selected[stop.bay] = stop.tab;
      selectBay(stop.bay,true);
      choices.children[stop.tab].focus({preventScroll:true});
    }
  }
  guide.append(aura.launcher(open));
  find('header form').before(aura.launcher(showStop));
  visit.addEventListener('click',()=>open());
  dialog.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input,textarea,select')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      selectBay((current + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length);
      tabs[current].focus();
    }
  });
  dialog.addEventListener('close', () => {
    // Keep any resize that happened while the visitor was reading.
    saved.aspect = camera.aspect;
    camera.copy(saved,false);
    camera.updateProjectionMatrix();
    tour.exit();
    city.stage.cut();
    guide.hidden = false;
    shot = null;
  });
  window.addEventListener('resize', () => { if (dialog.open) reframe(); });

  return {
    open, aura,
    sites: tour.sites,
    showProject: murals.showProject,
    cycleRoute: tour.cycle,
    get active() { return !!shot || subway.active; },
    approach(dt) {
      const p = player.position;
      const previous = tour.nearby;
      tour.update(dt);
      murals.group.visible = p.z > -34 && p.x*p.x + (p.z+34)**2 + (p.y-11)**2 < 300**2;
      const next = nearbyExhibit(p);
      if (next === nearby && previous === tour.nearby) return;
      nearby = next;
      prompt.textContent = tour.nearby >= 0 ? 'View ' + tour.sites[tour.nearby].project
        : nearby === -1 ? 'Visit Arc Spire' : 'View ' + exhibits[nearby].name;
    },
    render(dt, elapsed) {
      if (subway.active) return subway.render(dt,elapsed);
      if (tour.active) return tour.render(Math.min(dt,.08),elapsed,shot);
      if (!dirty && progress === 1) return;
      progress = Math.min(1,progress + dt / .52);
      const t = progress * progress * (3 - 2 * progress);
      camera.position.set(fromX + (shot.x - fromX)*t,shot.y,shot.z);
      camera.rotation.set(0,0,0);
      camera.fov = shot.fov + Math.sin(t*Math.PI)*6;
      camera.setViewOffset(innerWidth,innerHeight,shot.offsetX,shot.offsetY,innerWidth,innerHeight);
      const visible = player.rig.visible;
      player.rig.visible = false;
      city.render(elapsed,0,camera.position,player.rig);
      player.rig.visible = visible;
      dirty = false;
    },
  };
}
