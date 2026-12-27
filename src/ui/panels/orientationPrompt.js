import { h, svg } from '../dom.js';

const DISMISSED_KEY = 'cad-3d-viewer/portrait-ok';

/**
 * Full-screen hint asking phone users in portrait to rotate their device.
 *
 * When it shows is decided by one media query in viewer.css (portrait + narrow + touch only), so it
 * disappears by itself on rotation, never reaches desktop windows, and takes no part in hit testing
 * while hidden. This class only builds the content and remembers the dismissal.
 */
export class OrientationPrompt {
  constructor() {
    this.element = h('div', {
      class: 'orientation-prompt', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'orientation-message', hidden: wasDismissed(),
    },
    h('div', { class: 'orientation-card glass' },
      rotateIcon(),
      h('p', { id: 'orientation-message' }, 'Please rotate your device to landscape mode for the best 3D viewing and interaction experience.'),
      h('button', { type: 'button', class: 'text-button', onclick: () => this.dismiss() }, 'Continue in portrait mode')));
  }

  dismiss() {
    this.element.hidden = true;
    try {
      sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Storage can be blocked (private mode, some file:// pages): the choice then lasts until reload.
    }
  }
}

function wasDismissed() {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** A phone that turns from portrait to landscape inside two rotation arrows. */
function rotateIcon() {
  return svg('svg', { viewBox: '0 0 120 120', class: 'rotate-icon', 'aria-hidden': 'true' },
    svg('path', { class: 'rotate-arrow', d: 'M60 8a52 52 0 0 1 52 52M104 51l8 10 8-10M60 112A52 52 0 0 1 8 60M16 69 8 59 0 69' }),
    svg('g', { class: 'rotate-device' },
      svg('rect', { x: 41, y: 27, width: 38, height: 66, rx: 6 }),
      svg('path', { d: 'M55 33h10' }),
      svg('path', { class: 'rotate-part', d: 'M60 49l10 5.6v11L60 71l-10-5.4v-11zM50 54.6l10 5.4 10-5.4M60 60v11' })));
}
