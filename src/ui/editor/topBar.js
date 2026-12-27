import { h } from '../dom.js';
import { icon } from '../icons.js';

/** The editor's top bar: open a file, toggle edit mode, save and export. */
export class TopBar {
  constructor({ onOpen, onDemo, onToggleEdit, onExport }) {
    this.fileName = h('strong', {});
    this.fileMeta = h('span', {});
    this.demoButton = h('button', { type: 'button', class: 'text-button', onclick: onDemo }, 'Back to sample model');
    this.editButton = h('button', { type: 'button', class: 'button', onclick: onToggleEdit }, icon('edit'), h('span', {}, 'Edit'));
    this.chip = h('div', { class: 'file-chip' }, this.fileName, this.fileMeta, this.demoButton);
    this.actions = h('div', { class: 'top-actions' },
      h('button', { type: 'button', class: 'button', title: 'Open .step, .iges, .obj, .glb, .gltf (with companion files) or a .json project', onclick: onOpen }, icon('open'), h('span', {}, 'Open file')),
      this.editButton,
      h('button', { type: 'button', class: 'button is-primary', onclick: onExport }, icon('export'), h('span', {}, 'Save & export')));
    this.element = h('header', { class: 'top-bar' }, this.chip, this.actions);
  }

  setModel(ref, partCount) {
    this.fileName.textContent = ref.name;
    this.fileMeta.textContent = partCount === 1 ? '1 part' : `${partCount} parts`;
    this.demoButton.hidden = ref.kind === 'demo';
  }

  setEditing(editing) {
    this.editButton.setAttribute('aria-pressed', editing);
    this.editButton.lastElementChild.textContent = editing ? 'Done' : 'Edit';
  }
}
