import { MODEL_SIZE } from '../../config.js';
import { listExplodeStrategies } from '../../features/explodeStrategies.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { field } from '../panels/infoCard.js';

const AXES = ['x', 'y', 'z'];
const RANGE = 300; // % of the assembly's longest side

/** Form shown inside the info card in edit mode, with an Annotation tab and an Explode direction tab. */
export class PartForm {
  tab = 'notes';

  /**
   * @param {object} actions
   * @param {() => void} actions.onRecordChange       the annotation content changed
   * @param {(tab: string) => void} actions.onTab
   * @param {(part, axis: string, value: number) => void} actions.onOffset
   * @param {(part) => void} actions.onResetPart
   * @param {(strategy: string) => void} actions.onRecompute
   */
  constructor(actions) {
    this.actions = actions;
  }

  render(record, part, strategy) {
    const tabs = [['notes', 'Annotation'], ['explode', 'Explode direction']].map(([id, label]) =>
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
        h('input', { type: 'text', value: spec.label, placeholder: 'Property', 'aria-label': `Specification ${index + 1} name`, oninput: (e) => { spec.label = e.target.value; this.actions.onRecordChange(); } }),
        h('input', { type: 'text', value: spec.value, placeholder: 'Value', 'aria-label': `Specification ${index + 1} value`, oninput: (e) => { spec.value = e.target.value; this.actions.onRecordChange(); } }),
        h('button', { type: 'button', class: 'icon-button', title: 'Remove this row', 'aria-label': `Remove specification ${index + 1}`, onclick: () => { record.specs.splice(index, 1); drawRows(); this.actions.onRecordChange(); } }, icon('trash')))));
    drawRows();
    const description = h('textarea', { rows: '4', placeholder: 'What does this part do in the assembly?', 'aria-label': 'Function', oninput: bind('description') });
    description.value = record.description;

    return [
      field('Part name', h('input', { type: 'text', value: record.name, 'aria-label': 'Part name', oninput: bind('name') })),
      field('Material', h('input', { type: 'text', value: record.material, placeholder: 'Example: C45 steel', 'aria-label': 'Material', oninput: bind('material') })),
      field('Specifications', rows,
        h('button', {
          type: 'button', class: 'text-button', onclick: () => {
            record.specs.push({ label: '', value: '' });
            drawRows();
            rows.lastElementChild.querySelector('input').focus();
          },
        }, icon('plus'), 'Add specification')),
      field('Function', description),
    ];
  }

  #explode(part, strategy) {
    this.inputs = {};
    const rows = AXES.map((axis) => {
      const slider = h('input', { type: 'range', class: `slider axis-${axis}`, min: String(-RANGE), max: String(RANGE), step: '1', 'aria-label': `Offset along ${axis.toUpperCase()}` });
      const number = h('input', { type: 'number', step: '1', 'aria-label': `Offset along ${axis.toUpperCase()}, percent` });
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

    const select = h('select', { 'aria-label': 'Auto-explode algorithm' },
      listExplodeStrategies().map(({ id, label }) => h('option', { value: id }, label)));
    select.value = strategy;

    return [
      field('Position at 100% explode',
        h('p', { class: 'hint' }, 'Drag the arrows on the model or move the sliders. 100% equals the longest side of the assembly.'),
        ...rows,
        h('button', { type: 'button', class: 'text-button', onclick: () => this.actions.onResetPart(part) }, 'Recalculate this part automatically')),
      field('Auto-explode the whole assembly',
        h('div', { class: 'strategy-row' }, select,
          h('button', { type: 'button', class: 'button', onclick: () => this.actions.onRecompute(select.value) }, 'Apply')),
        h('p', { class: 'hint' }, 'Applying overwrites the explode direction of every part.')),
    ];
  }

  /** Updates the slider values while the user drags the gizmo. */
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
