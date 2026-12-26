// Build a self-contained turntable with "node review/bot-preview.mjs".
import fs from 'node:fs';
import { build } from 'esbuild';

const entry = `
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {BotModels,poseBot} from './src/game/botRig.js'
import {ENEMY_TYPES} from './src/game/combatConfig.js'
const field=id=>document.getElementById(id)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.05,80)
const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
renderer.setPixelRatio(Math.min(1.5,devicePixelRatio))
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.outputColorSpace=T.SRGBColorSpace
field('stage').append(renderer.domElement)
const controls=new OrbitControls(camera,renderer.domElement)
controls.enablePan=false
controls.minDistance=3
controls.maxDistance=18
controls.enableDamping=true
camera.position.set(-2.4,1.1,7.7)
const resize=()=>{
 const {clientWidth:w, clientHeight:h}=field('stage')
 camera.aspect=w/h
 camera.updateProjectionMatrix()
 renderer.setSize(w,h)
}
resize()
window.addEventListener('resize',resize)
scene.add(new T.HemisphereLight(0xc7ddff,0x957caa,2.2))
function sun(c,i,x,y,z){
 const l=new T.DirectionalLight(c,i)
 l.position.set(x,y,z)
 scene.add(l)
}
sun(0xffe6c3,3.4,-4,6,4)
sun(0x81d8ff,4.3,4,3,-4)
sun(0xff9062,1.3,1,-2,3)
const bank=new BotModels()
const bots=['scout','interceptor','gunship','dreadnought'].map((type,i)=>{
 const cfg=ENEMY_TYPES[type],bot=bank.create(type,cfg)
 const mesh=new T.Group()
 mesh.scale.setScalar(2/cfg.radius)
 mesh.add(bot.group)
 const sphere=new T.Mesh(new T.SphereGeometry(cfg.radius,24,16),new T.MeshBasicMaterial({color:0x5be8ff,wireframe:true,transparent:true,opacity:.21,depthWrite:false}))
 mesh.add(sphere)
 scene.add(mesh)
 return {cfg,mesh,bot,sphere,vel:new T.Vector3(),stunTimer:0,orbitAngle:i}
})
let time=0,prev=0
field('model').onchange=field('pose').onchange=()=>{time=0}
const farCamera={position:new T.Vector3(0,0,400)}
renderer.setAnimationLoop(now=>{
 const dt=Math.min(.05,(now-prev)/1000)
 prev=now
 time+=dt
 const index=field('model').selectedIndex
 bots.forEach((e,i)=>e.mesh.visible=i===index)
 const e=bots[index],state=field('pose').value
 const wind=index<2 ? .42 : .55
 const t=time%1.75
 e.sphere.visible=field('sphere').checked
 e.vel.set(state==='Move'?Math.sin(time*2)*e.cfg.speed:0,0,0)
 e.warningActive=state==='Attack'&&t<wind
 if(state==='Attack'&&t>=wind&&t-dt<wind)e.bot.kick=1
 e.hitRecoil=state==='Hit'?Math.max(0,1-t*5):0
 e.bot.armor.material.emissive.setScalar(e.hitRecoil*1.35)
 e.mesh.rotation.x=-e.hitRecoil*.32
 e.mesh.rotation.z=.28*e.hitRecoil*Math.sin((1-e.hitRecoil)*8)
 poseBot(e,dt,field('far').checked?farCamera:camera)
 const tris=(e.bot.armor.geometry.index.count+e.bot.lights.geometry.index.count)/3
 const label=tris.toLocaleString()+' triangles   /   '+e.cfg.radius+' m hit radius'
 if(field('stats').textContent!==label)field('stats').textContent=label
 controls.update()
 renderer.render(scene,camera)
})
`;
const result = await build({
  stdin: { contents: entry, resolveDir: process.cwd() },
  bundle: true,
  write: false,
  minify: true,
  legalComments: 'inline',
});
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(
  'out/BotPreview.html',
  `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Iron Men | Bot inspection</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#080e1b;color:#eaf4ff;font:15px system-ui;display:grid;grid-template-rows:auto 1fr auto;height:100dvh}
header,footer{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:18px 4vw;border-block:1px solid #27334a}strong{letter-spacing:.11em;margin-right:auto}
select{background:#152139;color:white;border:1px solid #3c516c;padding:9px 14px;border-radius:7px;font:inherit}
#stage{position:relative;background:radial-gradient(ellipse,#263959,transparent 72%);min-height:220px}
canvas{position:absolute;inset:0}footer{justify-content:space-between;color:#97aacb}#stats{color:#82e1ff;font:14px monospace;white-space:pre}
</style>
<header><strong>IRON MEN &nbsp; / &nbsp; ROBOT LAB</strong>
<select aria-label="Bot" id="model"><option>Vulture Drone</option><option>Razor Wing</option><option>Siege Gunship</option><option>Dreadnought Carrier</option></select>
<select aria-label="Pose" id="pose"><option>Idle</option><option>Move</option><option>Attack</option><option>Hit</option></select>
<label><input type="checkbox" id="sphere"> Hitbox</label>
<label><input type="checkbox" id="far"> Distant model</label></header>
<div id="stage"></div><footer><span>Drag to rotate · Scroll to zoom</span><span id="stats"></span></footer>
<script>${result.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`,
);
