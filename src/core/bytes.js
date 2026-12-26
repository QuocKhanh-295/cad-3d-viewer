/** Tiện ích nhị phân dùng chung cho nạp file, lưu dự án và xuất HTML. */

/** Mã hoá base64 theo khối để không tạo chuỗi trung gian quá lớn. @returns {string[]} */
export function toBase64Chunks(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 3 * 8192; // bội số của 3 → các khối nối lại vẫn là base64 hợp lệ
  const chunks = [];
  for (let i = 0; i < view.length; i += chunkSize) {
    chunks.push(btoa(String.fromCharCode.apply(null, view.subarray(i, i + chunkSize))));
  }
  return chunks;
}

export const toBase64 = (bytes) => toBase64Chunks(bytes).join('');

/** @returns {ArrayBuffer} */
export function fromBase64(text) {
  const clean = text.trim();
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(clean).buffer;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array((clean.length / 4) * 3 - padding);
  const chunkSize = 4 * 8192;
  for (let i = 0, offset = 0; i < clean.length; i += chunkSize) {
    const binary = atob(clean.slice(i, i + chunkSize));
    for (let j = 0; j < binary.length; j++) bytes[offset++] = binary.charCodeAt(j);
  }
  return bytes.buffer;
}

/**
 * Dấu vân tay FNV-1a 32 bit để nhận ra "đúng file mô hình cũ".
 * Không dùng crypto.subtle vì API đó bị tắt khi mở qua http://địa-chỉ-LAN.
 */
export function fingerprint(buffer) {
  const bytes = new Uint8Array(buffer);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash = Math.imul(hash ^ bytes[i], 0x01000193);
  }
  return `${bytes.length.toString(36)}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
}
