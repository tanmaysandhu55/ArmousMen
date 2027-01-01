import { createContact } from './contact.js';
import * as T from 'three';
import { buildDistricts, inRange, scores } from './districts.js';
import './tour.css';

export function createTour(city,player,guide,dialog) {
  const sites = buildDistricts(city);
  const destination = new T.Vector3(), screen = new T.Vector3(), target = new T.Vector3();
  const marker = document.createElement('span');
  marker.id = 'flight-target';
  marker.hidden = true;
  guide.append(marker);
  const tracker = document.createElement('button');
  tracker.id = 'route-button';
  tracker.title = 'Cycle city destinations';
  guide.append(tracker);
  const flightHints = guide.querySelector('p');
  const controls = flightHints.textContent;

  const panel = document.createElement('div');
  panel.id = 'roof-demo';
  panel.innerHTML = `
    <div class="landmark-tabs" role="group"></div>
    <p></p>
    <div class="landmark-tools"></div>
    <label for="demo-input"></label> <output for="demo-input"></output>
    <input id="demo-input" type="range" min="0" step="1">
    <div class="sample"></div>
    <div class="demo-travel"><button>Track in flight</button><button>Land here</button></div>`;
  dialog.querySelector('section a').before(panel);
  const tabs = panel.querySelector('.landmark-tabs');
  const tools = panel.querySelector('.landmark-tools');
  const draft = createContact();
  const more = document.createElement('a');
  more.target='_blank';
  more.rel='noopener';
  panel.querySelector('.demo-travel').before(more,draft);
  const input = panel.querySelector('input');
  const [track,land] = panel.querySelectorAll('button');
  const output = panel.querySelector('output');
  const sample = panel.querySelector('.sample');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active, route = -1, nearby = -1, landing = false;
  const visited = new Set();
  let lastDistance;

  function setRoute(index) {
    route = index;
    marker.hidden = index < 0;
    tracker.textContent = (index < 0 ? 'City routes' : sites[index].project) + ' · M';
    tracker.style.setProperty('--route',sites[index]?.color || '#ffcc89');
    lastDistance = undefined;
  }
  const cycle = () => setRoute(route === sites.length-1 ? -1 : route+1);
  setRoute(-1);
  tracker.addEventListener('click',cycle);

  function change() {
    active.value = input.valueAsNumber;
    output.value = active.read(active.value);
    active.animate(0,active.value);
    for(let i=0;i<sample.children.length;i++) {
      sample.children[i].classList.toggle('included',i>=scores.length-active.value);
    }
  }
  input.addEventListener('input',change);
  track.addEventListener('click',() => {
    setRoute(sites.indexOf(active));
    dialog.close();
  });
  land.addEventListener('click',() => {
    landing = true;
    dialog.close();
  });

  function show(index) {
    active = sites[index];
    dialog.classList.toggle('show-demo',!!active);
    if (!active) return;
    dialog.style.setProperty('--accent',active.color);
    function selectPage(i) {
      const page = active.pages?.[i];
      dialog.querySelector('h3').textContent = page?.title ?? active.title;
      panel.querySelector('p').textContent = page?.text ?? active.description;
      tools.textContent = page?.tools.join(' · ') ?? '';
      draft.hidden = !page?.contact;
      more.hidden = !page?.link;
      if (page?.link) {
        more.href=page.link;
        more.textContent=page.action+' ↗';
      }
      Array.from(tabs.children).forEach((button,k)=>button.setAttribute('aria-pressed',k===i));
    }
    tabs.replaceChildren();
    tabs.hidden = !(active.pages?.length>1);
    if (!tabs.hidden) {
      tabs.setAttribute('aria-label',active.name);
      active.pages.forEach((page,i)=>{
        const button=document.createElement('button');
        button.textContent=page.label;
        button.onclick=()=>selectPage(i);
        tabs.append(button);
      });
    }
    selectPage(0);
    panel.querySelector('label').hidden = output.hidden = input.hidden = !active.read;
    panel.querySelector('label').textContent = active.label;
    if (active.read) {
      input.min=active.min;
      input.max=active.max;
      input.value=active.value;
    }
    sample.replaceChildren();
    if (index===2) {
      for(const runs of scores) {
        const cell = document.createElement('span');
        cell.textContent = runs;
        sample.append(cell);
      }
    }
    track.disabled = index===nearby;
    track.textContent = track.disabled ? 'On site' : 'Track in flight';
    if (active.read) change();
  }

  function exit() {
    if (landing) {
      // Spawn on the unoccupied southern apron with the display directly ahead.
      destination.copy(active.pad);
      destination.z += 7;
      // End boost/jet animations cleanly, but keep the plaza as the recovery point.
      const recovery = player.spawnPos.clone();
      player.reset(destination);
      player.spawnPos.copy(recovery);
      city.camera.position.copy(destination).add(new T.Vector3(1.5,3.3,5));
      city.camera.lookAt(active.pad.x,active.pad.y+2,active.pad.z);
      setRoute(-1);
      landing=false;
    }
    show(-1);
  }

  function update(dt) {
    const p=player.position;
    nearby=-1;
    for (let i=0;i<sites.length;i++) {
      const site=sites[i];
      const d=p.distanceToSquared(site.pad);
      site.group.visible = d < 240**2;
      site.projection.visible = d < (city.getQualityKey()==='low' ? 65 : 125)**2;
      if (site.projection.visible && !reduced.matches) site.animate(dt,site.value);
      if (inRange(p,site.pad)) {
        nearby=i;
        if (!visited.has(i)) {
          visited.add(i);
          flightHints.textContent = 'Rooftops visited ' + visited.size + '/' + sites.length + ' · ' + controls;
        }
        if (route===i) setRoute(-1);
      }
    }
    if (route<0) return;
    const site = sites[route];
    const distance = Math.round(site.pad.distanceTo(p));
    if (lastDistance!==distance) {
      marker.textContent = site.project + ' · ' + distance + ' m';
      lastDistance=distance;
    }
    const camera=city.camera;
    camera.updateMatrixWorld();
    screen.copy(site.pad);
    screen.y+=6;
    screen.applyMatrix4(camera.matrixWorldInverse);
    if (screen.z>=-.1) {
      screen.x = screen.x<0 ? -1 : 1;
      screen.y = 0;
    } else {
      screen.applyMatrix4(camera.projectionMatrix);
    }
    const scale = Math.max(1,Math.abs(screen.x)/.78,Math.abs(screen.y)/.6);
    marker.style.setProperty('--marker-x',(50+50*screen.x/scale)+'%');
    marker.style.top = (50-50*screen.y/scale)+'%';
    marker.style.setProperty('--bearing',Math.atan2(screen.x,screen.y)+'rad');
    marker.classList.toggle('offscreen',scale>1);
  }

  function render(dt,elapsed,shot) {
    const {camera} = city;
    active.group.visible = active.projection.visible = true;
    active.animate(reduced.matches ? 0 : dt,active.value);
    target.copy(active.pad);
    target.y+=1.85;
    camera.position.copy(target);
    camera.position.y += active===sites[1] ? 7.6 : 4.2;
    camera.position.z += active===sites[1] ? 9.92 : 11.77;
    camera.position.x += active===sites[1] ? 3 : 0;
    camera.lookAt(target);
    camera.fov=2*Math.atan(1.15*Math.tan(shot.fov*Math.PI/360))*180/Math.PI;
    camera.setViewOffset(innerWidth,innerHeight,shot.offsetX,shot.offsetY,innerWidth,innerHeight);
    const visible=player.rig.visible;
    player.rig.visible=false;
    city.render(elapsed,0,target,player.rig);
    player.rig.visible=visible;
  }

  return { show,exit,update,render,cycle,sites,get nearby(){return nearby;},get active(){return !!active;} };
}
