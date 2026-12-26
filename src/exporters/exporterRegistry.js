/**
 * Danh bạ các kiểu xuất. Hình chiếu 2D, mặt cắt kỹ thuật, tải lên cloud… sau này chỉ cần
 * gọi `registerExporter`, hộp thoại Lưu và xuất tự hiện thêm lựa chọn.
 *
 * @typedef {{project: import('../core/project.js').Project, modelBytes: ArrayBuffer|null}} ExportContext
 *
 * @typedef {object} Exporter
 * @property {string} id
 * @property {string} label
 * @property {string} description
 * @property {string} action       chữ trên nút
 * @property {boolean} [primary]
 * @property {boolean} [warnSize]  có cảnh báo dung lượng hay không
 * @property {{id: string, label: string, initial: (c: ExportContext) => boolean, available: (c: ExportContext) => boolean}[]} [options]
 * @property {(context: ExportContext, options: object) => number} estimate  dung lượng ước tính (byte)
 * @property {(context: ExportContext, options: object) => Promise<{blob: Blob, fileName: string}>} run
 */

/** @type {Exporter[]} */
const exporters = [];

export const registerExporter = (exporter) => exporters.push(exporter);
export const listExporters = () => [...exporters];

/** Tên file an toàn cho mọi hệ điều hành và hệ thống nộp bài: không dấu, không khoảng trắng. */
export function safeFileName(title, extension) {
  const base = title
    .replace(/[đĐ]/g, (char) => (char === 'đ' ? 'd' : 'D'))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .toLowerCase();
  return `${base || 'du-an'}.${extension}`;
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
