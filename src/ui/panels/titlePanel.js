import { h } from '../dom.js';

/** Project title and description in the bottom-left corner. Edit mode swaps the content through `setContent`. */
export class TitlePanel {
  constructor() {
    this.element = h('section', { class: 'title-panel', 'aria-label': 'Project information' });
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
