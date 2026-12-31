import { FACADE_TILE as tile, wallGrid } from './atlas.js';
import { matStyle } from './palette.js';

const brass = matStyle(0xc69361, 'iron');
const chrome = matStyle(0x92a3b4, 'zinc');
const limestone = matStyle(0xc6afa0, 'stone');
const basalt = matStyle(0x343343, 'stone');
const dark = matStyle(0x22263c, 'iron');
const accents = [0x995049, 0x285663, 0xc78746, 0x373c56, 0x44695c].map(c => matStyle(c, 'cloth'));

// Keep the district's main architectural language, alternating with a
// neighbouring treatment. Independent of the RNG used for collision shapes.
export function frontage(tileType, alternate, high) {
  if (!alternate) return tileType;
  if (tileType === tile.STONE_DECO) return high ? tile.CURTAIN_HOLO : tile.BRICK_SASH;
  if (tileType === tile.OBSIDIAN_EXEC) return high ? tile.COPPER_RIBBON : tile.STONE_DECO;
  if (tileType === tile.CURTAIN_HOLO) return high ? tile.STONE_DECO : tile.LOFT_IRON;
  if (tileType === tile.COPPER_RIBBON) return high ? tile.OBSIDIAN_EXEC : tile.BRICK_SASH;
  return high ? tile.CURTAIN_HOLO : tile.STONE_DECO;
}

// Recessed spandrels and projecting sills share a single strip around a floor.
// Only the three exposed faces are needed, even when seen from the air.
function course(b, x, y, z, w, d, height, out, material) {
  const ring = (dy, r) => [
    [x-w/2-r,y+dy,z+d/2+r], [x+w/2+r,y+dy,z+d/2+r],
    [x+w/2+r,y+dy,z-d/2-r], [x-w/2-r,y+dy,z-d/2-r],
  ];
  const base = ring(0, out), top = ring(height, out), inside = ring(0, 0);
  for (let i = 0; i < 4; i++) {
    const j = (i+1)%4;
    b.quad(base[i],base[j],top[j],top[i],material);
    b.quad(inside[i],inside[j],base[j],base[i],dark);
    b.quad(top[i],top[j],[inside[j][0],y+height,inside[j][2]],
      [inside[i][0],y+height,inside[i][2]],material);
  }
}

export function shopfront(batches, x, z, w, d, side, design) {
  const b = batches.structure;
  const face = z + side*d/2;
  const width = Math.min(w-.92, 12.4);
  const start = b.indexCount;
  course(b, x, 4.44, z, w, d, .26, .23, design%2 ? brass : limestone);
  batches.models?.trim(b, start, x, 4.5, z, Math.max(w,d)/2, .46);
  // Door leaf heights stay independent of the width of the shopfront.
  batches.models?.entrance(x, face, side > 0 ? 0 : Math.PI);
  const first = b.indexCount;
  const fabric = accents[design];
  const edge = face + side * 1.12;
  const left = x - width/2, right = x + width/2;
  if (design === 1 || design === 3) {
    b.box(x,3.63,face + side*.58,width,.142,1.19,dark);
    b.box(x,3.608,edge+side*.072,width,.052,.047,brass);
    for(const dir of [-1,1]){
      const px=x+dir*width*.4;
      b.beam([px,4.35,face],[px,3.69,edge],.045,.045,chrome);
    }
  } else {
    b.quad([left,3.56,edge],[right,3.56,edge],[right,4.25,face],[left,4.25,face],fabric);
    b.quad([left,3.37,edge],[right,3.37,edge],[right,3.56,edge],[left,3.56,edge],fabric);
    for (const px of [left,right]) {
      b.tri([px,3.56,edge],[px,3.56,face],[px,4.25,face],fabric);
    }
  }
  batches.models?.trim(b, first, x, 3.6, face, width/2, .67);
}

export function wallRelief(batches, x, y, z, w, h, d, wall, bay, tier, design) {
  const b = batches.structure;
  const masonry = wall === tile.LOFT_IRON || wall === tile.BRICK_SASH;
  const deco = wall === tile.STONE_DECO;
  const metal = wall === tile.COPPER_RIBBON || design === 2 ? brass : chrome;
  const first = b.indexCount;
  const cap = y+h;
  const {pitch} = wallGrid(wall, h, tier, true);
  // Long horizontal factory lintels, offset bronze ribbons, or a crown of
  // narrow limestone ribs. Always terminate on a full floor boundary.
  if (masonry || wall === tile.COPPER_RIBBON || design === 1) {
    const step = masonry ? 2 : design === 1 ? 3 : 1;
    for (let fy=y+pitch*step; fy<cap-.6; fy+=pitch*step) {
      course(b,x,fy-.08,z,w,d,masonry ? .21 : .13,masonry ? .19 : .14,masonry?limestone:metal);
    }
  } else {
    for (const axis of [0,1]) {
      const span = axis ? d : w, size = axis ? w : d;
      const spacing = wallGrid(wall, span, bay).pitch;
      const count = Math.round(span/spacing);
      const stride = Math.max(deco ? 1 : 2, Math.ceil(count/7));
      for(let k=stride;k<count;k+=stride) {
        const offset = k*spacing-span/2;
        const width = deco ? .35 : .14;
        for(const dir of [-1,1]) {
          const edge = dir*(size/2+.05);
          b.box(x+(axis?edge:offset),y+h/2,z+(axis?offset:edge),
            axis ? .19 : width,h,axis?width:.19,deco?limestone:metal);
        }
      }
    }
  }
  if (deco || masonry) {
    course(b,x,cap-.78,z,w,d,.18,.245,basalt);
    course(b,x,cap-.60,z,w,d,.18,.34,deco?brass:limestone);
  }
  batches.models?.trim(b,first,x,y+h/2,z,Math.max(w,h,d)*.5, .52);
}
