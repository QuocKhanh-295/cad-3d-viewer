import { h } from '../dom.js';
import { icon } from '../icons.js';

/** Thanh trên cùng của trình soạn thảo: mở file, chế độ chỉnh sửa, lưu và xuất. */
export class TopBar {
  constructor({ onOpen, onDemo, onToggleEdit, onExport }) {
    this.fileName = h('strong', {});
    this.fileMeta = h('span', {});
    this.demoButton = h('button', { type: 'button', class: 'text-button', onclick: onDemo }, 'Về mô hình mẫu');
    this.editButton = h('button', { type: 'button', class: 'button', onclick: onToggleEdit }, icon('edit'), h('span', {}, 'Chỉnh sửa'));
    this.chip = h('div', { class: 'file-chip' }, this.fileName, this.fileMeta, this.demoButton);
    this.actions = h('div', { class: 'top-actions' },
      h('button', { type: 'button', class: 'button', title: 'Mở .glb, .gltf (kèm .bin và ảnh) hoặc dự án .json', onclick: onOpen }, icon('open'), h('span', {}, 'Mở file')),
      this.editButton,
      h('button', { type: 'button', class: 'button is-primary', onclick: onExport }, icon('export'), h('span', {}, 'Lưu và xuất')));
    this.element = h('header', { class: 'top-bar' }, this.chip, this.actions);
  }

  setModel(ref, partCount) {
    this.fileName.textContent = ref.name;
    this.fileMeta.textContent = `${partCount} chi tiết`;
    this.demoButton.hidden = ref.kind === 'demo';
  }

  setEditing(editing) {
    this.editButton.setAttribute('aria-pressed', editing);
    this.editButton.lastElementChild.textContent = editing ? 'Xong' : 'Chỉnh sửa';
  }
}
