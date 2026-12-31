import * as T from 'three';
import { Batch } from './geometry.js';
import { TAU, radial, band, metal, luminous, navy, steel, brass, ice } from './metalwork.js';

export function buildLaunchDeck(group) {
  const plates = new Batch(), guides = new Batch(), dial = new Batch();
  const enamel = 0x101c31;
  band(plates, 0.02, 4.18, 0.359, enamel);
  band(plates, 0.01, 1.38, 0.362, 0x465875);
  for (const r of [1.4, 1.96, 3.16, 4.09]) band(plates, r, r + 0.045, 0.365, brass);
  for (let i = 0; i < 24; i++) {
    const a = i * TAU / 24, b = a + TAU / 24;
    band(plates, 2.03, 3.1, 0.364, i % 3 ? navy : steel, a + 0.009, b - 0.009, 5);
    band(plates, 3.48, 4.04, 0.364, i % 2 ? navy : 0x394963, a + 0.01, b - 0.01, 4);
    band(guides, 3.26, 3.36, 0.367, 0xffffff, a, b - 0.045, 5);
    band(dial, 1.53, 1.6, 0.367, 0xffc671, a, b - 0.04, 4);
    for (let k = 0; k < 4; k++) {
      const t = a + k * TAU / 96;
      band(dial, k ? 1.78 : 1.67, 1.88, 0.367, k ? steel : 0xffedbe, t, t + 0.02, 1);
    }
    if (i % 3 === 0) {
      for (const r of [2.33, 2.59, 2.85]) {
        for (const side of [-1, 1]) {
          plates.quad(radial(r,a,0.37), radial(r+0.1,a,0.37),
            radial(r-0.07,a+side*0.12,0.37), radial(r-0.17,a+side*0.12,0.37), brass);
        }
      }
    }
  }
  const gantryGlowRing = luminous(guides, ice), gantryInnerRing = luminous(dial);
  group.add(metal(plates), gantryGlowRing, gantryInnerRing);
  return { gantryGlowRing, gantryInnerRing };
}

// Both links pivot about real hinge axes. The emitter stays attached to the wrist.
export function buildArms(group) {
  const base = new Batch(), arm = new Batch(), wrist = new Batch();
  base.rod([0,0,0], [0,0.24,0], 0.41, navy, 10, 0.32);
  base.rod([0,0.24,0], [0,0.29,0], 0.32, brass, 10);
  arm.beam([0,0,0], [0,1.77,0], 0.23, 0.3, navy);
  arm.beam([0,0.26,0], [0,1.29,0], 0.32, 0.36, steel);
  wrist.beam([0,0,0], [-1.18,0,0], 0.17, 0.23, navy);
  wrist.rod([-1.02,0,0], [-1.33,0,0], 0.16, brass, 8, 0.095);
  for (const s of [-1, 1]) {
    arm.rod([0,0.14,s*0.21], [0,1.67,s*0.21], 0.035, brass, 6);
    wrist.beam([-0.14,0,s*0.12], [-0.94,0,s*0.12], 0.07, 0.04, brass);
  }
  for (const y of [0, 1.77]) {
    arm.rod([0,y,-0.23], [0,y,0.23], 0.22, navy, 12);
    arm.rod([0,y,-0.24], [0,y,0.24], 0.14, brass, 12);
    arm.rod([0,y,-0.25], [0,y,0.25], 0.08, steel, 8);
  }
  const foot = metal(base), link = metal(arm), tool = metal(wrist);
  const tip = new T.Mesh(new T.SphereGeometry(0.092, 10, 6), new T.MeshBasicMaterial({ color: ice }));
  return [0.11, 0.89, 1.23, 1.77].map((fraction, index) => {
    const angle = fraction * Math.PI;
    const pivot = new T.Group(), elbow = link.clone(), boom = tool.clone(), laserTip = tip.clone();
    pivot.name = 'Assembly arm ' + (index + 1);
    pivot.position.fromArray(radial(3.76, angle, 0.37));
    pivot.rotation.y = -angle;
    elbow.position.y = 0.29;
    boom.position.y = 1.77;
    laserTip.position.x = -1.34;
    boom.add(laserTip);
    elbow.add(boom);
    pivot.add(foot.clone(), elbow);
    group.add(pivot);
    // Fold the rear arms tangentially along the rim, away from the shoulder camera.
    const rest = index < 2 ? (index ? -1 : 1) * 1.5 : 0;
    elbow.rotation.x = rest;
    boom.rotation.z = 1.18;
    return { elbow, rest, boom, laserTip };
  });
}

// Swept, ribbed roof over the two banks. Leave the centre open for takeoff.
export function buildGallery(group, bays) {
  const shell = new Batch(), light = new Batch();
  for (const side of [-1, 1]) {
    const edge = (t, radius, lift) => {
      const a = 0.19 + t * 1.21;
      return [side * Math.cos(a) * radius, 4.55 + 1.9 * (1-t)**3 + (radius-10)*0.16 + lift,
        -0.5 - Math.sin(a) * radius];
    };
    for (let i = 0; i < 30; i++) {
      const a = i / 30, b = (i + 1) / 30;
      const strip = (batch, r, h, R, H, tint) =>
        batch.quad(edge(a,r,h),edge(b,r,h),edge(b,R,H),edge(a,R,H),tint);
      strip(shell, 9.6,0, 12.8,0, i%5 ? navy : steel);
      strip(shell, 12.8,0, 12.8,0.32, steel);
      strip(shell, 12.8,0.32, 9.6,0.32, i%5 ? steel : navy);
      strip(shell, 9.6,0, 9.6,0.32, navy);
      strip(shell, 9.58,0.23, 9.58,0.34, brass);
      strip(light, 9.57,0.035, 9.57,0.1, ice);
      if (i%5 === 0) shell.beam(edge(a,9.57,0.14),edge(a,12.81,0.14),0.42,0.09,brass);
    }
    for (const t of [0,1]) {
      shell.quad(edge(t,9.6,0),edge(t,12.8,0),edge(t,12.8,0.32),edge(t,9.6,0.32),brass);
    }
  }
  for (const { bay } of bays) {
    bay.updateMatrix();
    const point = (x,y,z) => new T.Vector3(x,y,z).applyMatrix4(bay.matrix).toArray();
    const angle = Math.atan2(-bay.position.z-0.5, Math.abs(bay.position.x));
    const rise = 1 - (angle-0.19)/1.21;
    shell.beam(point(0,4.13,-1.1), point(0,5.06+rise**3*1.9,-1.1),0.65,0.56,steel);
    for (const side of [-1,1]) {
      const p = (x,y,z = -0.94) => point(x*side,y,z);
      shell.beam(p(1.31,0.2),p(1.31,3.68),0.23,0.32,steel);
      shell.beam(p(1.31,3.68),p(0.82,4.32),0.24,0.34,steel);
      shell.beam(p(0,4.32),p(0.89,4.32),0.25,0.32,steel);
      shell.beam(p(1.25,0.36,-0.76),p(1.25,3.66,-0.76),0.055,0.055,brass);
      light.beam(p(1.12,0.5),p(1.12,3.52),0.045,0.045,ice);
      light.beam(p(1.12,3.52),p(0.7,4.07),0.045,0.045,ice);
      for (let k = 0; k < 3; k++) {
        const y = 3.02 + k*0.21;
        shell.beam(p(0,y),p(0.82,y+0.43),0.07,0.08,brass);
      }
    }
  }
  group.add(metal(shell), luminous(light));
}
