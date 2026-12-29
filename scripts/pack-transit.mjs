// Offline writer for the EXT_meshopt_compression v0 ATTRIBUTES stream.
// Supports tightly packed vertex channels, including skin weights and UVs.
// Verify every encoded view with the very same decoder used in the game.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const group = 16;
function encodeAttributes(bytes, stride) {
  const encoded = [0xa0];
  const previous = bytes.subarray(0, stride);
  const block = Math.min(256, Math.floor(8192 / stride / group) * group);
  const delta = new Uint8Array(block);
  const count = bytes.length / stride;
  for (let first = 0; first < count; first += block) {
    const n = Math.min(block, count - first);
    const groups = Math.ceil(n / group);
    for (let channel = 0; channel < stride; channel++) {
      let last = first ? bytes[(first - 1) * stride + channel] : previous[channel];
      for (let i = 0; i < n; i++) {
        const v = bytes[(first + i) * stride + channel];
        const d = ((v - last) << 24) >> 24;
        delta[i] = (d << 1) ^ (d >> 7);
        last = v;
      }
      delta.fill(0, n);
      const header = encoded.length;
      for (let i = 0; i < groups; i += 4) encoded.push(0);
      for (let i = 0; i < groups; i++) {
        const values = delta.subarray(i * group, (i + 1) * group);
        if (!values.some(Boolean)) continue;
        // Two-bit group header selects all zero, 2, 4 or 8 bits per delta.
        let mode = 3, length = group;
        for (const bits of [2, 4]) {
          const limit = (1 << bits) - 1;
          let size = bits * 2;
          for (const d of values) if (d >= limit) size++;
          if (size < length) { length = size; mode = bits / 2; }
        }
        encoded[header + (i >> 2)] |= mode << (2 * (i % 4));
        if (mode === 3) { encoded.push(...values); continue; }
        const bits = mode * 2, limit = (1 << bits) - 1;
        let byte = 0, used = 0;
        for (const d of values) {
          byte = (byte << bits) | Math.min(d, limit);
          used += bits;
          if (used === 8) { encoded.push(byte); used = byte = 0; }
        }
        for (const d of values) if (d >= limit) encoded.push(d);
      }
    }
  }
  for (let i = stride; i < 32; i++) encoded.push(0);
  encoded.push(...previous);
  return Buffer.from(encoded);
}

const extension = 'EXT_meshopt_compression';
const pad = n => (4 - n % 4) % 4;
export async function packModel(glb) {
  await MeshoptDecoder.ready;
  const end = 20 + glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, end));
  const binary = glb.subarray(end + 8);
  const chunks = [], offsets = new Map();
  let size = 0;
  for (const view of doc.bufferViews) {
    const offset = view.byteOffset ?? 0;
    let data = binary.subarray(offset, offset + view.byteLength);
    if (view.target === 34962) {
      const stride = view.byteStride;
      if (!stride || stride % 4 || stride > 252 || data.length % stride) throw new Error('Invalid vertex stride');
      const count = data.length / stride;
      const encoded = encodeAttributes(data, stride);
      const decoded = Buffer.alloc(data.length);
      MeshoptDecoder.decodeGltfBuffer(decoded, count, stride, encoded, 'ATTRIBUTES');
      if (!decoded.equals(data)) throw new Error('Meshopt verification failed at byte ' + offset);
      view.buffer = 1;
      data = encoded;
      view.extensions = { [extension]: { mode: 'ATTRIBUTES', buffer: 0, count,
        byteStride: stride, byteLength: data.length } };
    }
    // Reuse identical payloads (wheel parts, doors and keyframe times).
    const key = data.toString('base64');
    if (!offsets.has(key)) {
      offsets.set(key, size);
      chunks.push(data, Buffer.alloc(pad(data.length)));
      size += data.length + pad(data.length);
    }
    (view.extensions?.[extension] ?? view).byteOffset = offsets.get(key);
  }
  doc.buffers = [{ byteLength: size }, { byteLength: doc.buffers[0].byteLength,
    extensions: { [extension]: { fallback: true } } }];
  (doc.extensionsUsed ??= []).push(extension);
  (doc.extensionsRequired ??= []).push(extension);
  const json = Buffer.from(JSON.stringify(doc));
  const header = Buffer.from(glb.subarray(0, 20));
  const binHeader = Buffer.from(glb.subarray(end, end + 8));
  header.writeUInt32LE(json.length + pad(json.length), 12);
  header.writeUInt32LE(28 + json.length + pad(json.length) + size, 8);
  binHeader.writeUInt32LE(size, 0);
  return Buffer.concat([header, json, Buffer.alloc(pad(json.length), 32), binHeader, ...chunks]);
}
