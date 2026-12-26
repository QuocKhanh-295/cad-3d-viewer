import { h } from '../dom.js';

/** Tiêu đề và mô tả dự án ở góc dưới trái. Chế độ soạn thảo thay nội dung qua `setContent`. */
export class TitlePanel {
  constructor() {
    this.element = h('section', { class: 'title-panel', 'aria-label': 'Thông tin dự án' });
  }

  render({ title, description }) {
    this.element.classList.remove('is-editing');
    this.element.replaceChildren(
      h('h1', {}, title),
      ...(description ? [h('p', {}, description)] : []),
    );
  }

  setContent(...nodes) {
    this.element.classList.add('is-editing');
    this.element.replaceChildren(...nodes);
  }
}
