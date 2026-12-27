/**
 * Registry of export formats. 2D projections, technical sections, cloud upload… only need to call
 * `registerExporter` later, and the Save & export dialog shows the new option by itself.
 *
 * @typedef {{project: import('../core/project.js').Project, modelBytes: ArrayBuffer|null}} ExportContext
 *
 * @typedef {object} Exporter
 * @property {string} id
 * @property {string} label
 * @property {string} description
 * @property {string} action       button text
 * @property {boolean} [primary]
 * @property {boolean} [warnSize]  whether to warn about large files
 * @property {{id: string, label: string, initial: (c: ExportContext) => boolean, available: (c: ExportContext) => boolean}[]} [options]
 * @property {(context: ExportContext, options: object) => number} estimate  estimated size (bytes)
 * @property {(context: ExportContext, options: object) => Promise<{blob: Blob, fileName: string}>} run
 */

/** @type {Exporter[]} */
const exporters = [];

export const registerExporter = (exporter) => exporters.push(exporter);
export const listExporters = () => [...exporters];

/** File name that is safe on every OS and submission system: no accents, no spaces. */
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
