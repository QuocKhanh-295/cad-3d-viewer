import { h } from '../dom.js';
import { icon } from '../icons.js';

const VIEW_BUTTONS = [
  ['iso', 'Isometric'],
  ['front', 'Front'],
  ['top', 'Top'],
  ['right', 'Right'],
];

/** Standard view buttons, projection toggle and fit-all. */
export class ViewCluster {
  constructor({ onView, onProjection, onReset }) {
    this.projectionButton = h('button', { type: 'button', class: 'view-button', onclick: onProjection });
    this.element = h('div', { class: 'view-cluster glass', role: 'group', 'aria-label': 'View' },
      VIEW_BUTTONS.map(([name, label]) =>
        h('button', { type: 'button', class: 'view-button', title: `${label} view`, onclick: () => onView(name) },
          icon(name), h('span', {}, label))),
      h('span', { class: 'divider' }),
      this.projectionButton,
      h('button', { type: 'button', class: 'view-button', title: 'Clear the selection and show the whole assembly', onclick: onReset },
        icon('fit'), h('span', {}, 'Fit all')));
  }

  setProjection(parallel) {
    const label = parallel ? 'Parallel' : 'Perspective';
    this.projectionButton.replaceChildren(icon(parallel ? 'parallel' : 'perspective'), h('span', {}, label));
    this.projectionButton.title = parallel
      ? 'Parallel projection (true proportions, like a drawing). Click for perspective.'
      : 'Perspective projection (as the eye sees it). Click for parallel.';
  }
}
