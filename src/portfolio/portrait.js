import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { finishSamurai } from '../game/samuraiFinish.js';

const ease = T.MathUtils.smootherstep;
const tau = Math.PI * 2;

function studio(renderer, scene) {
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room,.02).texture;
  scene.environmentIntensity = .62;
  room.dispose();
  pmrem.dispose();
  function lamp(color,power,x,y,z) {
    const light = new T.DirectionalLight(color,power);
    light.position.set(x,y,z);
    light.target.position.y = 1.4;
    scene.add(light, light.target);
    return light;
  }
  const key = lamp(0xfff8eb,2.2,-3,5,3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias = .002;
  Object.assign(key.shadow.camera,{left:-1,right:1,top:1,bottom:-1,near:.2,far:18});
  key.shadow.camera.updateProjectionMatrix();
  lamp(0xffffff,6,-3,4,-3);
  lamp(0x9cb3d0,.42,2,1,3);
  return lamp(0xff290f,12,2,3,-2);
}

// A small revolving skyline. Batch the illuminated edges and windows, so each
// additional building only adds vertices to the same three draw calls.
function projection(scene) {
  const city = new T.Group(), towers = new T.Group();
  const edges = [], windows = [], blocks = [];
  function tower(x,z,w,h) {
    blocks.push(new T.Matrix4().makeScale(2*w,h,2*w).setPosition(x,h/2,z));
    const corners = [[x-w,z-w],[x+w,z-w],[x+w,z+w],[x-w,z+w]];
    for (let i=0;i<4;i++) {
      const [a,b] = corners[i], [c,d] = corners[(i+1)%4];
      edges.push(a,0,b,a,h,b, a,h,b,c,h,d);
      for(let y=.015;y<h-.005;y+=.016) {
        windows.push(.8*a+.2*c,y,.8*b+.2*d, .2*a+.8*c,y,.2*b+.8*d);
      }
    }
  }
  tower(0,0,.034,.21);
  tower(0,0,.021,.254);
  edges.push(0,.254,0,0,.326,0);
  const heights = [.12,.06,.09,.155,.082,.054,.134,.072,.169,.088,.045,.1];
  heights.forEach((h,i)=>{
    const angle = i*tau/heights.length;
    const r = i%2 ? .126 : .084;
    tower(Math.cos(angle)*r,Math.sin(angle)*r,.017,h);
  });
  function lines(group,vertices,color,opacity) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    const material = new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false,toneMapped:false});
    group.add(new T.LineSegments(geometry,material));
  }
  // Keep the silhouette legible where the hologram crosses the silver shoulder.
  const blocksMesh = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    color:0x62280f,transparent:true,opacity:.59,toneMapped:false,polygonOffset:true,
    polygonOffsetFactor:1,polygonOffsetUnits:2,
  }),blocks.length);
  blocksMesh.renderOrder = -1;
  blocks.forEach((matrix,i)=>blocksMesh.setMatrixAt(i,matrix));
  towers.add(blocksMesh);
  lines(towers,edges,0xfff7d1,.94);
  lines(towers,windows,0xffbe65,.54);
  const rings = [];
  for (let i=0;i<120;i++) {
    const a = i*tau/120, b = (i+1)*tau/120;
    for (const r of [.157,.173]) {
      if (r>.16 && i%10<3) continue;
      rings.push(r*Math.cos(a),0,r*Math.sin(a),r*Math.cos(b),0,r*Math.sin(b));
    }
  }
  lines(city,rings,0xffdf94,1);
  city.add(towers);
  scene.add(city);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [at,color] of [[0,'#ffffed'],[.11,'#ffe395'],[.32,'#ff8a18a0'],[1,'#fa440000']]) gradient.addColorStop(at,color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  function flare() {
    const sprite = new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
    scene.add(sprite);
    return sprite;
  }
  const source = flare(), core = flare(), beacon = flare();
  const orbiters = [flare(),flare()];
  const light = new T.PointLight(0xff8726,0,.86);
  scene.add(light);
  const origin = new T.Vector3();
  return (hand,chest,time,power,height)=>{
    core.position.set(0,.14,.252).applyMatrix4(chest.matrixWorld);
    core.scale.setScalar(.102 + .028*Math.sin(3*time) + .078*power);
    core.material.opacity = .63 + .28*power;
    city.visible = source.visible = beacon.visible = power>0;
    for (const orb of orbiters) orb.visible = city.visible;
    light.intensity = power*.64;
    if (!city.visible) return;
    origin.set(0,-.078,.108).applyMatrix4(hand.matrixWorld);
    light.position.copy(origin);
    source.position.copy(origin);
    source.scale.setScalar(power*(.24+.02*Math.sin(9*time)));
    city.position.copy(origin);
    city.position.y += .038+.009*Math.sin(4*time);
    city.rotation.set(.24,1.2*time,0);
    city.scale.setScalar(power);
    towers.scale.y = height;
    for (const [i,orb] of orbiters.entries()) {
      const a = time*(i ? -2.8 : 1.6);
      orb.position.set(.169*Math.cos(a),0,.169*Math.sin(a));
      city.localToWorld(orb.position);
      orb.scale.setScalar(.056*power);
    }
    beacon.position.set(0,.326*height,0);
    city.localToWorld(beacon.position);
    beacon.scale.setScalar(.062*power*height);
  };
}

export async function startPortrait(art, profile, motion, canvas, context, onPower) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene:rig} = await loader.loadAsync(import.meta.env.BASE_URL+'models/samurai/Shogun.glb');
  const meshes = rig.children[0].children.filter(mesh=>mesh.isSkinnedMesh);
  const materials = Object.fromEntries(meshes.map(mesh=>[mesh.material.name,mesh.material]));
  finishSamurai({children:meshes},materials,'Shogun');
  materials.primary.color.set('#36383a');
  materials.secondary.color.set('#d2cbbc');
  materials.accent.color.set('#181a1e');
  materials.glow.color.set('#ff6721');
  materials.glow.emissive.set('#ff6721');
  rig.scale.y = .96;

  const renderer = new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(25,1,.02,50);
  const rim = studio(renderer,scene);
  const project = projection(scene);
  scene.add(rig);
  const joint = name=>rig.getObjectByName(name);
  const helmet = joint('helmet'), chest = joint('chest'), spine = joint('spine');
  const left = joint('shoulderL'), right = joint('shoulderR'), elbow = joint('elbowR'), palm = joint('handR');
  let spin = 0, boost = 0;
  function pose(time,t) {
    // Look up, open the stance, then raise the forearm before the city unfolds.
    const look = ease(t,.25,1.4)-ease(t,6.6,8.1);
    const stance = ease(t,.55,2)-ease(t,6.3,7.85);
    const arm = ease(t,.95,2.27)-ease(t,5.95,7.25);
    const bend = ease(t,.78,1.86)-ease(t,6.35,7.54);
    const power = ease(t,1.87,2.55)-ease(t,5.55,6.15);
    const rise = ease(t,2.4,3.36)-ease(t,5.18,5.86);
    const breathe = Math.sin(time*1.87);
    const follow = ease(t,2,3.36)-ease(t,5.24,6.05);
    rig.rotation.y = -.77+.47*stance+.024*Math.sin(time*1.15);
    spine.rotation.x = .014*breathe;
    chest.position.y = .36+.008*breathe;
    // Counter-rotate the neck through the torso turn, then glance at the palm.
    const gaze = -.32*(1-look)+.77*look+.43*follow;
    helmet.rotation.set(.13-.15*look+.06*follow,gaze-.47*stance,.035*look);
    left.rotation.z = -.13-.08*stance;
    right.rotation.set(-.91*arm,0,.13+.026*breathe);
    elbow.rotation.x = -.86*bend;
    camera.position.set(.03,1.71,3.15+.4*stance);
    camera.lookAt(0,1.79,0);
    rim.intensity = 12+5*power;
    materials.glow.emissiveIntensity = 2.25+.4*breathe+3*power;
    rig.updateMatrixWorld();
    project(palm,chest,time+spin,power,rise);
    renderer.render(scene,camera);
  }

  const mount = art.querySelector('.armour');
  function resize() {
    const size = Math.min(1024, Math.round(mount.clientWidth * Math.min(1.6,devicePixelRatio)));
    if (size && size!==canvas.width) renderer.setSize(size,size,false);
  }
  resize();
  pose(0,0);
  mount.append(canvas);
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  let frame, previous = 0, time = 0, t = 0, onScreen = true;
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (previous && now-previous<31) return;
    const dt = previous ? Math.min(.1,(now-previous)/1000) : 0;
    previous = now;
    spin += boost*dt;
    boost *= Math.exp(-3*dt);
    time += dt;
    if (t<2.4 && t+dt>=2.4) onPower();
    t = (t+dt)%11;
    pose(time,t);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous = 0;
    if (canvas.isConnected && onScreen && motion.matches && !document.hidden && !profile.open) frame = requestAnimationFrame(draw);
  }
  const visibility = new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;sync();});
  visibility.observe(art);
  function replay() {
    if (t>8) t=0;
    else if (t>2 && t<5.5) boost=6;
  }
  art.addEventListener('pointerenter',replay);
  art.addEventListener('pointerdown',replay);
  profile.addEventListener('toggle',sync);
  motion.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  canvas.addEventListener('webglcontextlost',()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    visibility.disconnect();
    art.removeEventListener('pointerenter',replay);
    art.removeEventListener('pointerdown',replay);
    profile.removeEventListener('toggle',sync);
    motion.removeEventListener('change',sync);
    document.removeEventListener('visibilitychange',sync);
    canvas.remove();
    renderer.dispose();
  });
  sync();
}
