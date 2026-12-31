import * as T from 'three';
import { Batch } from './geometry.js';
import { TAU, band, radial, metal, luminous, navy, brass, steel } from './metalwork.js';

// A cutaway armature around the defended core. The outer hoops turn on
// independent axes so the centre stays readable as the player flies past.
export function createNexus(scene, center) {
  const mount = new T.Group();
  mount.name = 'Arc Nexus';
  mount.position.copy(center);
  scene.add(mount);
  const healthy = new T.Color(0x5ce1ff), critical = new T.Color(0xff3b3b);
  const light = new T.PointLight(healthy, 4.5, 45, 1.5);
  const crystal = new T.Mesh(new T.OctahedronGeometry(1.59), new T.MeshStandardMaterial({
    color: 0x214966, metalness: 0.35, roughness: 0.18, emissive: healthy, emissiveIntensity: 0.82,
  }));
  crystal.scale.y = 1.38;

  const cage = new Batch(), seams = new Batch();
  function shell(batch, r, a, b, low, high, tint) {
    const point = (az, lat) => radial(r * Math.cos(lat), az, r * Math.sin(lat));
    for (let k = 0; k < 5; k++) {
      const u = low + k * (high-low) / 5, v = low + (k+1) * (high-low) / 5;
      batch.quad(point(a,u),point(a,v),point(b,v),point(b,u),tint);
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = i * TAU / 10;
    for (const side of [-1, 1]) {
      const lat = side * (i % 2 ? 0.28 : 0.58);
      shell(cage, 2.46, a, a+0.5, lat, side*1.41, i%2 ? navy : steel);
      shell(cage, 2.5, a, a+0.06, lat, side*1.41, brass);
      shell(seams, 2.5, a+0.06, a+0.5, lat, lat+side*0.045, 0xffffff);
    }
  }
  const shields = metal(cage), channels = luminous(seams);
  shields.add(channels);
  const track = new Batch(), marks = new Batch();
  for (let i = 0; i < 12; i++) {
    const a = i*TAU/12, b = a+TAU/12-0.045;
    band(track, 3.58, 4.16, 0, brass, a,b,6);
    band(track, 3.68, 4.06, 0.025, navy, a,b,6);
    band(marks, 3.73, 4.02, 0.04, 0xffffff, a,a+0.035,1);
    for (let j = 0; j < 6; j++) {
      const p = a+(b-a)*j/6, q = a+(b-a)*(j+1)/6;
      track.quad(radial(4.16,p,0),radial(4.16,q,0),radial(4.16,q,-0.18),radial(4.16,p,-0.18),navy);
      marks.quad(radial(4.17,p,-0.05),radial(4.17,q,-0.05),radial(4.17,q,-0.12),radial(4.17,p,-0.12),0xffffff);
    }
  }
  const orbit = metal(track), ticks = luminous(marks);
  orbit.add(ticks);
  const meridian = new T.Mesh(new T.TorusGeometry(2.96,0.048,6,64), new T.MeshBasicMaterial({color: 0xffce81}));
  const stream = new Batch();
  for (let i = 0; i < 36; i++) {
    const a = i * 2.4, r = 0.35 + (i % 7) * 0.11;
    const y = i * 13.6 / 36;
    const p = radial(r,a,y);
    const size = i % 3 ? 0.027 : 0.046;
    stream.rod(radial(r,a,y-0.12),p,0.002,0xb8ffff,4,size,false);
    stream.rod(p,radial(r,a,y+0.12),size,0xffffff,4,0.002,false);
  }
  // The helix rotates as a single mesh inside the open pylon.
  const motes = luminous(stream);
  motes.position.y = -18.02;
  mount.add(light, crystal, shields, orbit, meridian, motes);

  function update(dt, elapsed, hp, quality, eye) {
    const near = !eye || eye.distanceToSquared(center) < 210 ** 2;
    meridian.visible = near && quality !== 'low';
    ticks.visible = channels.visible = near;
    motes.visible = meridian.visible;
    motes.rotation.y = -elapsed * 0.69;
    crystal.rotation.y += dt * 0.94;
    shields.rotation.y -= dt * 0.36;
    orbit.rotation.set(0.25 + 0.12*Math.sin(elapsed*0.7), elapsed*0.43, 0.42, 'ZXY');
    meridian.rotation.set(0.3, elapsed*0.62, 0);
    light.color.lerpColors(critical, healthy, T.MathUtils.clamp(hp, 0, 1));
    crystal.material.emissive.copy(light.color);
    crystal.material.emissiveIntensity = 0.78 + 0.18*Math.sin(elapsed*3);
    motes.material.color.copy(light.color);
    ticks.material.color.copy(light.color);
    channels.material.color.copy(light.color);
  }
  return { update };
}
