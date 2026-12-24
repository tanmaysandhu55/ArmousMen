import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { makeRng } from './palette.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Computes UV rectangle inside a uniform cols x rows atlas grid.
 * Margin prevents bilinear bleeding across tile seams.
 */
export function tileUV(col, row, cols, rows, u0 = 0, v0 = 0, u1 = 1, v1 = 1, pad = 0.004) {
  const cw = 1 / cols;
  const ch = 1 / rows;
  const flipRow = rows - 1 - row;
  const x0 = col * cw + pad + u0 * (cw - pad * 2);
  const x1 = col * cw + pad + u1 * (cw - pad * 2);
  const y0 = flipRow * ch + pad + v0 * (ch - pad * 2);
  const y1 = flipRow * ch + pad + v1 * (ch - pad * 2);
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

export const FACADE_TILE = {
  STONE_DECO: [0, 0],
  BRICK_SASH: [1, 0],
  CURTAIN_HOLO: [2, 0],
  LOFT_IRON: [3, 0],
  COPPER_RIBBON: [0, 1],
  OBSIDIAN_EXEC: [1, 1],
  STOREFRONT: [2, 1],
  UTILITY_MURAL: [3, 1],
};

function drawFacadeTile(g, ox, oy, w, h, kind, rand) {
  const cols = 10;
  const rows = 16;
  const padX = 8;
  const padY = 10;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 2) / rows;

  const palettes = {
    stone: { wall: '#9f909c', pier: '#beadb8', trim: '#4b4054', glass: '#364060', litA: '#ffd49c', litB: '#a8e3ff' },
    brick: { wall: '#8f4950', pier: '#ab6363', trim: '#433144', glass: '#353754', litA: '#ffc886', litB: '#ffd4df' },
    holo: { wall: '#465476', pier: '#68799e', trim: '#252c42', glass: '#283d64', litA: '#7feaff', litB: '#ffe2ad' },
    loft: { wall: '#78464e', pier: '#925e60', trim: '#34293d', glass: '#2f344d', litA: '#ffc37e', litB: '#ffe0bd' },
    copper: { wall: '#4f767b', pier: '#6c9898', trim: '#2d424c', glass: '#2b4159', litA: '#ffe1a9', litB: '#93f2e8' },
    obsidian: { wall: '#2e354d', pier: '#4a5473', trim: '#191e30', glass: '#202845', litA: '#ffd498', litB: '#7bd9ff' },
  };

  if (kind === 'storefront') {
    g.fillStyle = '#4f3a4a';
    g.fillRect(ox, oy, w, h);
    for (let i = 0; i < 48; i++) {
      g.fillStyle = rand() > 0.5 ? 'rgba(255,210,180,0.06)' : 'rgba(18,14,32,0.12)';
      g.fillRect(ox + rand() * w, oy + rand() * h, 6 + rand() * 16, 18 + rand() * 60);
    }
    const bays = 4;
    const bw = w / bays;
    for (let b = 0; b < bays; b++) {
      const bx = ox + b * bw;
      // Brick/stone structural piers between shops
      g.fillStyle = b % 2 === 0 ? '#725663' : '#5e4c61';
      g.fillRect(bx, oy, 11, h);
      g.fillRect(bx + bw - 8, oy, 8, h);
      // Mezzanine transom bar
      g.fillStyle = '#242338';
      g.fillRect(bx + 10, oy + 14, bw - 18, 46);
      g.fillStyle = b === 1 ? '#ffd08f' : b === 2 ? '#8be8ff' : '#ffb88c';
      g.globalAlpha = 0.84;
      g.fillRect(bx + 13, oy + 18, bw - 24, 38);
      g.globalAlpha = 1;
      // High-contrast striped cafe awning printed onto facade band
      const stripeA = b === 0 ? '#b83c4e' : b === 1 ? '#2c767f' : b === 2 ? '#c07136' : '#434d87';
      for (let s = 0; s < 6; s++) {
        g.fillStyle = s % 2 === 0 ? stripeA : '#e7ddd5';
        g.fillRect(bx + 9 + s * ((bw - 16) / 6), oy + 66, (bw - 16) / 6, 30);
      }
      g.fillStyle = 'rgba(14,10,24,0.6)';
      g.fillRect(bx + 9, oy + 96, bw - 16, 10);
      // Glowing display shopfront glass + interior silhouette
      const grad = g.createLinearGradient(0, oy + 108, 0, oy + h - 18);
      grad.addColorStop(0, b === 2 ? '#b8f0ff' : '#ffe3b3');
      grad.addColorStop(0.55, b === 1 ? '#ff9f6d' : '#f2c179');
      grad.addColorStop(1, '#312640');
      g.fillStyle = grad;
      g.fillRect(bx + 13, oy + 110, bw - 24, h - 130);
      // Mullion crossbars & doorway frame
      g.fillStyle = '#252136';
      g.fillRect(bx + bw * 0.52, oy + 110, 4, h - 130);
      g.fillRect(bx + 13, oy + 178, bw - 24, 4);
      g.fillRect(bx + 9, oy + h - 20, bw - 16, 20);
    }
    return;
  }

  if (kind === 'utility') {
    g.fillStyle = '#5c4b59';
    g.fillRect(ox, oy, w, h);
    for (let y = 0; y < h; y += 8) {
      g.fillStyle = y % 16 === 0 ? 'rgba(255,220,200,0.08)' : 'rgba(18,16,30,0.16)';
      g.fillRect(ox, oy + y, w, 4);
    }
    g.fillStyle = '#b4484d';
    g.fillRect(ox + 16, oy + 28, w - 32, h * 0.42);
    g.strokeStyle = '#f6d6a6';
    g.lineWidth = 4;
    g.strokeRect(ox + 24, oy + 36, w - 48, h * 0.42 - 16);
    g.fillStyle = '#f6e3c9';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.fillText('ARC BAY', ox + w * 0.5, oy + 122);
    g.fillStyle = '#ffcf7d';
    g.font = 'bold 20px sans-serif';
    g.fillText('SECTOR 04', ox + w * 0.5, oy + 160);
    for (let row = 0; row < 3; row++) {
      const ly = oy + h * 0.54 + row * 72;
      g.fillStyle = '#2d3145';
      g.fillRect(ox + 20, ly, w - 40, 52);
      for (let slat = 0; slat < 6; slat++) {
        g.fillStyle = slat % 2 === 0 ? '#505975' : '#1e2233';
        g.fillRect(ox + 26, ly + 6 + slat * 7, w - 52, 4);
      }
    }
    return;
  }

  const pal = palettes[kind];
  g.fillStyle = pal.wall;
  g.fillRect(ox, oy, w, h);

  for (let i = 0; i < 64; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(255,220,196,0.065)' : 'rgba(18,16,38,0.1)';
    g.fillRect(ox + rand() * w, oy + rand() * h, 4 + rand() * 14, 18 + rand() * 70);
  }

  for (let c = 0; c <= cols; c++) {
    g.fillStyle = pal.pier;
    g.fillRect(ox + padX + c * cellW - 2, oy, 4, h);
  }
  for (let r = 0; r <= rows; r++) {
    g.fillStyle = pal.trim;
    g.fillRect(ox, oy + padY + r * cellH - 2, w, 4);
  }

  for (let r = 0; r < rows; r++) {
    const floorBandLit = rand() < 0.24;
    for (let c = 0; c < cols; c++) {
      const wx = ox + padX + c * cellW + 3;
      const wy = oy + padY + r * cellH + 4;
      const ww = cellW - 6;
      const wh = cellH - 8;

      g.fillStyle = pal.trim;
      g.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);

      const roll = rand();
      const isLit = floorBandLit ? roll > 0.24 : roll > 0.52;
      if (isLit) {
        g.fillStyle = roll > 0.8 ? pal.litB : pal.litA;
        g.fillRect(wx, wy, ww, wh);
        if (rand() > 0.35) {
          g.fillStyle = 'rgba(28, 30, 52, 0.44)';
          g.fillRect(wx, wy, ww, wh * (0.3 + rand() * 0.24));
        }
      } else {
        g.fillStyle = pal.glass;
        g.fillRect(wx, wy, ww, wh);
        g.fillStyle = 'rgba(220, 175, 200, 0.16)';
        g.fillRect(wx + 1, wy + 1, ww * 0.45, wh * 0.36);
      }

      // Fine sash & sill highlights
      g.fillStyle = pal.pier;
      g.fillRect(wx - 1, wy + wh, ww + 2, 2);
      g.fillStyle = pal.trim;
      g.fillRect(wx + ww * 0.5 - 0.5, wy, 1.5, wh);
      if (kind === 'brick' || kind === 'loft') {
        g.fillRect(wx, wy + wh * 0.5, ww, 1.5);
      }
    }
  }
}

function buildFacadeTexture() {
  const c = makeCanvas(1024, 1024);
  const g = c.getContext('2d');
  const rand = makeRng(44192);
  const w = 256;
  const h = 512;

  drawFacadeTile(g, 0 * w, 0 * h, w, h, 'stone', rand);
  drawFacadeTile(g, 1 * w, 0 * h, w, h, 'brick', rand);
  drawFacadeTile(g, 2 * w, 0 * h, w, h, 'holo', rand);
  drawFacadeTile(g, 3 * w, 0 * h, w, h, 'loft', rand);
  drawFacadeTile(g, 0 * w, 1 * h, w, h, 'copper', rand);
  drawFacadeTile(g, 1 * w, 1 * h, w, h, 'obsidian', rand);
  drawFacadeTile(g, 2 * w, 1 * h, w, h, 'storefront', rand);
  drawFacadeTile(g, 3 * w, 1 * h, w, h, 'utility', rand);

  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function drawAsphaltGrain(g, x, y, w, h, rand) {
  g.fillStyle = '#474654';
  g.fillRect(x, y, w, h);
  for (let i = 0; i < 180; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(28, 26, 40, 0.22)' : 'rgba(130, 122, 138, 0.14)';
    g.fillRect(x + rand() * w, y + rand() * h, 4 + rand() * 26, 2 + rand() * 10);
  }
  for (const laneX of [0.22, 0.36, 0.64, 0.78]) {
    g.fillStyle = 'rgba(24, 24, 38, 0.18)';
    g.fillRect(x + laneX * w - 10, y, 20, h);
  }
  g.strokeStyle = 'rgba(24, 20, 32, 0.55)';
  g.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    let sx = x + 30 + rand() * (w - 60);
    let sy = y + rand() * h;
    g.beginPath();
    g.moveTo(sx, sy);
    for (let s = 0; s < 6; s++) {
      sx += (rand() - 0.5) * 32;
      sy += 12 + rand() * 20;
      g.lineTo(sx, sy);
    }
    g.stroke();
  }
}

function buildRoadTexture() {
  const c = makeCanvas(1024, 1024);
  const g = c.getContext('2d');
  const rand = makeRng(81023);
  const Q = 512;

  drawAsphaltGrain(g, 0, 0, Q, Q, rand);
  g.fillStyle = '#d49a40';
  g.fillRect(Q * 0.5 - 6, 0, 4, Q);
  g.fillRect(Q * 0.5 + 2, 0, 4, Q);
  g.fillStyle = '#dcd7ca';
  for (let y = 16; y < Q; y += 64) {
    g.fillRect(Q * 0.25 - 2, y, 4, 32);
    g.fillRect(Q * 0.75 - 2, y, 4, 32);
  }
  g.fillRect(10, 0, 5, Q);
  g.fillRect(Q - 15, 0, 5, Q);

  drawAsphaltGrain(g, Q, 0, Q, Q, rand);
  g.fillStyle = '#e0dbd0';
  for (let i = 0; i < 9; i++) {
    const off = 42 + i * 48;
    g.fillRect(Q + off, 16, 26, 54);
    g.fillRect(Q + off, Q - 70, 26, 54);
    g.fillRect(Q + 16, off, 54, 26);
    g.fillRect(Q * 2 - 70, off, 54, 26);
  }
  g.fillRect(Q + 28, 78, Q - 56, 7);
  g.fillRect(Q + 28, Q - 85, Q - 56, 7);

  g.fillStyle = '#5c556b';
  g.fillRect(0, Q, Q, Q);
  const step = 64;
  for (let py = 0; py < Q; py += step) {
    for (let px = 0; px < Q; px += step) {
      const shade = 82 + Math.floor(rand() * 24);
      g.fillStyle = `rgb(${shade}, ${shade - 6}, ${shade + 12})`;
      g.fillRect(px + 2, Q + py + 2, step - 4, step - 4);
    }
  }
  g.strokeStyle = 'rgba(218, 178, 108, 0.25)';
  g.lineWidth = 3;
  g.strokeRect(24, Q + 24, Q - 48, Q - 48);

  g.fillStyle = '#3f3d4f';
  g.fillRect(Q, Q, Q, Q);
  for (let i = 0; i < 120; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(255,215,190,0.04)' : 'rgba(12,12,24,0.12)';
    g.fillRect(Q + rand() * Q, Q + rand() * Q, 8 + rand() * 32, 8 + rand() * 32);
  }
  const cx = Q + Q * 0.5;
  const cy = Q + Q * 0.5;
  g.strokeStyle = '#f2b844';
  g.lineWidth = 14;
  g.beginPath();
  g.arc(cx, cy, 165, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = '#60d8ff';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cy, 136, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#e5dcc8';
  g.fillRect(cx - 58, cy - 68, 22, 136);
  g.fillRect(cx + 36, cy - 68, 22, 136);
  g.fillRect(cx - 38, cy - 11, 76, 22);

  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildSignTexture() {
  const c = makeCanvas(1024, 512);
  const g = c.getContext('2d');
  const signs = [
    { title: 'ARC SPIRE', sub: 'CLEAN ENERGY', bg: '#162848', border: '#5ce1ff', fg: '#ffffff', accent: '#67e8f9' },
    { title: 'STARK R&D', sub: 'AEROSPACE', bg: '#2c1732', border: '#ff8260', fg: '#ffe9cf', accent: '#ffc45e' },
    { title: 'DUSK DINER', sub: '24 HR CAFE', bg: '#3e1828', border: '#ff5e8c', fg: '#fff1e6', accent: '#ffd166' },
    { title: 'MIDTOWN EL', sub: 'EXPRESS RAIL', bg: '#17323c', border: '#5eead4', fg: '#f0fdf4', accent: '#fbbf24' },
    { title: 'QUANTUM LABS', sub: 'SECTOR 01', bg: '#1e1b44', border: '#a78bfa', fg: '#f8fafc', accent: '#38bdf8' },
    { title: 'AERO BAY', sub: 'SKYPORT', bg: '#2c223e', border: '#fbbf24', fg: '#fffbeb', accent: '#ff7a5c' },
    { title: 'SOLAREX', sub: 'PHOTON GRID', bg: '#381e2c', border: '#fb923c', fg: '#fff7ed', accent: '#fde047' },
    { title: 'IRON WORKS', sub: 'FOUNDRY DIV', bg: '#24293d', border: '#f43f5e', fg: '#f1f5f9', accent: '#fca5a5' },
  ];
  const w = 256;
  const h = 256;
  signs.forEach((s, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const ox = col * w;
    const oy = row * h;
    g.fillStyle = s.bg;
    g.fillRect(ox, oy, w, h);
    g.strokeStyle = s.border;
    g.lineWidth = 10;
    g.strokeRect(ox + 12, oy + 12, w - 24, h - 24);
    g.strokeStyle = s.accent;
    g.lineWidth = 3;
    g.strokeRect(ox + 22, oy + 22, w - 44, h - 44);
    g.fillStyle = s.fg;
    g.textAlign = 'center';
    g.font = '900 32px sans-serif';
    g.fillText(s.title, ox + w * 0.5, oy + 114);
    g.fillStyle = s.accent;
    g.font = 'bold 20px sans-serif';
    g.fillText(s.sub, ox + w * 0.5, oy + 162);
    g.fillStyle = s.border;
    g.fillRect(ox + 42, oy + 188, w - 84, 6);
  });

  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-frequency leafy maple/oak spray card with crisp alpha sky openings
 * so autumn trees read like fluttering painted canopies rather than solid brown blobs.
 */
function buildLeafTexture() {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d');
  const rand = makeRng(77211);
  g.clearRect(0, 0, 256, 256);

  // Subtle dark twig ribs
  g.strokeStyle = 'rgba(65, 42, 48, 0.85)';
  g.lineWidth = 3;
  for (let b = 0; b < 5; b++) {
    const ang = -Math.PI * 0.8 + b * 0.4;
    g.beginPath();
    g.moveTo(128, 224);
    g.lineTo(128 + Math.cos(ang) * 90, 145 + Math.sin(ang) * 75);
    g.stroke();
  }

  // 260 crisp dappled autumn leaf flecks leaving natural sky gaps
  for (let i = 0; i < 260; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = (0.14 + 0.86 * Math.pow(rand(), 0.72)) * 96;
    const cx = 128 + Math.cos(ang) * rad;
    const cy = 124 + Math.sin(ang) * rad * 0.82;
    if (cx < 14 || cx > 242 || cy < 14 || cy > 236) continue;
    // Slight central skylight speckle variance
    if (rand() < 0.16 && rad < 60) continue;
    const rx = 5 + rand() * 8.5;
    const ry = 3 + rand() * 5.5;
    // Warm cream-to-amber-white leaf values so vertex tinting pops with light
    const light = 185 + Math.floor(rand() * 70);
    const warmR = Math.min(255, light + 16);
    const warmG = Math.max(120, Math.round(light * (0.78 + rand() * 0.22)));
    const warmB = Math.max(95, Math.round(light * (0.58 + rand() * 0.25)));
    g.save();
    g.translate(cx, cy);
    g.rotate(rand() * Math.PI);
    g.fillStyle = `rgb(${warmR}, ${warmG}, ${warmB})`;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  const tex = new CanvasTexture(c);
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildRainPuddleTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rand = makeRng(19305);
  const blobs = Array.from({ length: 28 }, () => ({
    x: rand(),
    y: rand(),
    r: 0.08 + rand() * 0.14,
  }));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      let val = 0.24 + (rand() - 0.5) * 0.14;
      for (const b of blobs) {
        let dx = Math.abs(u - b.x);
        let dy = Math.abs(v - b.y);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const d = Math.hypot(dx, dy) / b.r;
        if (d < 1) val += (1 - d * d) * 0.58;
      }
      const byte = Math.max(0, Math.min(255, Math.round(val * 255)));
      const idx = (j * size + i) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
  const tex = new DataTexture(data, size, size);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function buildArcAtlases() {
  return {
    facadeTex: buildFacadeTexture(),
    roadTex: buildRoadTexture(),
    signTex: buildSignTexture(),
    leafTex: buildLeafTexture(),
    rainTex: buildRainPuddleTexture(),
  };
}
