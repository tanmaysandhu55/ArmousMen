import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Script } from 'node:vm';
import { createHintTimer } from '../src/game/controls.js';

// Layer each version's real HUD over the corresponding software-rendered scene.
const checkpoint = 'b837aa0';
function snapshot(version) {
  const read = (file) =>
    version === 'before'
      ? execFileSync('git', ['show', checkpoint + ':' + file], { encoding: 'utf8' })
      : fs.readFileSync(file, 'utf8');
  const page = read('index.html');
  const block = (id, end) =>
    page.slice(page.indexOf('<div id="' + id + '"'), page.indexOf(end)).replace('class="hidden"', '');
  const markup = block('hud-reticle', '<!-- Sky-Dome') + block('hud', '<!-- Title / Armory');
  const doc = `<!doctype html><meta charset="utf-8"><style>${read('src/style.css')}
    body { background-size:cover } #hud-quality-btn {pointer-events:none}
    </style><div id="app" style="background:none">${markup}</div>`;
  const scenes = [1, 2].map(
    (id) =>
      'data:image/png;base64,' +
      fs.readFileSync('review/phase4-' + version + '-' + id + '.png', 'base64'),
  );
  return { doc, scenes };
}
const data = [snapshot('before'), snapshot('after')];
const main = fs.readFileSync('src/main.js', 'utf8');
const radar = main.slice(main.indexOf('function drawRadar()'), main.indexOf('function updateRivalHud('));
const script = `
const data = ${JSON.stringify(data)};
${createHintTimer.toString()}
function paintRadar(radarCtx){
 const player={yaw:.53,position:{x:132,z:110}};
 const city={spireCenter:{x:0,z:0},stage:{u:{sun:{value:{x:.49,z:-.84}}}}};
 const combat={enemies:[]};
 ${radar}
 drawRadar();
}
const frames = [...document.querySelectorAll('iframe')];
const timers=[];
let view=0;
function select(i) {
 view=i;
 document.querySelectorAll('[data-shot]').forEach((b,j)=>b.setAttribute('aria-pressed', i===j));
 frames.forEach((frame,j)=>{
  const doc=frame.contentDocument;
  if(!doc?.getElementById('hud')) return;
  doc.body.style.backgroundImage='url('+data[j].scenes[i]+')';
  doc.getElementById('reticle-mode-tag').textContent=i?'REPULSOR':'UNIBEAM';
  doc.getElementById('hud-flight-mode').textContent=i?'SUPERSONIC':'JET FLIGHT';
  doc.getElementById('hud-speed-val').textContent=i?'54.0':'16.9';
  doc.getElementById('slot-unibeam').classList.toggle('cooling',!i);
  doc.getElementById('cd-unibeam').style.width=i?'100%':'8%';
 });
}
const show=()=>timers.forEach(t=>t.show());
function handle(e){if(e.code==='KeyH'&&!e.repeat)show()}
window.addEventListener('keydown',handle);
document.querySelector('#help').onclick=show;
document.querySelectorAll('[data-shot]').forEach((b,j)=>b.onclick=()=>select(j));
frames.forEach((frame,j)=>{
 frame.onload=()=>{
  const doc=frame.contentDocument;
  doc.addEventListener('keydown',handle);
  doc.getElementById('pointer-hint').classList.add('hidden');
  doc.getElementById('hud-guard').classList.add('idle-hint');
  doc.getElementById('hud-flight-mode').classList.add('jet');
  paintRadar(doc.getElementById('radar-canvas').getContext('2d'));
  if(j){
    const timer=createHintTimer(doc.getElementById('hud'));
    timer.show();timer.advance(10);timers.push(timer);
  }
  select(view);
 };
 frame.srcdoc=data[j].doc;
 const resize=()=>frame.style.transform='scale('+frame.parentElement.clientWidth/1280+')';
 new ResizeObserver(resize).observe(frame.parentElement);
 resize();
});
let prev=performance.now();
function tick(now){
 timers.forEach(t=>t.advance((now-prev)/1000));prev=now;
 requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
`;
new Script(script);
const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Iron Men | Screen clarity</title>
<style>
body{background:#090f20;color:#f2f6ff;font:15px system-ui;margin:3vw auto;width:94vw;max-width:2240px}
h1{font-size:clamp(22px,3vw,34px);margin:0}p{color:#b7c8dc;line-height:1.6}
nav{display:flex;flex-wrap:wrap;gap:8px}
button{background:#13203b;border:1px solid #385077;color:inherit;border-radius:7px;padding:10px 16px;font:600 14px system-ui;cursor:pointer}
button[aria-pressed=true],button:hover{background:#91eaff;color:#10182d}
main{display:grid;grid-template-columns:1fr 1fr;gap:16px}
section{min-width:0}h2{font-size:15px;color:#ffcd76;margin:20px 0 10px}
section div{width:100%;aspect-ratio:16/9;overflow:hidden;border-radius:9px}
iframe{border:none;transform-origin:top left;width:1280px;height:720px}
@media(max-width:1100px){main{grid-template-columns:1fr}}
</style>
<h1>Iron Men &nbsp; / &nbsp; Screen clarity</h1>
<p>Matching software renders with the game HUD and sample stats. Press H to show the updated controls for 10 seconds.</p>
<nav><button data-shot aria-pressed="true">Unibeam</button><button data-shot>Boost flight</button><button id="help">H &nbsp; Show controls</button></nav>
<main><section><h2>Before</h2><div><iframe title="Before"></iframe></div></section>
<section><h2>Phase 4</h2><div><iframe title="After"></iframe></div></section></main>
<script>${script.replaceAll('</script', '<\\/script')}</script></html>`;
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/CityPhase4.html', html);
