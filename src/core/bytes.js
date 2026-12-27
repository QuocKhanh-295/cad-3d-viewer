/** Binary helpers shared by file loading, project saving and HTML export. */

/** Encodes base64 in chunks to avoid one huge intermediate string. @returns {string[]} */
export function toBase64Chunks(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 3 * 8192; // a multiple of 3, so joined chunks are still valid base64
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
 * 32-bit FNV-1a fingerprint used to recognize "the same model file as before".
 * crypto.subtle is not used because it is disabled on http://LAN-address pages.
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
  return `${(bytes / 1024 / 1024).toLocaleString('en-US', { maximumFractionDigits: 1 })} MB`;
}
