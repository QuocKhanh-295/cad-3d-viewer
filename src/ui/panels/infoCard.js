import { h } from '../dom.js';
import { icon } from '../icons.js';

/**
 * Thẻ thông tin của chi tiết đang chọn. Phần thân do `renderBody` dựng nên trình soạn thảo
 * chỉ cần gán hàm khác là thẻ chuyển thành biểu mẫu; bản xuất chỉ-xem không kéo theo mã soạn thảo.
 */
export class InfoCard {
  /** @type {(record: import('../../core/project.js').PartRecord, part: object) => Node[]} */
  renderBody = renderReadOnlyBody;

  constructor({ onClose, onStep }) {
    this.number = h('span', { class: 'balloon' });
    this.heading = h('h2', {});
    this.body = h('div', { class: 'card-body' });
    this.counter = h('span', { class: 'card-counter' });
    this.element = h('aside', { class: 'info-card glass', hidden: true, 'aria-live': 'polite', 'aria-label': 'Thông tin chi tiết' },
      h('header', {},
        this.number,
        this.heading,
        h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Đóng', title: 'Đóng (phím Esc)', onclick: onClose }, icon('close'))),
      this.body,
      h('footer', {},
        h('button', { type: 'button', class: 'text-button', title: 'Chi tiết liền trước (phím ←)', onclick: () => onStep(-1) }, icon('previous'), 'Lùi'),
        this.counter,
        h('button', { type: 'button', class: 'text-button', title: 'Chi tiết kế tiếp (phím →)', onclick: () => onStep(1) }, 'Tiếp', icon('next'))));
  }

  show(record, part, total) {
    this.number.textContent = part.index + 1;
    this.heading.textContent = record.name;
    this.counter.textContent = `${part.index + 1} / ${total}`;
    this.body.replaceChildren(...this.renderBody(record, part));
    this.body.scrollTop = 0;
    this.element.hidden = false;
  }

  setHeading(name) {
    this.heading.textContent = name;
  }

  hide() {
    this.element.hidden = true;
  }
}

function renderReadOnlyBody(record) {
  const specs = record.specs.filter((spec) => spec.label || spec.value);
  const nodes = [];
  if (record.material) nodes.push(field('Vật liệu', h('p', { class: 'material' }, record.material)));
  if (specs.length) {
    nodes.push(field('Thông số kỹ thuật',
      h('dl', { class: 'spec-table' }, specs.flatMap((spec) => [h('dt', {}, spec.label), h('dd', {}, spec.value)]))));
  }
  if (record.description) nodes.push(field('Chức năng', h('p', { class: 'prose' }, record.description)));
  if (!nodes.length) nodes.push(h('p', { class: 'empty' }, 'Chi tiết này chưa có chú thích.'));
  return nodes;
}

export function field(label, ...content) {
  return h('section', { class: 'field' }, h('h3', {}, label), ...content);
}
