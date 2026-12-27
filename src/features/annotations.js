import { Vector3 } from 'three';
import { h, svg } from '../ui/dom.js';

const PILL_HEIGHT = 26;
const GAP = 5;
/** Label positions around the anchor, tried from nearest to farthest. */
const ANGLES = [-90, -55, -125, -25, -155, 0, 180, 30, 150, 60, 120, 90].map((deg) => (deg * Math.PI) / 180);
const RADII = [30, 52, 80, 115, 155];
/** Crowded assemblies only get labels close to their parts, avoiding a web of long leader lines. */
const CROWDED = { count: 30, rings: 2 };
const DOT_RADIUS = 11;

/**
 * 3D pill labels that follow the parts, numbered like item balloons on an assembly drawing.
 * Labels avoid each other and the panels; when space runs out they shrink to a dot that is still clickable.
 */
export class AnnotationLayer {
  visible = true;
  #labels = [];
  #assembly = null;
  #anchor = new Vector3();
  #lastTime = 0;

  /**
   * @param {object} options
   * @param {() => HTMLElement[]} options.obstacles  panels that labels must not cover
   */
  constructor(viewer, { onPick, onHover, obstacles }) {
    this.viewer = viewer;
    this.onPick = onPick;
    this.onHover = onHover;
    this.obstacles = obstacles;
    this.lines = svg('svg', { class: 'label-lines', 'aria-hidden': 'true' });
    this.callout = svg('polyline', { class: 'callout-line' });
    this.calloutDot = svg('circle', { class: 'callout-dot', r: 4.5 });
    this.calloutRing = svg('circle', { class: 'callout-ring', r: 11 });
    this.lines.append(this.callout, this.calloutRing, this.calloutDot);
    this.root = h('div', { class: 'label-layer' }, this.lines);
    viewer.container.append(this.root);
    viewer.on('render', (now) => this.#layout(now));
  }

  /** @param {(part) => string} getName */
  attach(assembly, explode, section, getName) {
    this.#labels.forEach(({ pill, line }) => (pill.remove(), line.remove()));
    this.#assembly = assembly;
    this.explode = explode;
    this.section = section;
    this.getName = getName;
    this.#labels = assembly.parts.map((part) => {
      const text = h('span', { class: 'pill-name' });
      const pill = h('button', {
        class: 'pill',
        type: 'button',
        onclick: () => this.onPick(part),
        onpointerenter: () => this.onHover(part),
        onpointerleave: () => this.onHover(null),
        // Scrolling over a label still zooms the model.
        onwheel: (event) => this.viewer.canvas.dispatchEvent(new WheelEvent('wheel', event)),
      }, h('span', { class: 'pill-number' }, String(part.index + 1)), text);
      const line = svg('line', { class: 'label-line' });
      this.lines.prepend(line);
      this.root.append(pill);
      return { part, pill, text, line, width: 0, x: 0, y: 0, slot: null, placed: false };
    });
    this.refreshNames();
  }

  refreshNames() {
    for (const label of this.#labels) {
      const name = this.getName(label.part);
      label.text.textContent = name;
      label.pill.title = name;
      label.width = 0; // measured again on the next layout
    }
    this.viewer.invalidate();
  }

  setVisible(visible) {
    this.visible = visible;
    this.viewer.invalidate();
  }

  /**
   * @param {object} state
   * @param {Part|null} state.selected
   * @param {Part|null} state.hovered
   * @param {HTMLElement|null} state.card  info card that the callout line connects to
   */
  setState({ selected, hovered, card }) {
    this.selected = selected;
    this.hovered = hovered;
    this.card = card;
    this.viewer.invalidate();
  }

  #layout(now) {
    if (!this.#assembly) return;
    const { clientWidth: width, clientHeight: height } = this.viewer.container;
    const { camera } = this.viewer;
    const elapsed = Math.min(64, now - this.#lastTime);
    this.#lastTime = now;
    const follow = 1 - Math.exp(-elapsed / 70);

    const measured = this.#labels.filter((label) => !label.width);
    if (measured.length) {
      measured.forEach((label) => label.pill.classList.remove('is-dot'));
      measured.forEach((label) => (label.width = label.pill.offsetWidth));
    }

    let centerX = 0, centerY = 0;
    const active = [];
    for (const label of this.#labels) {
      const point = label.part.center(this.explode.amount, this.#anchor);
      const distance = point.distanceTo(camera.position);
      point.project(camera);
      label.ax = ((point.x + 1) / 2) * width;
      label.ay = ((1 - point.y) / 2) * height;
      label.distance = distance;
      const onScreen = point.z > -1 && point.z < 1 && label.ax > -20 && label.ax < width + 20 && label.ay > -20 && label.ay < height + 20;
      const emphasised = label.part === this.selected || label.part === this.hovered;
      label.emphasised = emphasised;
      label.show = onScreen && !this.section.hidesPart(label.part) && (this.visible || label.part === this.hovered);
      if (!label.show) continue;
      centerX += label.ax;
      centerY += label.ay;
      active.push(label);
    }
    centerX /= active.length || 1;
    centerY /= active.length || 1;

    const bounds = this.root.getBoundingClientRect();
    const occupied = this.obstacles().map((element) => {
      const rect = element.getBoundingClientRect();
      return [rect.left - bounds.left - 6, rect.top - bounds.top - 6, rect.right - bounds.left + 6, rect.bottom - bounds.top + 6];
    });

    active.sort((a, b) => (b.emphasised - a.emphasised) || (a.distance - b.distance) || (a.part.index - b.part.index));
    let settling = false;
    for (const label of active) {
      label.slot = this.#findSlot(label, occupied, width, height, centerX, centerY);
      if (!label.slot && !this.#claimDot(label, occupied)) {
        label.show = false; // the label returns when the user zooms in or explodes further
        continue;
      }
      const goalX = label.slot?.x ?? label.ax;
      const goalY = label.slot?.y ?? label.ay;
      const offsetX = goalX - label.ax, offsetY = goalY - label.ay;
      if (!label.placed) {
        label.x = offsetX;
        label.y = offsetY;
        label.placed = true;
      } else {
        const dx = offsetX - label.x, dy = offsetY - label.y;
        const k = Math.hypot(dx, dy) < 0.6 ? 1 : follow;
        label.x += dx * k;
        label.y += dy * k;
        settling ||= k < 1;
      }
    }

    for (const label of this.#labels) this.#draw(label);
    this.#drawCallout(bounds);
    if (settling) this.viewer.invalidate();
  }

  /** Picks the best free slot: near the anchor, away from the center, preferring the previous slot to avoid jumping. */
  #findSlot(label, occupied, width, height, centerX, centerY) {
    const halfWidth = label.width / 2;
    const outward = Math.atan2(label.ay - centerY, label.ax - centerX);
    const lopsided = Math.hypot(label.ay - centerY, label.ax - centerX) > 40;
    let best = null;
    const crowded = this.#labels.length > CROWDED.count && !label.emphasised;
    const rings = crowded ? CROWDED.rings : RADII.length;
    for (let r = 0; r < rings; r++) {
      for (let a = 0; a < ANGLES.length; a++) {
        const angle = ANGLES[a];
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const x = label.ax + cos * (RADII[r] + halfWidth * Math.abs(cos));
        const y = label.ay + sin * (RADII[r] + PILL_HEIGHT / 2);
        const rect = [x - halfWidth - GAP, y - PILL_HEIGHT / 2 - GAP, x + halfWidth + GAP, y + PILL_HEIGHT / 2 + GAP];
        if (rect[0] < 4 || rect[1] < 4 || rect[2] > width - 4 || rect[3] > height - 4) continue;
        const key = r * 100 + a;
        const turn = lopsided ? Math.abs(Math.atan2(Math.sin(angle - outward), Math.cos(angle - outward))) : 0;
        const cost = RADII[r] + a * 1.5 + turn * 10 - (label.slot?.key === key ? 34 : 0);
        if (best && cost >= best.cost) continue;
        if (occupied.some((o) => rect[0] < o[2] && rect[2] > o[0] && rect[1] < o[3] && rect[3] > o[1])) continue;
        best = { x, y, key, cost, rect };
      }
    }
    if (best) occupied.push(best.rect);
    return best;
  }

  /** No room for a full label: keep a numbered dot at the anchor if it doesn't cover anything else. */
  #claimDot({ ax, ay, emphasised }, occupied) {
    const rect = [ax - DOT_RADIUS, ay - DOT_RADIUS, ax + DOT_RADIUS, ay + DOT_RADIUS];
    const blocked = occupied.some((o) => rect[0] < o[2] && rect[2] > o[0] && rect[1] < o[3] && rect[3] > o[1]);
    if (blocked && !emphasised) return false;
    occupied.push(rect);
    return true;
  }

  #draw(label) {
    const { pill, line } = label;
    pill.hidden = !label.show;
    line.style.display = label.show && label.slot ? '' : 'none';
    if (!label.show) {
      label.placed = false;
      return;
    }
    const x = label.ax + label.x, y = label.ay + label.y;
    pill.classList.toggle('is-dot', !label.slot);
    pill.classList.toggle('is-selected', label.part === this.selected);
    pill.classList.toggle('is-hovered', label.part === this.hovered);
    pill.classList.toggle('is-faded', Boolean(this.selected) && !label.emphasised);
    pill.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    pill.style.zIndex = label.emphasised ? 2 : 1;
    if (!label.slot) return;
    // The leader stops at the label's edge instead of running under the text.
    const dx = -label.x, dy = -label.y;
    const t = Math.min(1, (label.width / 2) / Math.max(1e-3, Math.abs(dx)), (PILL_HEIGHT / 2) / Math.max(1e-3, Math.abs(dy)));
    line.setAttribute('x1', label.ax.toFixed(1));
    line.setAttribute('y1', label.ay.toFixed(1));
    line.setAttribute('x2', (x + dx * t).toFixed(1));
    line.setAttribute('y2', (y + dy * t).toFixed(1));
    line.classList.toggle('is-faded', Boolean(this.selected) && !label.emphasised);
  }

  /** Callout line from the info card to the selected part. */
  #drawCallout(bounds) {
    const label = this.selected && this.#labels[this.selected.index];
    const rect = this.card?.getBoundingClientRect();
    const visible = Boolean(label) && !this.section.hidesPart(label.part) && rect && rect.left - bounds.left > label.ax + 40;
    for (const element of [this.callout, this.calloutDot, this.calloutRing]) element.style.display = visible ? '' : 'none';
    if (!visible) return;
    const cardX = rect.left - bounds.left;
    const cardY = rect.top - bounds.top + 34;
    const elbow = Math.max(label.ax + 24, cardX - 70);
    this.callout.setAttribute('points', `${label.ax},${label.ay} ${elbow},${cardY} ${cardX},${cardY}`);
    for (const circle of [this.calloutDot, this.calloutRing]) {
      circle.setAttribute('cx', label.ax);
      circle.setAttribute('cy', label.ay);
    }
  }
}
