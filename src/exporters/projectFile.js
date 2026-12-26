import { toBase64 } from '../core/bytes.js';
import { parseProjectJson, toProjectJson } from '../core/project.js';
import { safeFileName } from './exporterRegistry.js';

/** @type {import('./exporterRegistry.js').Exporter} */
export const projectExporter = {
  id: 'project-json',
  label: 'File dự án để sửa tiếp',
  description: 'Giữ tiêu đề, chú thích và hướng phân rã. Mở lại bằng nút Mở file.',
  action: 'Lưu .json',
  options: [
    {
      id: 'embedModel',
      label: 'Nhúng kèm mô hình (không cần giữ file .glb riêng)',
      initial: ({ modelBytes }) => Boolean(modelBytes) && modelBytes.byteLength < 40 * 1024 * 1024,
      available: ({ modelBytes }) => Boolean(modelBytes),
    },
  ],
  estimate({ project, modelBytes }, { embedModel }) {
    const config = new Blob([JSON.stringify(toProjectJson(project))]).size;
    return config + (embedModel && modelBytes ? modelBytes.byteLength * (4 / 3) : 0);
  },
  async run({ project, modelBytes }, { embedModel }) {
    const json = toProjectJson(project, embedModel && modelBytes ? toBase64(modelBytes) : null);
    return {
      blob: new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }),
      fileName: safeFileName(project.title, 'json'),
    };
  },
};

/** @param {File} file */
export async function readProjectFile(file) {
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error(`Không đọc được ${file.name}: nội dung không phải JSON hợp lệ.`);
  }
  return parseProjectJson(raw);
}
