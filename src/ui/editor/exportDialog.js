import { LIMITS } from '../../config.js';
import { formatBytes } from '../../core/bytes.js';
import { listExporters } from '../../exporters/exporterRegistry.js';
import { h } from '../dom.js';

/**
 * Hộp thoại lưu và xuất. Danh sách lựa chọn lấy từ exporterRegistry, nên thêm định dạng mới
 * (bản vẽ hình chiếu, PDF…) không phải sửa giao diện này.
 */
export class ExportDialog {
  /** @param {(exporter, options) => Promise<void>} onRun */
  constructor(root, onRun) {
    this.onRun = onRun;
    this.element = h('dialog', { class: 'export-dialog glass', 'aria-labelledby': 'export-title' });
    this.element.addEventListener('click', (event) => event.target === this.element && this.element.close());
    root.append(this.element);
  }

  open(context) {
    this.element.replaceChildren(
      h('h2', { id: 'export-title' }, 'Lưu và xuất'),
      ...listExporters().map((exporter) => this.#option(exporter, context)),
      h('footer', {}, h('button', { type: 'button', class: 'button', onclick: () => this.element.close() }, 'Đóng')),
    );
    this.element.showModal();
  }

  #option(exporter, context) {
    const options = Object.fromEntries((exporter.options ?? []).map((option) => [option.id, option.initial(context)]));
    const size = h('p', { class: 'export-size' });
    const refreshSize = () => {
      const bytes = exporter.estimate(context, options);
      const level = !exporter.warnSize ? 'ok' : bytes > LIMITS.exportDangerBytes ? 'danger' : bytes > LIMITS.exportWarnBytes ? 'warn' : 'ok';
      size.dataset.level = level;
      size.textContent = {
        ok: `Dung lượng khoảng ${formatBytes(bytes)}.`,
        warn: `Dung lượng khoảng ${formatBytes(bytes)}, vượt mức đính kèm 25 MB của Gmail. Hãy gửi qua Google Drive hoặc giảm lưới mô hình trước khi xuất.`,
        danger: `Dung lượng khoảng ${formatBytes(bytes)}. Máy yếu có thể mở rất chậm hoặc hết bộ nhớ. Nên giảm lưới (decimate) và nén texture rồi nạp lại.`,
      }[level];
    };
    refreshSize();

    const button = h('button', { type: 'button', class: `button${exporter.primary ? ' is-primary' : ''}` }, exporter.action);
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Đang tạo file…';
      try {
        await this.onRun(exporter, options);
        this.element.close();
      } finally {
        button.disabled = false;
        button.textContent = exporter.action;
      }
    });

    const toggles = (exporter.options ?? []).filter((option) => option.available(context)).map((option) =>
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: options[option.id], onchange: (event) => { options[option.id] = event.target.checked; refreshSize(); } }),
        option.label));
    return h('section', { class: 'export-option' },
      h('div', {}, h('h3', {}, exporter.label), h('p', {}, exporter.description), ...toggles, size),
      button);
  }
}
