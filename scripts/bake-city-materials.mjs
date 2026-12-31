import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as K from 'three/addons/libs/ktx-parse.module.js';
import { makeRng } from '../src/arcCity/palette.js';

// Periodic height fields generated from a fixed seed. No image inputs.
const width = 128, height = 128;
function grain(layer) {
  const random = makeRng(7061 + layer * 79);
  const tile = new Uint8ClampedArray(width * height * 4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const i = (x + y * width) * 4;
    const noise = (random() + random() - 1);
    const line = Math.sin(y * Math.PI * 2 / 8 + Math.sin(x * Math.PI / 32));
    const mortar = layer === 1 && (y % 16 === 0 || (x + 16 * Math.floor(y/16)) % 32 === 0);
    const brush = layer === 3 ? line * 6 : 0;
    const stone = layer === 4 && random() < .06 ? 16 : 0;
    const variation = layer === 2 ? 3 : 13;
    tile[i] = 128 + variation * noise + brush + stone + (mortar ? 20 : 0);
    tile[i+1] = 128 + 5 * noise + 4 * line;
    tile[i+2] = 128 + noise * variation + brush + stone - (mortar ? 32 : 0);
    tile[i+3] = 128 + noise * variation * 3 + brush;
  }
  return tile;
}

const surfaces = [
  // pigment contrast, relief gain, roughness, gloss variation, metallic
  [1.75, 2.3, .83, .40, 0], // concrete
  [1.42, 2.0, .89, .45, 0], // brick
  [.75, .85, .15, .28, 0],  // window glass
  [1.6, 1.4, .36, .55, .82], // metal
  [1.7, 2.4, .76, .63, 0], // asphalt
];


const stride = width * height * 4;
const pixels = new Uint8ClampedArray(stride * surfaces.length * 2);

surfaces.forEach(([contrast, relief, rough, gloss, metallic], layer) => {
  const tile = grain(layer);
  // Wrap the height field before taking central differences to avoid tile seams.
  const elevation = (x, y) => tile[4 * (((y + height) % height) * width + (x + width) % width) + 2];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      const color = 2 * layer * stride + i;
      const surface = color + stride;
      const tone = 128 + (tile[i] - 128) * contrast;
      const heat = (tile[i + 1] - 128) * .25;
      // Neutral linear color is 0.5, modulated by the building or road tint.
      pixels[color] = tone + heat;
      pixels[color + 1] = tone;
      pixels[color + 2] = tone - heat;
      pixels[color + 3] = metallic * (255 - Math.max(0, 128 - tile[i + 3]));
      const dx = (elevation(x - 1, y) - elevation(x + 1, y)) * relief / 128;
      const dy = (elevation(x, y - 1) - elevation(x, y + 1)) * relief / 128;
      const scale = 127.5 / Math.hypot(dx, dy, 1);
      pixels[surface] = 127.5 + dx * scale;
      pixels[surface + 1] = 127.5 + dy * scale;
      pixels[surface + 2] = rough * 255 - gloss * (tile[i + 3] - 128);
      pixels[surface + 3] = 255 - Math.max(0, 128 - tile[i + 2]); // cavity occlusion
    }
  }
});

const file = K.createDefaultContainer();
Object.assign(file, {
  vkFormat: K.VK_FORMAT_R8G8B8A8_UNORM,
  pixelWidth: width, pixelHeight: height, layerCount: surfaces.length * 2,
  levelCount: 1, supercompressionScheme: K.KHR_SUPERCOMPRESSION_ZLIB,
  levels: [{ levelData: deflateSync(pixels, { level: 9 }), uncompressedByteLength: pixels.byteLength }],
});
const dfd = file.dataFormatDescriptor[0];
dfd.colorModel = K.KHR_DF_MODEL_RGBSDA;
dfd.colorPrimaries = K.KHR_DF_PRIMARIES_UNSPECIFIED;
dfd.transferFunction = K.KHR_DF_TRANSFER_LINEAR;
dfd.bytesPlane[0] = 4;
dfd.samples = [0, 1, 2, 15].map((channelType, i) => ({
  bitOffset: 8 * i, bitLength: 7, channelType, samplePosition: [0, 0, 0, 0],
  sampleLower: 0, sampleUpper: 255,
}));
writeFileSync(new URL('../src/arcCity/surfaces.ktx2', import.meta.url), K.write(file));
