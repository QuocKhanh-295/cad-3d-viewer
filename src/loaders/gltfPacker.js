import { ModelLoadError } from './modelLoaderAdapter.js';

const MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** Checks the GLB header to report readable errors before handing the file to GLTFLoader. */
export function assertGlb(buffer) {
  if (buffer.byteLength < 20 || new DataView(buffer).getUint32(0, true) !== MAGIC) {
    throw new ModelLoadError('This is not a valid GLB file (bad header). Try exporting it again from the original software.');
  }
  const view = new DataView(buffer);
  if (view.getUint32(4, true) !== 2) {
    throw new ModelLoadError('This GLB uses the outdated glTF 1.0 format. Export it again as glTF 2.0.');
  }
  if (view.getUint32(8, true) > buffer.byteLength) {
    throw new ModelLoadError('This GLB file is truncated (incomplete download or copy). Download or export it again.');
  }
}

/**
 * Packs .gltf + .bin + loose images into one self-contained GLB. From here on, every model
 * (project saving, HTML export) is just a single block of bytes.
 * @param {File} main
 * @param {File[]} companions
 * @returns {Promise<ArrayBuffer>}
 */
export async function packGltf(main, companions) {
  let json;
  try {
    json = JSON.parse(await main.text());
  } catch {
    throw new ModelLoadError(`Could not read ${main.name}: the content is not valid JSON.`);
  }
  if (!json.asset) throw new ModelLoadError(`${main.name} is not a glTF file (the "asset" information is missing).`);

  const missing = [];
  const resolve = async (uri) => {
    if (uri.startsWith('data:')) return new Uint8Array(await (await fetch(uri)).arrayBuffer());
    const fileName = decodeURIComponent(uri).split(/[\\/]/).pop();
    const file = companions.find((item) => item.name === fileName);
    if (!file) {
      missing.push(fileName);
      return new Uint8Array(0);
    }
    return new Uint8Array(await file.arrayBuffer());
  };

  const binary = new BinaryChunk();
  const bufferOffsets = [];
  for (const buffer of json.buffers ?? []) {
    bufferOffsets.push(binary.append(buffer.uri ? await resolve(buffer.uri) : new Uint8Array(buffer.byteLength)));
  }
  for (const view of json.bufferViews ?? []) {
    for (const target of [view, view.extensions?.EXT_meshopt_compression, view.extensions?.KHR_meshopt_compression]) {
      if (!target) continue;
      target.byteOffset = (target.byteOffset ?? 0) + bufferOffsets[target.buffer];
      target.buffer = 0;
    }
  }
  for (const image of json.images ?? []) {
    if (!image.uri) continue;
    const bytes = await resolve(image.uri);
    json.bufferViews ??= [];
    json.bufferViews.push({ buffer: 0, byteOffset: binary.append(bytes), byteLength: bytes.byteLength });
    image.bufferView = json.bufferViews.length - 1;
    image.mimeType ??= imageMimeType(image.uri);
    delete image.uri;
  }
  if (missing.length) {
    throw new ModelLoadError(
      `Missing companion files: ${[...new Set(missing)].join(', ')}. Select (or drop) them together with the .gltf file.`,
    );
  }
  return writeGlb(json, binary);
}

/** Collects the binary data of a GLB, keeping every block on a 4-byte boundary. */
export class BinaryChunk {
  blocks = [];
  length = 0;

  /** @param {Uint8Array} bytes @returns {number} offset of the block inside the chunk */
  append(bytes) {
    const offset = this.length;
    this.blocks.push({ bytes, offset });
    this.length += Math.ceil(bytes.byteLength / 4) * 4;
    return offset;
  }
}

/**
 * Writes the final GLB file.
 * @param {object} json  glTF JSON whose buffer views all point into `binary`
 * @param {BinaryChunk} binary
 * @returns {ArrayBuffer}
 */
export function writeGlb(json, { blocks, length }) {
  json.buffers = length ? [{ byteLength: length }] : undefined;

  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(jsonBytes.length / 4) * 4;
  const total = 12 + 8 + jsonLength + (length ? 8 + length : 0);
  const output = new Uint8Array(total);
  const header = new DataView(output.buffer);
  header.setUint32(0, MAGIC, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, total, true);
  header.setUint32(12, jsonLength, true);
  header.setUint32(16, CHUNK_JSON, true);
  output.fill(0x20, 20, 20 + jsonLength);
  output.set(jsonBytes, 20);
  if (length) {
    const start = 20 + jsonLength;
    header.setUint32(start, length, true);
    header.setUint32(start + 4, CHUNK_BIN, true);
    for (const { bytes, offset } of blocks) output.set(bytes, start + 8 + offset);
  }
  return output.buffer;
}

function imageMimeType(uri) {
  const fromData = /^data:([^;,]+)/.exec(uri);
  if (fromData) return fromData[1];
  if (/\.jpe?g$/i.test(uri)) return 'image/jpeg';
  if (/\.webp$/i.test(uri)) return 'image/webp';
  return 'image/png';
}
