import * as T from 'three';
import { Batch } from '../swingverse/world/batch.js';

// At traffic distance only the silhouette, wheel discs, livery and lamps
// remain readable. All dimensions share the +X forward axes of the GLBs.
const style = (hex, glow = 0) => ({ color: new T.Color(hex), glow });
const paint = style(0xffffff, -1), rubber = style(0x192133), glass = style(0x294964);
const trim = style(0x9aaabb), white = style(0xe0e4e6), teal = style(0x137681);
const head = style(0xfff1ce, 1), tail = style(0xed2333, 2), stripe = style(0xc32b45);

// Join cross sections with sloped shoulders, a window band and inset roof.
function shell(b, sections, base, belt, roof) {
  let previous;
  for (const [x, bottom, sill, top, width, crown] of sections) {
    const row = [[x,bottom,-width], [x,bottom,width], [x,sill,width],
      [x,top,crown], [x,top,-crown], [x,sill,-width]];
    if (previous) {
      const surfaces = [rubber, base, belt, roof, belt, base];
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        b.quad(previous[i], previous[j], row[j], row[i], surfaces[i]);
      }
    }
    if (!previous || x === sections.at(-1)[0]) {
      b.quad(row[0],row[1],row[2],row[5],base);
      b.quad(row[5],row[2],row[3],row[4],belt);
    }
    previous = row;
  }
}

export function distantGeometry(name) {
  const b = new Batch();
  const train = name === 'metro', bus = name === 'bus', ambulance = name === 'ambulance';
  const freight = ambulance || name === 'truck', suv = name === 'suv';
  const L = train ? 5.74 : bus ? 4.65 : freight ? 3.38 : 2.34;
  const W = train ? 1.49 : bus ? 1.21 : freight ? 1.1 : .91;
  const H = train ? 3.37 : bus ? 3.19 : ambulance ? 2.72 : 3.16;
  if (train || bus || freight) {
    const cab = freight ? L - 2.24 : -L;
    const profile = (x, inset) => [x, .51, train ? 1.55 : H-1.44, H-inset, W-inset, W-inset-.12];
    shell(b, [profile(cab,.09), profile(cab+.25,0), profile(L-.38,0), profile(L,.16)],
      train ? white : paint, glass, train ? trim : paint);
    if (freight) shell(b, [profile(-L,.04), profile(cab,.04)], white, white, white);
    for (const s of [-1,1]) {
      b.box(0, 1.22, s*(W+.02), 2*L-.4, .18, .06, ambulance ? stripe : teal);
      if (!freight) {
        for (let i = -3; i <= 3; i++) b.box(i*L/4, 2.28, s*(W-.05), .12, 1.5, .17, train ? white : paint);
      }
    }
    if (bus || train) b.box(0, H+.085, 0, L, .19, 1.46, trim);
  } else {
    shell(b, [[-L,.41,.68,.81,.82,.77],[-1.7,.24,.78,.91,W,.88],
      [1.2,.24,.78,.87,W,.88],[L,.39,.64,.76,.84,.8]], paint, paint, paint);
    shell(b, [[suv?-2.23:-1.65,.77,.88,.94,.88,.84],
      [suv?-2.06:-.88,.77,.9,suv?1.53:1.44,.89,.71],
      [.41,.77,.9,1.41,.89,.72],[1.25,.77,.83,.88,.88,.85]],paint,glass,paint);
    for (const s of [-1,1]) b.beam([-.22,.88,s*.9],[-.22,1.42,s*.72],.083,.07,rubber);
    if (name === 'taxi' || name === 'police') {
      b.box(0, 1.535, 0, .3, .18, .92, name === 'taxi' ? head : style(0x4281ff, 1));
      for (const s of [-1,1]) b.box(0,.66,s*.92,2.09,.13,.05,name === 'taxi' ? rubber : white);
    }
  }
  for (const s of [-1,1]) {
    const axle = train ? 4.1 : bus || freight ? L-1.16 : 1.46;
    const r = train ? .38 : bus || freight ? .46 : .345;
    b.rod([s*axle,r,-W-.04],[s*axle,r,W+.04],r,rubber,8);
    const y = train ? 1.36 : bus || freight ? .92 : .62;
    b.box(L+.015, y, s*W*.7, .06, .15, .36, head);
    b.box(-L-.015, y, s*W*.7, .06, .16, .31, tail);
  }
  const geo = b.geometry(true);
  if (suv) geo.scale(1.06, 1.15, 1.08);
  geo.deleteAttribute('uv');
  return geo;
}

// One instanced draw per type, including the existing parked/braking states.
export const distantFinish = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
distantFinish.onBeforeCompile = (shader) => {
  shader.vertexShader = 'attribute vec3 surface; attribute float signalState; varying vec3 runningLight;\n' +
    shader.vertexShader.replace('#include <color_vertex>', [
      '#include <color_vertex>',
      'if(surface.y >= 0.) vColor.rgb = color.rgb;',
      'runningLight = vec3(0.);',
      'if(surface.y > 0.) {',
      '  float power = signalState == 0. ? 0. : surface.y == 1. ? 1. : signalState == 2. ? 3. : .46;',
      '  runningLight = color.rgb * power;',
      '  vColor.rgb *= .1;',
      '}',
    ].join('\n'));
  shader.fragmentShader = 'varying vec3 runningLight;\n' + shader.fragmentShader.replace(
    '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += runningLight;');
};
