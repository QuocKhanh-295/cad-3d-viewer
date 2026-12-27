import { h } from '../dom.js';
import { icon } from '../icons.js';

/**
 * Info card of the selected part. Its body is built by `renderBody`, so the editor only has to assign
 * another function to turn the card into a form, and view-only exports carry no editor code.
 */
export class InfoCard {
  /** @type {(record: import('../../core/project.js').PartRecord, part: object) => Node[]} */
  renderBody = renderReadOnlyBody;

  constructor({ onClose, onStep }) {
    this.number = h('span', { class: 'balloon' });
    this.heading = h('h2', {});
    this.body = h('div', { class: 'card-body' });
    this.counter = h('span', { class: 'card-counter' });
    this.element = h('aside', { class: 'info-card glass', hidden: true, 'aria-live': 'polite', 'aria-label': 'Part details' },
      h('header', {},
        this.number,
        this.heading,
        h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: onClose }, icon('close'))),
      this.body,
      h('footer', {},
        h('button', { type: 'button', class: 'text-button', title: 'Previous part (←)', onclick: () => onStep(-1) }, icon('previous'), 'Previous'),
        this.counter,
        h('button', { type: 'button', class: 'text-button', title: 'Next part (→)', onclick: () => onStep(1) }, 'Next', icon('next'))));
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
  if (record.material) nodes.push(field('Material', h('p', { class: 'material' }, record.material)));
  if (specs.length) {
    nodes.push(field('Specifications',
      h('dl', { class: 'spec-table' }, specs.flatMap((spec) => [h('dt', {}, spec.label), h('dd', {}, spec.value)]))));
  }
  if (record.description) nodes.push(field('Function', h('p', { class: 'prose' }, record.description)));
  if (!nodes.length) nodes.push(h('p', { class: 'empty' }, 'This part has no annotation yet.'));
  return nodes;
}

export function field(label, ...content) {
  return h('section', { class: 'field' }, h('h3', {}, label), ...content);
}
