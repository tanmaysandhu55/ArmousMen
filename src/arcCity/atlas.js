import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';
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

// Each style has four independently lit tiles. Keep the same bay spacing
// across variants so the adjacent floors of one building line up.
export function facadeUV([col, row], variant = 0, u = 1, v = 1) {
  return tileUV(col + (variant % 2) * 4, row + Math.floor(variant / 2) * 2, 8, 4, 0, 0, u, v, 0.003);
}

const layouts = {
  stone: [6, 7, 0.23, 0.15],
  brick: [5, 6, 0.19, 0.16],
  loft: [4, 5, 0.09, 0.12],
  holo: [7, 7, 0.04, 0.055],
  copper: [5, 7, 0.035, 0.17],
  obsidian: [6, 8, 0.11, 0.07],
};

const wallLayouts = [
  layouts.stone, layouts.brick, layouts.holo, layouts.loft,
  layouts.copper, layouts.obsidian, [4, 1], [1, 1],
];

// Fit a whole number of windows into each repeated section. The original
// fractional UV crops cut through the last window and sometimes the top floor.
export function wallGrid(tile, length, target, vertical = false) {
  const cells = wallLayouts[tile[0] + tile[1] * 4][vertical ? 1 : 0];
  const panels = Math.max(1, Math.ceil(length / target - .13));
  const visible = Math.max(1, Math.min(cells, Math.round(cells * length / (panels * target))));
  return { panels, fraction: visible / cells, pitch: length / (visible * panels) };
}

// Half-resolution single-channel masks. Only roughness repeats across
// the four variants. Each variant has its own occupied rooms.
function facadeMask(size, name) {
  const data = new Uint8Array(size * size);
  const map = new DataTexture(data, size, size, RedFormat);
  map.name = name;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  function rect(value, x, y, width, height) {
    const left = Math.round(x / 2), right = Math.round((x + width) / 2);
    const bottom = Math.round((y + height) / 2);
    for (let row = Math.round(y / 2); row < bottom; row++) {
      // Canvas coordinates start at the top. DataTexture starts at the bottom.
      const offset = (size - 1 - row) * size;
      data.fill(Math.round(value * 255), offset + left, offset + right);
    }
  }
  return { map, rect };
}

function drawFacadeTile(g, ox, oy, w, h, kind, rand, finish, emit) {
  const palettes = {
    stone: { wall: '#9f909c', pier: '#beadb8', trim: '#4b4054', glass: '#364060', litA: '#ffd49c', litB: '#a8e3ff' },
    brick: { wall: '#8f4950', pier: '#ab6363', trim: '#433144', glass: '#353754', litA: '#ffc886', litB: '#ffd4df' },
    holo: { wall: '#465476', pier: '#68799e', trim: '#252c42', glass: '#283d64', litA: '#7feaff', litB: '#ffe2ad' },
    loft: { wall: '#78464e', pier: '#925e60', trim: '#34293d', glass: '#2f344d', litA: '#ffc37e', litB: '#ffe0bd' },
    copper: { wall: '#4f767b', pier: '#6c9898', trim: '#2d424c', glass: '#2b4159', litA: '#ffe1a9', litB: '#93f2e8' },
    obsidian: { wall: '#2e354d', pier: '#4a5473', trim: '#191e30', glass: '#202845', litA: '#ffd498', litB: '#7bd9ff' },
  };

  if (kind === 'storefront') {
    finish?.(0.82, ox, oy, w, h);
    g.fillStyle = '#4f3a4a';
    g.fillRect(ox, oy, w, h);
    for (let i = 0; i < 48; i++) {
      g.fillStyle = rand() > 0.5 ? 'rgba(255,210,180,0.06)' : 'rgba(18,14,32,0.12)';
      g.fillRect(ox + rand() * (w - 22), oy + rand() * (h - 78), 6 + rand() * 16, 18 + rand() * 60);
    }
    const shop = (ox >= 1024 ? 1 : 0) + (oy >= 1024 ? 2 : 0);
    const banners = ['#883847', '#23626c', '#a85931', '#353d66'];
    const names = ['CAFÉ', 'BOOKS', 'GALLERY', 'DELI'];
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
      // Four original shop types. Keep the glass and frame locations common
      // to all variants because they share one roughness mask.
      const type = (shop + Math.floor(b / 2)) % 4;
      g.fillStyle = banners[type];
      g.fillRect(bx + 9, oy + 65, bw - 16, 31);
      if (type === 0 || type === 3) {
        g.fillStyle = '#efdfca';
        for (let s = 0; s < 6; s += 2) g.fillRect(bx + 9 + s * 8, oy + 65, 6, 31);
      } else {
        g.fillStyle = '#d6a472';
        g.fillRect(bx + 9, oy + 86, bw - 16, 3);
      }
      g.font = 'bold 29px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#342439';
      if (b%2 === 0) g.fillText(names[type], bx + bw / 2, oy + 48, bw - 29);
      else {
        for (let k=0; k<3; k++) g.fillRect(bx + 24 + k*6, oy + 30 - k*3, 3, 12 + k*6);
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
      emit(0.72 + b * 0.08, bx + 13, oy + 18, bw - 24, 38);
      emit(0.25 + b * 0.07, bx + 13, oy + 110, bw - 24, h - 130);
      emit(0, bx + bw * 0.52, oy + 110, 4, h - 130);
      emit(0, bx + 13, oy + 178, bw - 24, 4);
      finish?.(0.14, bx + 13, oy + 18, bw - 24, 38);
      finish?.(0.16, bx + 13, oy + 110, bw - 24, h - 130);
      finish?.(0.38, bx + bw * 0.52, oy + 110, 4, h - 130);
      finish?.(0.38, bx + 13, oy + 178, bw - 24, 4);
      // Merchandise and pendant lights behind the glass. The alpha of
      // these silhouettes also lowers their light emission in the evening.
      g.fillStyle = 'rgba(29,31,55,0.42)';
      g.fillRect(bx + 13, oy + 113, bw - 24, h - 133);
      for (let j = 0; j < 2; j++) {
        const px = bx + 22 + j * 20;
        if (type === 2) {
          // Framed prints and a continuous track light in the gallery.
          g.fillStyle = '#292439';
          g.fillRect(px-7, oy+275, 16, 84);
          g.fillStyle = '#f6d7ac';
          g.fillRect(px-6, oy+282, 14, 70);
          g.fillStyle = j ? '#92495b' : '#4a6573';
          g.fillRect(px-4, oy+296, 10, 42);
          g.fillStyle = '#ffe8ac';
          g.fillRect(px-6, oy+203, 14, 6);
          emit(.86,px-6,oy+203,14,6);
          emit(.09,px-7,oy+275,16,84);
          continue;
        }
        if (type !== 1) {
          const lamp = oy + 222 + ((b*11 + j*7 + type*5)%37);
          g.fillStyle = '#483544';
          g.fillRect(px, oy + 180, 1, lamp - oy - 180);
          g.fillRect(px - 4, lamp, 9, 11);
          g.fillStyle = '#ffe9bb';
          g.fillRect(px - 3, lamp+11, 7, 6);
          emit(.98, px - 3, lamp+11, 7, 6);
        }
        if (type === 0) {
          // Counter, footrest and stool.
          g.fillStyle = '#472d3b';
          g.fillRect(px-9, oy+363, 20, 14);
          g.fillRect(px-5, oy+401, 11, 12);
          g.fillRect(px-1, oy+412, 3, 80);
          g.fillRect(px-4, oy+465, 9, 5);
          emit(.07, px-9, oy+363, 20, 14);
          continue;
        }
        for (let k = type === 1 ? -3 : 0; k < 3; k++) {
          const sy = oy + 386 + 39 * k;
          g.fillStyle = '#332a3d';
          g.fillRect(px - 8, sy, 18, 5);
          for (let n = 0; n < 3; n++) {
            const tall = 10 + ((n * 7 + (k+3) * 5 + type * 4) % 18);
            g.fillStyle = (k + n) % 3 ? '#785055' : '#ad8267';
            g.fillRect(px - 7 + n * 5, sy - tall, 4, tall);
          }
          emit(.08, px - 8, sy - 21, 18, 26);
        }
      }
      // Mullion crossbars & doorway frame
      g.fillStyle = '#252136';
      g.fillRect(bx + bw * 0.52, oy + 110, 4, h - 130);
      g.fillRect(bx + 13, oy + 178, bw - 24, 4);
      g.fillRect(bx + 9, oy + h - 20, bw - 16, 20);
    }
    return;
  }

  if (kind === 'utility') {
    finish?.(0.9, ox, oy, w, h);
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
  const [cols, rows, inset, margin] = layouts[kind];
  const cw = (w - 12) / cols, ch = (h - 12) / rows;
  const masonry = kind === 'brick' || kind === 'loft';
  function rect(color, x, y, width, height, opacity = 1) {
    g.fillStyle = color;
    g.globalAlpha = opacity;
    g.fillRect(x, y, width, height);
  }
  const wall = masonry ? 0.91 : kind === 'stone' ? 0.83 : 0.38;
  finish?.(wall, ox, oy, w, h);
  rect(pal.wall, ox, oy, w, h);
  if (masonry) {
    // Running bond with occasional sun-faded bricks.
    for (let row = 0; row < h / 8; row++) {
      for (let x = (row % 2) * 10; x + 19 <= w; x += 20) {
        rect(rand() < 0.58 ? pal.pier : pal.trim, ox + x, oy + row * 8, 19, 7, rand() * 0.34);
      }
    }
  }
  for (let col = 0; col <= cols; col++) {
    const x = ox + 6 + col * cw;
    if (kind === 'copper' || kind === 'brick') continue;
    const width = kind === 'stone' || kind === 'obsidian' ? 7 : 3;
    rect(pal.pier, x - width / 2, oy, width, h);
    rect(pal.trim, x + width / 2, oy, 2, h, 0.55);
  }
  for (let row = 0; row < rows; row++) {
    const floor = oy + 6 + row * ch;
    const occupancy = rand() < 0.2 ? 0.44 : 0.135;
    if (!masonry) rect(pal.trim, ox, floor, w, kind === 'copper' ? 7 : 3);
    if (kind === 'copper') rect('#efb583', ox, floor + 7, w, 3, 0.74);
    for (let col = 0; col < cols; col++) {
      const x = ox + 6 + (col + inset) * cw, y = floor + ch * margin;
      const ww = cw * (1 - inset * 2), wh = ch * (1 - margin * 2);
      rect(pal.trim, x - 2, y - 2, ww + 4, wh + 4);
      finish?.(0.36, x - 2, y - 2, ww + 4, wh + 4);
      finish?.(0.115 + ((row * 3 + col * 7) % 5) * 0.016, x, y, ww, wh);
      rect(pal.glass, x, y, ww, wh);
      if (rand() < occupancy) {
        const hue = rand() < 0.68 ? pal.litA : pal.litB;
        const strength = rand();
        rect(hue, x, y, ww, wh, 0.65 + 0.35 * strength);
        emit(0.48 + 0.44 * strength, x, y, ww, wh * 0.84);
        emit(1, x, y, ww, wh * 0.09);
        // Recessed sill, ceiling strip and staggered interior partitions.
        rect('#fff5ce', x, y, ww, wh * 0.09, 0.58);
        rect(pal.trim, x, y + wh * 0.84, ww, wh * 0.16, 0.58);
        if ((row + col) % 3 === 1) {
          rect(pal.trim, x + ww * 0.66, y, ww * 0.09, wh, 0.43);
          emit(0.12, x + ww * 0.66, y, ww * 0.09, wh);
        }
        if (rand() < 0.6) {
          const blind = wh * (0.14 + rand() * 0.45);
          rect(pal.trim, x, y, ww, blind, 0.6);
          emit(0.15, x, y, ww, blind);
        }
      } else {
        rect('#aac9ed', x, y, ww, wh, rand() * (masonry ? 0.13 : 0.32));
        rect('#f4c3b5', x, y, ww, wh * 0.25, 0.09);
      }
      // Side reveals, head shadow and narrow reflected sky along the sash.
      // These live in the atlas so distant office blocks need no extra meshes.
      rect('#101428', x, y, ww, wh * .105, .41);
      rect('#10162c', x, y, 3, wh, .46);
      rect('#eac0b4', x + ww - 2, y + 2, 2, wh - 2, .33);
      rect('#151831', x, y + wh - 3, ww, 3, .34);
      if (!masonry && kind !== 'stone') {
        rect('#c4d5ed', x - 1, y, 1.5, wh, .52);
        if ((col + row * 3) % 5 === 0) {
          rect('#95a4c2', x + 3, y + wh * .65, ww - 4, wh * .13, .21);
        }
      }
      if (masonry) {
        rect(pal.trim, x, y + wh * 0.43, ww, 3);
        rect('#dfac89', x - 3, y + wh, ww + 6, 4, 0.85);
        emit(0, x, y + wh * 0.43, ww, 3);
        finish?.(0.38, x, y + wh * 0.43, ww, 3);
        finish?.(0.82, x - 3, y + wh, ww + 6, 4);
        const panes = kind === 'loft' ? 3 : 2;
        for (let i = 1; i < panes; i++) {
          const divider = x + (ww * i) / panes - 1;
          rect(pal.trim, divider, y, 2, wh);
          emit(0, divider, y, 2, wh);
          finish?.(0.38, divider, y, 2, wh);
        }
      } else if (kind === 'stone') {
        rect(pal.pier, x - 3, y - 5, ww + 6, 4);
      }
    }
  }
  g.globalAlpha = 1;
}

function buildFacadeTexture(finish, emit) {
  const c = makeCanvas(2048, 2048);
  const g = c.getContext('2d');
  const rand = makeRng(44192);
  const kinds = ['stone', 'brick', 'holo', 'loft', 'copper', 'obsidian', 'storefront', 'utility'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 8; col++) {
      const kind = kinds[(row % 2) * 4 + (col % 4)];
      drawFacadeTile(g, col * 256, row * 512, 256, 512, kind, rand, col < 4 && row < 2 ? finish : null, emit);
    }
  }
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

function buildLampLens() {
  // Six diffused LEDs behind one lens. Mipmaps merge them at street distance.
  const w = 64, h = 32;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, v = (y + 0.5) / h;
      const edge = Math.min(1, 14 * Math.min(u, 1 - u), 6 * Math.min(v, 1 - v));
      const led = Math.sin(6 * Math.PI * u) * Math.sin(Math.PI * v);
      data[y * w + x] = Math.round(255 * edge * (0.55 + 0.45 * led * led));
    }
  }
  const map = new DataTexture(data, w, h, RedFormat);
  map.name = 'Street lamp lens';
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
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
    // Signs are opaque. Source-over on a half-alpha backing stores tube
    // coverage in the upper half of alpha, including antialiased edges.
    g.globalAlpha = 0.5;
    g.fillStyle = s.bg;
    g.fillRect(ox, oy, w, h);
    g.globalAlpha = 1;
    g.strokeStyle = s.border;
    g.lineWidth = 10;
    g.strokeRect(ox + 12, oy + 12, w - 24, h - 24);
    g.globalAlpha = 0.68;
    g.strokeStyle = s.accent;
    g.lineWidth = 3;
    g.strokeRect(ox + 22, oy + 22, w - 44, h - 44);
    g.globalAlpha = 0.87;
    g.fillStyle = s.fg;
    g.textAlign = 'center';
    g.font = '900 32px sans-serif';
    g.fillText(s.title, ox + w * 0.5, oy + 114);
    g.globalAlpha = 0.76;
    g.fillStyle = s.accent;
    g.font = 'bold 20px sans-serif';
    g.fillText(s.sub, ox + w * 0.5, oy + 162);
    g.globalAlpha = 1;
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

export function buildArcAtlases(maxAnisotropy = 1) {
  const finish = facadeMask(512, 'Facade roughness');
  const emission = facadeMask(1024, 'Window emission');
  emission.map.anisotropy = Math.min(2, maxAnisotropy);
  finish.map.anisotropy = Math.min(4, maxAnisotropy);
  const atlases = {
    facadeTex: buildFacadeTexture(finish.rect, emission.rect),
    windowEmission: emission.map,
    lampEmission: buildLampLens(),
    facadeRoughness: finish.map,
    roadTex: buildRoadTexture(),
    signTex: buildSignTexture(),
    leafTex: buildLeafTexture(),
  };
  atlases.facadeTex.addEventListener('dispose', () => {
    finish.map.dispose();
    emission.map.dispose();
  });
  atlases.signTex.addEventListener('dispose', () => atlases.lampEmission.dispose());
  for (const texture of [atlases.facadeTex, atlases.roadTex, atlases.signTex]) {
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = Math.min(texture === atlases.facadeTex ? 8 : 4, maxAnisotropy);
  }
  return atlases;
}
