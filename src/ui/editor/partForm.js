import { MODEL_SIZE } from '../../config.js';
import { listExplodeStrategies } from '../../features/explodeStrategies.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { field } from '../panels/infoCard.js';

const AXES = ['x', 'y', 'z'];
const RANGE = 300; // % cạnh lớn nhất của cụm

/** Biểu mẫu trong thẻ thông tin khi ở chế độ chỉnh sửa: tab Chú thích và tab Hướng phân rã. */
export class PartForm {
  tab = 'notes';

  /**
   * @param {object} actions
   * @param {() => void} actions.onRecordChange       nội dung chú thích vừa đổi
   * @param {(tab: string) => void} actions.onTab
   * @param {(part, axis: string, value: number) => void} actions.onOffset
   * @param {(part) => void} actions.onResetPart
   * @param {(strategy: string) => void} actions.onRecompute
   */
  constructor(actions) {
    this.actions = actions;
  }

  render(record, part, strategy) {
    const tabs = [['notes', 'Chú thích'], ['explode', 'Hướng phân rã']].map(([id, label]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === this.tab), onclick: () => this.actions.onTab(id) }, label));
    return [
      h('div', { class: 'segmented is-tabs', role: 'tablist' }, tabs),
      ...(this.tab === 'notes' ? this.#notes(record) : this.#explode(part, strategy)),
    ];
  }

  #notes(record) {
    const bind = (key) => (event) => {
      record[key] = event.target.value;
      this.actions.onRecordChange();
    };
    const rows = h('div', { class: 'spec-rows' });
    const drawRows = () => rows.replaceChildren(...record.specs.map((spec, index) =>
      h('div', { class: 'spec-row' },
        h('input', { type: 'text', value: spec.label, placeholder: 'Thông số', 'aria-label': `Tên thông số ${index + 1}`, oninput: (e) => { spec.label = e.target.value; this.actions.onRecordChange(); } }),
        h('input', { type: 'text', value: spec.value, placeholder: 'Giá trị', 'aria-label': `Giá trị thông số ${index + 1}`, oninput: (e) => { spec.value = e.target.value; this.actions.onRecordChange(); } }),
        h('button', { type: 'button', class: 'icon-button', title: 'Xoá dòng này', 'aria-label': `Xoá thông số ${index + 1}`, onclick: () => { record.specs.splice(index, 1); drawRows(); this.actions.onRecordChange(); } }, icon('trash')))));
    drawRows();
    const description = h('textarea', { rows: '4', placeholder: 'Chi tiết này làm nhiệm vụ gì trong cụm?', 'aria-label': 'Chức năng', oninput: bind('description') });
    description.value = record.description;

    return [
      field('Tên chi tiết', h('input', { type: 'text', value: record.name, 'aria-label': 'Tên chi tiết', oninput: bind('name') })),
      field('Vật liệu', h('input', { type: 'text', value: record.material, placeholder: 'Ví dụ: Thép C45', 'aria-label': 'Vật liệu', oninput: bind('material') })),
      field('Thông số kỹ thuật', rows,
        h('button', {
          type: 'button', class: 'text-button', onclick: () => {
            record.specs.push({ label: '', value: '' });
            drawRows();
            rows.lastElementChild.querySelector('input').focus();
          },
        }, icon('plus'), 'Thêm thông số')),
      field('Chức năng', description),
    ];
  }

  #explode(part, strategy) {
    this.inputs = {};
    const rows = AXES.map((axis) => {
      const slider = h('input', { type: 'range', class: `slider axis-${axis}`, min: String(-RANGE), max: String(RANGE), step: '1', 'aria-label': `Dịch theo trục ${axis.toUpperCase()}` });
      const number = h('input', { type: 'number', step: '1', 'aria-label': `Dịch theo trục ${axis.toUpperCase()}, phần trăm` });
      const push = (event) => {
        const value = event.target.valueAsNumber;
        if (Number.isFinite(value)) this.actions.onOffset(part, axis, (value / 100) * MODEL_SIZE);
      };
      slider.addEventListener('input', push);
      number.addEventListener('input', push);
      this.inputs[axis] = { slider, number };
      return h('div', { class: 'offset-row' }, h('span', { class: `axis-tag axis-${axis}` }, axis.toUpperCase()), slider, number, h('span', { class: 'unit' }, '%'));
    });
    this.syncOffsets(part);

    const select = h('select', { 'aria-label': 'Thuật toán tự phân rã' },
      listExplodeStrategies().map(({ id, label }) => h('option', { value: id }, label)));
    select.value = strategy;

    return [
      field('Vị trí khi phân rã 100%',
        h('p', { class: 'hint' }, 'Kéo mũi tên trên mô hình hoặc chỉnh thanh trượt. 100% bằng cạnh dài nhất của cụm.'),
        ...rows,
        h('button', { type: 'button', class: 'text-button', onclick: () => this.actions.onResetPart(part) }, 'Để máy tự tính lại chi tiết này')),
      field('Tự phân rã cả cụm',
        h('div', { class: 'strategy-row' }, select,
          h('button', { type: 'button', class: 'button', onclick: () => this.actions.onRecompute(select.value) }, 'Áp dụng')),
        h('p', { class: 'hint' }, 'Áp dụng sẽ ghi đè hướng tách của mọi chi tiết.')),
    ];
  }

  /** Cập nhật số trên thanh trượt khi người dùng kéo gizmo. */
  syncOffsets(part) {
    if (this.tab !== 'explode' || !this.inputs) return;
    for (const axis of AXES) {
      const percent = Math.round((part.explodeOffset[axis] / MODEL_SIZE) * 100);
      const { slider, number } = this.inputs[axis];
      slider.value = percent;
      if (document.activeElement !== number) number.value = percent;
    }
  }
}
