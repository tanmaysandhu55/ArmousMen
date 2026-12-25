import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const waterfront = process.argv[2] === 'water';
const phase = waterfront ? 'Waterfront' : process.argv[2] === '2' ? 2 : 1;
const shots = waterfront
  ? [
      [-175, 66, 99, 2.76, -0.5],
      [90, 44, 115, -2.74, -0.39],
    ]
  : [
      [25, 148, -146, -2.68, -0.42],
      [132, 152, 105, 0.53, -0.29],
    ];
if (phase === 2) shots.push([230, 109, -132, -2.45, -0.58]);
const title = waterfront ? 'Waterfront' : 'Phase ' + phase;
const revision = waterfront ? '37a44fa' : phase === 2 ? '93a30b4' : '4ac72d9';
const old = (file) => execFileSync('git', ['show', revision + ':' + file], { encoding: 'utf8' });
async function bundle(before) {
  const legacyCamera = before && phase === 1;
  const main = legacyCamera && old('src/main.js');
  const cameraStep = legacyCamera
    ? main.slice(
        main.indexOf('    // Smooth velocity-based camera lag'),
        main.indexOf('    if (player.hp <= 0 && !player.isDying)'),
      )
    : 'frameFlight(camera,player,physics,camLagVec,dt,elapsed,ultCamWeight)';
  const entry = `
import * as THREE from 'three'
import {createSwingverseWorld} from './src/game/swingverseWorld.js'
import {IronManPlayer} from './src/game/player.js'
import {VFXManager} from './src/game/vfx.js'
import {ARMOR_PRESETS} from './src/game/armors.js'
import {CHARACTER_PHYSICS_CONFIG} from './src/game/physics.js'
import {MultiverseController} from './src/game/multiverse.js'
${legacyCamera ? '' : "import {frameFlight} from './src/game/flightCamera.js'"}
async function capture(){
let seed=12411; Math.random=()=> (seed=Math.imul(seed,16807)>>>0)/4294967296;
const canvas=document.createElement("canvas")
canvas.style.cssText="position:absolute;left:-2000px;width:1280px;height:720px"
document.body.append(canvas)
const city=await createSwingverseWorld(canvas)
city.applyQuality('high')
const {scene,camera,renderer}=city

city.stage.resize(1280,720)
const vfx=new VFXManager(scene)
const player=new IronManPlayer(scene,vfx,new Proxy({}, {get:()=>()=>{}}))
const mv=new MultiverseController(scene,city.lights,city.stage.u,vfx)
player.applyArmor(ARMOR_PRESETS[0])
const dt=1/60, physics=null, elapsed=12, ultCamWeight=0, camLagVec=new THREE.Vector3()
const actor={root:player.rig, feet:[new THREE.Vector3(),new THREE.Vector3()],action:{mode:'air'}}
const shots = ${JSON.stringify(shots)}
for (const [id,[x,y,z,yaw,pitch]] of shots.entries()){
const pos=new THREE.Vector3(x,y,z)
player.reset(pos); player.respawnAnimTimer=0;player.visorDropTimer=0;player.jetFlight=true;player.grounded=player.wasGrounded=false
player.yaw=player.facingYaw=player.prevFacingYaw=yaw;player.pitch=pitch
player.velocity.set(0,0,-49).applyEuler(new THREE.Euler(pitch,yaw,0,'YXZ'))
for(let i=0;i<65;i++) {player.fixedStep(dt,{forward:true},camera,[]);player.applyInterpolation(1)}
player.position.copy(pos);player.currPhysicsPos.copy(pos);player.rig.updateMatrixWorld(true);vfx.clear()
actor.feet.forEach(p=>p.copy(pos))
camera.fov=65;camera.updateProjectionMatrix();camera.position.copy(pos)
if(id===1){
camera.position.add(new THREE.Vector3(.66,.72,7.7).applyEuler(new THREE.Euler(pitch,yaw,0,"YXZ")))
camera.rotation.set(pitch,yaw,0,"YXZ")
} else for(let i=0;i<70;i++) {
${cameraStep}
}
for(let world=0;world<3;world++){
mv.reset()
mv.triggerShift(pos,world)
mv.update(3,elapsed,null,camera)
vfx.clear();city.update(dt,elapsed,1)
city.render(elapsed,dt,pos,actor)
const url=canvas.toDataURL("image/png")
const label='${before ? 'Before' : 'After'} / '+mv.currentTheme.label+' / View '+(id+1)
const link=document.createElement('a')
link.href=url; link.download='${before ? 'before' : 'after'}-'+id+'-'+world+'.png'
link.textContent=label+' / Save PNG'
const img=new Image();img.src=url
const slot=document.querySelector('#shot'+(id*3+world)+'${before ? 'b' : 'a'}')
slot.append(link,img)
await new Promise(r=>setTimeout(r,30))
}}

renderer.dispose()
canvas.remove()
}
window.${before ? 'renderBase' : 'renderPhase'}=capture
`;
  const result = await build({
    plugins: before
      ? [
          {
            name: 'checkpoint',
            setup(b) {
              b.onLoad({ filter: /[.](js|vert|frag|glsl)$/ }, ({ path: source }) => {
                const file = path.relative(process.cwd(), source).split(path.sep).join('/');
                if (file.startsWith('src/'))
                  return { contents: old(file), loader: file.endsWith('.js') ? 'js' : 'text' };
              });
            },
          },
        ]
      : [],
    stdin: { contents: entry, resolveDir: process.cwd() },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'es2022',
    loader: { '.webp': 'dataurl', '.frag': 'text', '.vert': 'text', '.glsl': 'text' },
  });
  return result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}
const html = `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Arc City | ${title} comparison</title>
<style>
body{background:#0a1020;color:#e8f3ff;font:15px system-ui;margin:0 auto;padding:24px;max-width:2160px}
header{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap}
h1{font-size:26px}a{display:block;text-decoration:none;color:#9be8ff;margin:14px 0}
main{display:grid;grid-template-columns:1fr 1fr;gap:18px}
figure{margin:0;min-width:0}img{display:block;width:100%;border-radius:6px}pre{white-space:pre-wrap;color:#ff9999}
p{color:#9bb1d0}#progress{color:#acd6dd}
</style>
<header><h1>Arc City &nbsp; / &nbsp; ${title}</h1><span>HIGH &nbsp; / &nbsp; 1280 × 720 &nbsp; / &nbsp; WEBGL 2</span></header>
<p>${waterfront ? 'Compare the river crossing and the mouth of the bay from matching camera positions in each world.' : phase === 2 ? 'Compare the waterfront, downtown and the eastern towers from matching camera positions in each world.' : 'View 1 compares the follow cameras over the waterfront with identical flight inputs. View 2 locks both cameras at the same position and angle over downtown.'} These stills isolate the city and suit without gameplay overlays or combat.</p>
<div id="progress">Rendering the checkpoint...</div><pre></pre><main>
${Array.from({ length: shots.length * 3 }, (_, i) => '<figure id="shot' + i + 'b"></figure><figure id="shot' + i + 'a"></figure>').join('')}
</main>
<script>const report=console.error;console.error=(...args)=>{document.querySelector("pre").textContent+=args.join(" ");report(...args)}</script>
<script>${await bundle(true)}</script><script>${await bundle(false)}</script>
<script>
const label=document.getElementById("progress")
renderBase().then(()=>{label.textContent="Rendering ${title}...";return renderPhase()})
.then(()=>label.textContent="Choose a view label to save the PNG.").catch(e=>{label.textContent='Capture failed';console.error(e.stack)})
</script>`;
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(`out/City${title.replace(' ', '')}.html`, html);
