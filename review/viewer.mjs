import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const models = ['sedan', 'metro'].map((n) =>
  readFileSync('public/models/transit/' + n + '.glb').toString('base64'),
);
const code = await build({
  bundle: true,
  write: false,
  minify: true,
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
const canvas=document.querySelector('canvas'),renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.01,80),orbit=new OrbitControls(camera,canvas)
orbit.enablePan=false;orbit.maxPolarAngle=Math.PI*.495
const sun=new T.DirectionalLight(0xffebd5,2.25)
sun.position.set(4,8,3);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
sun.shadow.normalBias=.012
scene.add(sun,new T.HemisphereLight(0xfff4ff,0xb8b7de,1.95))
const plane=new T.Mesh(new T.PlaneGeometry(80,80),new T.ShadowMaterial({opacity:.27}))
plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;scene.add(plane)
let active=0,playing=true
const items=[]
async function init(){
for(const data of ${JSON.stringify(models)}){
const {scene:model,animations}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,'')
model.traverse(o=>{if(o.isMesh)o.castShadow=!o.material.transparent})
model.scale.setScalar(items.length?.415:1)
scene.add(model)
const mixer=new T.AnimationMixer(model);mixer.clipAction(animations[0]).play()
items.push({model,mixer})
}
function reset(){
 orbit.target.set(0,.72,0);camera.position.set(5,3.2,7.5).sub(orbit.target).multiplyScalar(Math.max(.85,1.02/camera.aspect)).add(orbit.target)
 orbit.update()
}
function size(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);reset()}
function show(i){
 active=i
 items.forEach(({model},j)=>{model.visible=i===j;document.querySelectorAll('button')[j].classList.toggle('on',i===j)})
 reset()
}
const [car,train,pause,home]=document.querySelectorAll('button')
car.onclick=()=>show(0);train.onclick=()=>show(1);home.onclick=reset
pause.onclick=()=>{playing=!playing;pause.textContent=playing?'Pause':'Play'}
window.onresize=size;size();show(0)
const clock=new T.Clock()
renderer.setAnimationLoop(()=>{const dt=clock.getDelta();if(playing)items[active].mixer.update(Math.min(dt,.1));renderer.render(scene,camera)})
}
init().catch(e=>{document.querySelector('small').textContent=e.message;console.error(e)})
`,
  },
});
writeFileSync(
  'review/Transit.html',
  `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Arc City • Transit</title><style>body{margin:0;overflow:hidden;font:16px system-ui;color:#20283e;background:linear-gradient(#abb7d0,#f2d6c8)}header,footer{position:absolute;left:5%;right:5%}header{top:5%}footer{bottom:5%;text-align:center}b{letter-spacing:.16em}small{display:block;margin-top:10px}button{cursor:pointer;border:0;border-radius:30px;color:inherit;background:#ffffffab;padding:11px 17px;margin:2px;font-weight:600}.on{background:#20283e;color:white}</style><canvas></canvas><header><b>ARC CITY &nbsp; / &nbsp; TRANSIT</b><small>Drag to orbit · Scroll to zoom</small></header><footer><button>Sedan</button><button>Metro</button><button>Pause</button><button>Reset view</button></footer><script>${code.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`,
);
