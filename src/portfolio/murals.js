import * as T from 'three';
import { Batch } from '../arcCity/geometry.js';
import { brass, navy, metal } from '../arcCity/metalwork.js';
import { exhibits, PROJECTS, WALL } from './exhibits.js';
import { skyprint } from './skyprint.js';

const ink = '#081526', paper = '#fff2d4';

function path(c, points, stroke, width = 2, fill) {
  c.beginPath();
  for (const [x,y] of points) c.lineTo(x,y);
  if (fill) { c.fillStyle = fill; c.fill(); }
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.stroke();
}

function oval(c, x, y, a, b, color, fill, angle = 0) {
  c.beginPath();
  c.ellipse(x,y,a,b,angle,0,2*Math.PI);
  if (fill) { c.fillStyle = fill; c.fill(); }
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.stroke();
}

function blueprint(c, color) {
  const xy = (x,y,h) => [755 + (x-y)*60, 365 + (x+y)*26 - h];
  const wall = (x,y,u,v) => {
    const a = xy(x,y,0), b = xy(u,v,0);
    path(c,[a,b,xy(u,v,90),xy(x,y,90),a],paper,3,x===u?'#326682':'#183954');
  };
  for (let i=-5;i<=5;i++) {
    path(c,[xy(i,-5,0),xy(i,5,0)],color);
    path(c,[xy(-5,i,0),xy(5,i,0)],color);
  }
  for (const segment of [[-5,-5,5,-5],[-5,-5,-5,5],[-1,-5,-1,-2],[-1,-.8,-1,2],
    [-5,2,1,2],[2,2,5,2],[2,-2,5,-2],[5,-5,5,5],[-5,5,-2,5],[-.6,5,5,5]]) wall(...segment);
}

function cricket(c, color) {
  for (let i=0;i<7;i++) oval(c,738,457,390+i*22,145+i*9,color,i===0?'#225062':null);
  path(c,[[590,510],[865,354],[925,390],[650,546],[590,510]],paper,2,'#d99862');
  for (let i=0;i<3;i++) {
    path(c,[[630+i*12,514+i*6],[630+i*12,460+i*6]],paper,6);
    path(c,[[870+i*12,378+i*6],[870+i*12,324+i*6]],paper,6);
  }
  c.beginPath();
  c.moveTo(652,463);
  c.quadraticCurveTo(966,-45,1230,234);
  c.strokeStyle = paper;
  c.setLineDash([9,11]); c.lineWidth = 4; c.stroke(); c.setLineDash([]);
  oval(c,1230,234,26,26,paper,'#ff7058');
}

function servers(c, color) {
  for (let i=0;i<5;i++) {
    const y=436-i*58;
    path(c,[[88,y],[255,y+69],[422,y],[422,y+39],[255,y+108],[88,y+39],[88,y]],color,3,ink);
    path(c,[[88,y],[255,y-69],[422,y],[255,y+69],[88,y]],color,3,'#164b5a');
    path(c,[[255,y+69],[255,y+108]],color);
    for (let j=0;j<3;j++) oval(c,376+j*14,y+39-j*6,4,4,paper,paper);
    for (let j=0;j<9;j++) path(c,[[113+j*9,y+22+j*3.7],[113+j*9,y+38+j*3.7]],color,3);
  }
}

function orbits(c,color) {
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/6;
    oval(c,255,343,193,78,color,null,a);
    oval(c,255+193*Math.cos(a),343+193*Math.sin(a),9,9,paper,paper);
  }
  oval(c,255,343,38,38,paper,'#927cfe');
  oval(c,255,343,22,22,paper,paper);
}

function paint(canvas, section, project) {
  const { name, accent } = exhibits[section];
  const wide = section === PROJECTS;
  const w = wide ? 1200 : 510, h = 800;
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (wide && project === 0) {
    skyprint(canvas, {width:w, height:h, dpr:1});
  } else {
    const gradient = c.createRadialGradient(w*.56,310,10,w*.5,355,520);
    gradient.addColorStop(0,section===2?'#463c83':'#174960');
    gradient.addColorStop(1,ink);
    c.fillStyle = gradient; c.fillRect(0,0,w,h);
    for (let x=15;x<w;x+=25) for (let y=15;y<h;y+=25) {
      c.fillStyle = '#d3f6ff53'; c.fillRect(x,y,2,2);
    }
    c.save();
    if (wide) {
      // Reserve the lower title block and keep the linework inside the trim.
      c.translate(663,321);
      c.scale(.78,.78);
      c.translate(-755,project===1 ? -316 : -399);
    }
    if (section===0) servers(c,accent);
    else if (section===2) orbits(c,accent);
    else if (project===1) blueprint(c,accent);
    else cricket(c,accent);
    c.restore();
  }
  const shade = c.createLinearGradient(0,455,0,h);
  shade.addColorStop(0,'#06132300'); shade.addColorStop(1,'#061323');
  c.fillStyle=shade; c.fillRect(0,455,w,h-455);
  c.strokeStyle=accent; c.lineWidth=3; c.strokeRect(14,14,w-28,h-28);
  c.fillStyle=accent;
  c.font='bold 24px monospace';
  c.fillText('TS   /   ARC SPIRE',42,68);
  c.textAlign='right';
  c.fillText('0'+(section+1),w-42,68);
  // The pilot hovers in front of the left edge of the wide project mural.
  c.textAlign=wide ? 'right' : 'left';
  const labelX=wide ? w-42 : 42;
  c.fillRect(wide ? labelX-60 : labelX,wide ? 532 : 616,60,6);
  c.font='bold 26px monospace';
  c.fillText(wide ? 'PROJECTS   /   0'+(project+1) : 'TANMAY SANDHU',labelX,wide?582:670);
  c.fillStyle=paper;
  c.font='bold '+(wide?110:64)+'px Arial, sans-serif';
  c.fillText(wide ? exhibits[section].items[project].label : name,labelX,wide?704:744,wide?840:w-84);
}

// One batched metal surround and three reusable textures. Switching a project
// uploads one new drawing, without allocating a new WebGL texture or material.
export function mountMurals(scene) {
  const group = new T.Group();
  group.name = 'Arc Spire gallery';
  const frames = new Batch();
  const maps = exhibits.map(({x,width},index) => {
    const canvas = document.createElement('canvas');
    paint(canvas,index,0);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    const { y, z, height } = WALL;
    const panel = new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:texture}));
    panel.position.set(x,y,z);
    frames.box(x,y,z-.08,width+.22,height+.22,.12,navy);
    for (const s of [-1,1]) {
      frames.box(x+s*(width/2+.038),y,z+.01,.074,height+.14,.09,brass);
      frames.box(x,y+s*(height/2+.034),z+.01,width,.068,.09,brass);
    }
    group.add(panel);
    return texture;
  });
  group.add(metal(frames));
  scene.add(group);
  let current = 0;
  return {
    group,
    showProject(index) {
      if (index === current) return;
      current = index;
      const map = maps[PROJECTS];
      paint(map.image,PROJECTS,index);
      map.needsUpdate = true;
    },
  };
}
