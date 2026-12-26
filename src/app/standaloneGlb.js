/** Điểm vào của file xuất từ mô hình người dùng: đọc GLB base64 nhúng trong trang. */
import { fromBase64 } from '../core/bytes.js';
import { loadGlb } from '../loaders/gltfAdapter.js';
import { startStandalone } from './standaloneShell.js';

export const start = (root) => startStandalone(root, async (project) => {
  const holder = document.getElementById('model-data');
  const bytes = fromBase64(holder.textContent);
  holder.remove(); // giải phóng chuỗi base64 khỏi bộ nhớ
  return loadGlb(bytes, project.model.name);
});
