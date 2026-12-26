import { ModelLoadError } from './modelLoaderAdapter.js';

const MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** Kiểm tra phần đầu GLB để báo lỗi dễ hiểu trước khi giao cho GLTFLoader. */
export function assertGlb(buffer) {
  if (buffer.byteLength < 20 || new DataView(buffer).getUint32(0, true) !== MAGIC) {
    throw new ModelLoadError('File không phải GLB hợp lệ (sai phần đầu file). Hãy thử xuất lại từ phần mềm gốc.');
  }
  const view = new DataView(buffer);
  if (view.getUint32(4, true) !== 2) {
    throw new ModelLoadError('File GLB thuộc phiên bản glTF 1.0 đã cũ. Hãy xuất lại ở chuẩn glTF 2.0.');
  }
  if (view.getUint32(8, true) > buffer.byteLength) {
    throw new ModelLoadError('File GLB bị cắt cụt (tải chưa xong hoặc chép lỗi). Hãy tải hoặc xuất lại file.');
  }
}

/**
 * Gói .gltf + .bin + ảnh rời thành một GLB tự chứa. Nhờ vậy từ đây trở đi mọi mô hình
 * (lưu dự án, xuất HTML) đều chỉ là một khối byte duy nhất.
 * @param {File} main
 * @param {File[]} companions
 * @returns {Promise<ArrayBuffer>}
 */
export async function packGltf(main, companions) {
  let json;
  try {
    json = JSON.parse(await main.text());
  } catch {
    throw new ModelLoadError(`Không đọc được ${main.name}: nội dung không phải JSON hợp lệ.`);
  }
  if (!json.asset) throw new ModelLoadError(`${main.name} không phải file glTF (thiếu thông tin "asset").`);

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

  const blocks = [];
  let length = 0;
  const append = (bytes) => {
    const offset = length;
    const padded = Math.ceil(bytes.byteLength / 4) * 4;
    blocks.push({ bytes, offset });
    length += padded;
    return offset;
  };

  const bufferOffsets = [];
  for (const buffer of json.buffers ?? []) {
    bufferOffsets.push(append(buffer.uri ? await resolve(buffer.uri) : new Uint8Array(buffer.byteLength)));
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
    json.bufferViews.push({ buffer: 0, byteOffset: append(bytes), byteLength: bytes.byteLength });
    image.bufferView = json.bufferViews.length - 1;
    image.mimeType ??= imageMimeType(image.uri);
    delete image.uri;
  }
  if (missing.length) {
    throw new ModelLoadError(
      `Thiếu file đi kèm: ${[...new Set(missing)].join(', ')}. Hãy chọn (hoặc kéo thả) cùng lúc file .gltf với các file này.`,
    );
  }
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
