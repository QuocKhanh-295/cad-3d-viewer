import { h } from '../dom.js';

const DURATION = { info: 4200, success: 4200, warning: 9000, error: 9000 };

/** Short notifications. Warnings and errors stay longer; errors are announced immediately by screen readers. */
export class Toaster {
  constructor() {
    this.element = h('div', { class: 'toaster' });
  }

  show(message, kind = 'info') {
    const toast = h('div', { class: `toast glass is-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
      h('span', {}, message),
      h('button', { type: 'button', class: 'toast-close', 'aria-label': 'Dismiss notification', onclick: () => toast.remove() }, '×'));
    this.element.append(toast);
    while (this.element.children.length > 3) this.element.firstElementChild.remove();
    setTimeout(() => toast.remove(), DURATION[kind]);
  }
}
