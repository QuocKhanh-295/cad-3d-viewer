import { DoubleSide, Raycaster, Vector2 } from 'three';
import { Emitter } from '../core/emitter.js';

const CLICK_TOLERANCE = 6; // px, tells a click from a rotating drag
const SLOW_PICK_MS = 14;

/**
 * Part selection by mouse or touch.
 * Events: `pick` (Part, or null when clicking outside), `hover` (Part or null).
 */
export class SelectionController extends Emitter {
  hovered = null;
  /** Locked while the user is dragging the gizmo. */
  suspended = false;

  #raycaster = new Raycaster();
  #pointer = new Vector2();
  #pending = false;
  #down = null;
  #abort = new AbortController();

  constructor(viewer, section) {
    super();
    this.viewer = viewer;
    this.section = section;
    this.#raycaster.params.Line.threshold = 0.05;
    this.#raycaster.params.Points.threshold = 0.05;

    const { canvas } = viewer;
    const options = { signal: this.#abort.signal };
    canvas.addEventListener('pointerdown', (event) => {
      this.#down = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    }, options);
    canvas.addEventListener('pointerup', (event) => {
      const down = this.#down;
      this.#down = null;
      if (!down || this.suspended || Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_TOLERANCE) return;
      this.#aim(event);
      this.emit('pick', this.#pick());
    }, options);
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || event.buttons) return;
      this.#aim(event);
      this.#pending = true;
    }, options);
    canvas.addEventListener('pointerleave', () => {
      this.#pending = false;
      this.setHovered(null);
    }, options);
    viewer.on('frame', () => this.#hoverOnce());
  }

  attach(assembly) {
    this.hovered = null;
    this.targets = [];
    this.owner = new Map();
    for (const part of assembly.parts) {
      for (const object of part.objects) {
        this.targets.push(object);
        this.owner.set(object, part);
      }
    }
    this.hoverEnabled = true;
  }

  setHovered(part) {
    if (part === this.hovered) return;
    this.hovered = part;
    this.viewer.canvas.style.cursor = part ? 'pointer' : '';
    this.emit('hover', part);
  }

  dispose() {
    this.#abort.abort();
  }

  #aim(event) {
    const rect = this.viewer.canvas.getBoundingClientRect();
    this.#pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  /** Picks at most once per frame; turned off for very heavy models to keep rotation smooth. */
  #hoverOnce() {
    if (!this.#pending || this.suspended || !this.hoverEnabled) return;
    this.#pending = false;
    const start = performance.now();
    this.setHovered(this.#pick());
    if (performance.now() - start > SLOW_PICK_MS) {
      this.slowPicks = (this.slowPicks ?? 0) + 1;
      if (this.slowPicks > 6) this.hoverEnabled = false;
    }
  }

  #pick() {
    if (!this.targets) return null;
    this.#raycaster.setFromCamera(this.#pointer, this.viewer.camera);
    const restore = this.section.enabled ? this.#forceDoubleSide() : null;
    const hits = this.#raycaster.intersectObjects(this.targets, false);
    restore?.();
    const hit = hits.find(({ point }) => !this.section.hides(point));
    return hit ? this.owner.get(hit.object) : null;
  }

  /**
   * With a section active, a ray can pass through the filled cap and hit the back face of the same part.
   * Testing both sides makes the first hit always belong to the part the user sees.
   */
  #forceDoubleSide() {
    const saved = new Map();
    for (const object of this.targets) {
      for (const material of [object.material].flat()) {
        if (saved.has(material)) continue;
        saved.set(material, material.side);
        material.side = DoubleSide;
      }
    }
    return () => saved.forEach((side, material) => (material.side = side));
  }
}
