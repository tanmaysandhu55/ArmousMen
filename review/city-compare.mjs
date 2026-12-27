import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleet } from '../src/arcCity/mobility.js';
const combatShot = process.argv[2] === 'combat';
const palmShot = process.argv[2] === 'palm';
const lighting = combatShot || palmShot || process.argv[2] === 'lighting';
const worldLook = process.argv[2] === 'world';
const atmosphere = worldLook || process.argv[2] === '3';
const waterfront = process.argv[2] === 'water';
const phase = lighting ? 'Lighting' : atmosphere ? 3 : waterfront ? 'Waterfront' : process.argv[2] === '2' ? 2 : 1;
const shots = worldLook
  ? [[226,3.4,-164,226,5,-58],[132,125,110,25,60,-65],[-328,62,-245,-268,40,-325]]
  : lighting
  ? [[132,128,110,.53,-.29],[132,128,110,.53,-.29]]
  : atmosphere
  ? [[226,10,-164,226,6,5],[132,125,110,25,60,-65],[-175,58,98,-213,0,194]]
  : waterfront
  ? [
      [-175, 66, 99, 2.76, -0.5],
      [90, 44, 115, -2.74, -0.39],
    ]
  : [
      [25, 148, -146, -2.68, -0.42],
      [132, 152, 105, 0.53, -0.29],
    ];
if (phase === 2) shots.push([230, 109, -132, -2.45, -0.58]);
if (combatShot) shots.push(...shots);
const title = worldLook ? 'Dusk' : combatShot ? "Combat" : palmShot ? "Palm" : lighting ? "Lighting" : waterfront ? 'Waterfront' : 'Phase ' + phase;
const revision = worldLook ? 'a0d3dca' : combatShot ? '7efc540' : palmShot ? '3496a54' : lighting ? '2fd63c8' : atmosphere ? '4bb8103' : waterfront ? '37a44fa' : phase === 2 ? '93a30b4' : '4ac72d9';
const old = (file) => execFileSync('git', ['show', revision + ':' + file], { encoding: 'utf8' });
const vehicles = atmosphere || lighting
  ? [...fleet, 'metro'].map((name) => fs.readFileSync('public/models/transit/' + name + '.glb', 'base64'))
  : [];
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
${combatShot ? "import {combatView,combatShot} from './review/combatScenes.js'" : ""}
${palmShot || combatShot ? "import {CombatManager} from './src/game/enemies.js'" : ""}
import {VFXManager} from './src/game/vfx.js'
import {ARMOR_PRESETS} from './src/game/armors.js'
import {CHARACTER_PHYSICS_CONFIG} from './src/game/physics.js'
import {MultiverseController} from './src/game/multiverse.js'
${legacyCamera ? '' : "import {frameFlight} from './src/game/flightCamera.js'"}
${atmosphere || lighting ? "import {createTransit} from './src/arcCity/transit.js';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';" : ''}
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
const palmShot=${palmShot}
const sound=new Proxy({}, {get:()=>()=>{}})
const combatDemo=${combatShot}
const combat=(palmShot||combatDemo)?new CombatManager(scene,vfx,sound,null,null,city.stage):null
const lighting=${lighting}
const dt=1/60, physics=null, elapsed=12, ultCamWeight=0, camLagVec=new THREE.Vector3()
const actor={root:player.rig, feet:[new THREE.Vector3(),new THREE.Vector3()],action:{mode:'air'}}
const shots = ${JSON.stringify(shots)}
let transit
if (${atmosphere || lighting}) {
  const models = await Promise.all(${JSON.stringify(vehicles)}.map(async encoded => {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
    return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, '')).scene
  }))
  transit = await createTransit(scene,camera,null,models)
  for(let i=0;i<720;i++)transit.roadStep(dt,camera.position)
}
for (const [id,[x,y,z,yaw,pitch]] of shots.entries()){
const pos=new THREE.Vector3(x,y,z)
if (transit && !lighting) {
  player.rig.visible=false
  camera.fov=65
  camera.updateProjectionMatrix()
  camera.position.copy(pos)
  camera.lookAt(yaw,pitch,shots[id][5])
  camera.updateMatrixWorld()
  transit.update(0,pos,true)
} else {
player.reset(pos); player.respawnAnimTimer=0;player.visorDropTimer=0;player.jetFlight=true;player.grounded=player.wasGrounded=false
player.yaw=player.facingYaw=player.prevFacingYaw=yaw;player.pitch=pitch
if(palmShot){player.aimArmTimer=2;player.repulsorSide='R'}
player.velocity.set(0,0,-49).applyEuler(new THREE.Euler(pitch,yaw,0,'YXZ'))
for(let i=0;i<65;i++) {player.fixedStep(dt,{forward:true},camera,[]);player.applyInterpolation(1)}
player.position.copy(pos);player.currPhysicsPos.copy(pos);player.root.updateMatrixWorld(true);vfx.clear()
actor.feet.forEach(p=>p.copy(pos))
camera.fov=65;camera.updateProjectionMatrix();camera.position.copy(pos)
if(id===1 && !lighting){
camera.position.add(new THREE.Vector3(.66,.72,7.7).applyEuler(new THREE.Euler(pitch,yaw,0,"YXZ")))
camera.rotation.set(pitch,yaw,0,"YXZ")
} else for(let i=0;i<70;i++) {
${cameraStep}
}
}
if(lighting){
  if(id===1)camera.position.lerp(pos.clone().add(new THREE.Vector3(0,1.4,0)),.3)
  camera.updateMatrixWorld(true)
  transit.update(0,pos,true)
}
const center=pos.clone().add(new THREE.Vector3(0,1,0))
const dir=camera.getWorldDirection(new THREE.Vector3())
if(combatDemo)combatView(camera,pos,dir,id)
if(palmShot){
  const side=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion)
  camera.position.copy(center).addScaledVector(dir,-4).addScaledVector(side,id===0?6:7)
  camera.lookAt(center.clone().addScaledVector(dir,4))
  camera.updateMatrixWorld(true)
}
function emit(shot){
  if(combatDemo){
    combatShot(shot,player,combat,vfx,camera,dir,sound)
    return
  }
  if(palmShot){
    combat.clear()
    player.alternateHand=true
    const start=player.getMuzzleWorldPos(false,true)
    const palm=player.parts.armR.palmGlow
    const to=center.clone().addScaledVector(dir,13).add(new THREE.Vector3(0,1.75,0))
    const heading=to.clone().sub(start).normalize()
    combat.spawnEnemy('scout',to)
    combat.fireRepulsor(start,heading,player.vfxProfile?.blastColor || player.armor.colors.glow,10,false,palm)
    seed=918
    combat.update(shot===0?.025:.055,player,city.spireCenter,camera,sound)
    return
  }
  if(shot===0){
    const muzzle=player.getMuzzleWorldPos(true)
    const end=camera.localToWorld(new THREE.Vector3(0,0,-48))
    vfx.spawnBeam(muzzle,end,'#5ce1ff',.27,.19)
    vfx.spawnMuzzleFlash(muzzle,'#5ce1ff',.78)
    vfx.spawnRing(muzzle.clone().lerp(end,.035),'#5ce1ff',3.1,.2,end)
    vfx.spawnAnamorphicFlare(muzzle,'#5ce1ff',3.2,.13,camera.position)
  }else vfx.spawnExplosion(camera.localToWorld(new THREE.Vector3(6,1,-15)),'#ff8833',.86,18)
}
for(let world=0;world<3;world++){
mv.reset()
mv.triggerShift(pos,world)
mv.update(3,elapsed,null,camera)
vfx.clear();city.update(dt,elapsed,1)
if(lighting){
  seed=2371+id
  emit(id)
  if(!combatDemo)vfx.update(palmShot?.025:id===0?.045:.12)
}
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
}
if((lighting || ${worldLook}) && id===shots.length-1){
  // A short fixed-workload sample. No image readbacks in the timed window.
  mv.reset();vfx.clear();seed=12411
  const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  const metrics=document.createElement('p')
  document.getElementById('metrics').append(metrics)
  const prefix='${before ? 'Before' : 'After'}'
  metrics.textContent=prefix+' / Measuring...'
  let start=0,end=0,calls=0,triangles=0
  for(let i=-30;i<120;i++){
    const time=await next()
    if(i===0)start=time
    if(combatDemo){
      if(i%30===0)emit(0)
      else {
        vfx.update(dt)
        combat.update(dt,player,city.spireCenter,camera,sound)
        vfx.effects?.present(player,combat,vfx,dt)
      }
    }else if(palmShot){
      if(i%30===0)emit(0)
      else combat.update(dt,player,city.spireCenter,camera,sound)
    }else if(lighting && i%30===0){emit(0);emit(1)}
    if(!combatDemo)vfx.update(dt)
    transit.update(dt,pos)
    mv.update(dt,elapsed+i*dt,null,camera)
    city.update(dt,elapsed+i*dt,1)
    city.render(elapsed+i*dt,dt,pos,actor)
    if(i>=0){
      calls+=renderer.info.render.calls
      triangles+=renderer.info.render.triangles
    }
  }
  end=await next()
  metrics.textContent=prefix+' / '+(120000/(end-start)).toFixed(1)+' FPS / '+Math.round(calls/120)+' draw calls / '+Math.round(triangles/120).toLocaleString()+' triangles per frame'
}
}

renderer.dispose()
if(${worldLook}) renderer.forceContextLoss()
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
    // The standalone comparison embeds its models and has no Vite audio loader.
    define: { 'import.meta': '{}' },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'es2022',
    loader: { '.ktx2': 'dataurl', '.webp': 'dataurl', '.frag': 'text', '.vert': 'text', '.glsl': 'text' },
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
<p>${worldLook ? 'Compare the wet avenue, central skyline and outer towers across all three worlds. Each pair uses the same camera and traffic time. Keep the tab visible for the 120-frame render sample with traffic. It excludes combat and player physics.' : combatShot ? 'Compare a missile salvo, missile impact, Unibeam and Singularity across three worlds. Keep this tab visible for the 120-frame sample. It includes repeated salvo setups and omits full gameplay physics.' : palmShot ? 'View 1 shows the palm shot in flight. View 2 shows contact with a scout. Keep the tab visible for the 120-frame rendering sample. This scene omits full wave AI and physics.' : lighting ? 'Compare the Unibeam and explosion in all three worlds. Keep this tab visible for the 120-frame render sample with traffic and effects. Full gameplay also runs AI and physics.' : atmosphere ? 'Compare the eastern avenue, downtown skyline and river in each world. Both cameras use identical angles and a fixed traffic simulation time.' : waterfront ? 'Compare the river crossing and the mouth of the bay from matching camera positions in each world.' : phase === 2 ? 'Compare the waterfront, downtown and the eastern towers from matching camera positions in each world.' : 'View 1 compares the follow cameras over the waterfront with identical flight inputs. View 2 locks both cameras at the same position and angle over downtown.'} Gameplay overlays are hidden.</p><div id="metrics"></div>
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
