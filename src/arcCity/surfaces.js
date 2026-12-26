import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { read, KHR_SUPERCOMPRESSION_ZLIB, VK_FORMAT_R8G8B8A8_UNORM } from 'three/addons/libs/ktx-parse.module.js';

// A single linear RGBA8 array, two layers per material. The browser's native
// inflater avoids adding a separate transcoder and worker to the first load.
export async function decodeCitySurfaces(bytes, anisotropy) {
  const file = read(bytes);
  const { pixelWidth: width, pixelHeight: height, layerCount, levels } = file;
  const expected = width * height * layerCount * 4;
  if (file.vkFormat !== VK_FORMAT_R8G8B8A8_UNORM || file.supercompressionScheme !== KHR_SUPERCOMPRESSION_ZLIB ||
      width !== 128 || height !== 128 || layerCount !== 10 || levels.length !== 1 ||
      levels[0].uncompressedByteLength !== expected) {
    throw new Error('Unexpected city material layout');
  }
  const stream = new Blob([levels[0].levelData]).stream().pipeThrough(new DecompressionStream('deflate'));
  const pixels = new Uint8Array(await new Response(stream).arrayBuffer());
  if (pixels.byteLength !== expected) throw new Error('Incomplete city surface texture');
  const map = new DataArrayTexture(pixels, width, height, layerCount);
  map.name = 'City surface details';
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = Math.min(4, anisotropy);
  map.needsUpdate = true;
  return map;
}

// Every static batch shares both uniforms. Keep the painted material active
// until the texture is ready, including during a change of graphics preset.
export function createCitySurfaces(url, anisotropy) {
  const citySurfaces = { value: null };
  const detailRange = { value: 0 };
  let pending, range = 0, disposed = false;
  async function load() {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('City surface download failed (' + response.status + ')');
      const map = await decodeCitySurfaces(new Uint8Array(await response.arrayBuffer()), anisotropy);
      if (disposed) {
        map.dispose();
        return;
      }
      citySurfaces.value = map;
      detailRange.value = range;
    } catch (error) {
      console.warn('Using painted city surfaces without additional PBR detail.', error);
    }
  }
  return {
    uniforms: { citySurfaces, detailRange },
    setQuality(preset) {
      range = preset === 'high' ? 105 : preset === 'medium' ? 52 : 0;
      detailRange.value = citySurfaces.value ? range : 0;
      if (range && !disposed) pending ??= load();
      return pending;
    },
    dispose() {
      disposed = true;
      detailRange.value = 0;
      citySurfaces.value?.dispose();
      citySurfaces.value = null;
    },
  };
}
