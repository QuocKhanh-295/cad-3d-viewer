import { parseProjectJson } from '../core/project.js';
import { h } from '../ui/dom.js';
import { ViewerApp } from './viewerApp.js';

/**
 * Khung chung của file HTML xuất ra: đọc dữ liệu nhúng trong trang rồi mở trình xem.
 * @param {HTMLElement} root
 * @param {(project) => Promise<import('../loaders/modelLoaderAdapter.js').LoadedModel>} loadModel
 */
export async function startStandalone(root, loadModel) {
  try {
    const project = parseProjectJson(JSON.parse(document.getElementById('project-data').textContent));
    const app = new ViewerApp(root);
    app.setModel(await loadModel(project), project);
    app.toaster.show('Bấm vào một chi tiết để xem thông tin. Kéo để xoay, cuộn để phóng to.');
  } catch (error) {
    console.error(error);
    root.replaceChildren(h('p', { class: 'boot-error' }, describeStartError(error)));
  }
}

export function describeStartError(error) {
  return /WebGL/i.test(String(error?.message))
    ? 'Trình duyệt không khởi tạo được đồ hoạ 3D (WebGL 2). Hãy bật tăng tốc phần cứng hoặc thử trình duyệt khác.'
    : `Không mở được mô hình. ${error?.message ?? error}`;
}
