import { h } from '../dom.js';

const DURATION = { info: 4200, success: 4200, error: 9000 };

/** Thông báo ngắn. Lỗi hiện lâu hơn và được trình đọc màn hình đọc ngay. */
export class Toaster {
  constructor() {
    this.element = h('div', { class: 'toaster' });
  }

  show(message, kind = 'info') {
    const toast = h('div', { class: `toast glass is-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
      h('span', {}, message),
      h('button', { type: 'button', class: 'toast-close', 'aria-label': 'Đóng thông báo', onclick: () => toast.remove() }, '×'));
    this.element.append(toast);
    while (this.element.children.length > 3) this.element.firstElementChild.remove();
    setTimeout(() => toast.remove(), DURATION[kind]);
  }
}
