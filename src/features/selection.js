import { DoubleSide, Raycaster, Vector2 } from 'three';
import { Emitter } from '../core/emitter.js';

const CLICK_TOLERANCE = 6; // px, phân biệt bấm với kéo xoay
const SLOW_PICK_MS = 14;

/**
 * Chọn chi tiết bằng chuột/cảm ứng.
 * Sự kiện: `pick` (Part hoặc null khi bấm ra ngoài), `hover` (Part hoặc null).
 */
export class SelectionController extends Emitter {
  hovered = null;
  /** Tạm khoá khi người dùng đang kéo gizmo. */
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

  /** Dò tối đa một lần mỗi khung hình; mô hình quá nặng thì tắt hẳn để giữ thao tác xoay mượt. */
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
   * Khi đang cắt, tia có thể xuyên qua mặt cắt đặc và chạm mặt sau của chính chi tiết đó.
   * Xét cả hai mặt thì điểm chạm đầu tiên luôn thuộc chi tiết người dùng nhìn thấy.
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
