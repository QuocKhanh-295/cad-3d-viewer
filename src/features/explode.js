import { BufferGeometry, Float32BufferAttribute, LineDashedMaterial, LineSegments, Vector3 } from 'three';
import { COLORS, EXPLODE, MODEL_SIZE } from '../config.js';
import { ease } from '../core/animator.js';
import { Emitter } from '../core/emitter.js';
import { computeExplode } from './explodeStrategies.js';

/**
 * Điều khiển mức phân rã 0 → 1 và đường gióng nối về vị trí lắp.
 * Sự kiện: `change` {from, to} mỗi khi các chi tiết dịch chuyển.
 */
export class ExplodeController extends Emitter {
  amount = 0;
  /** Mức đang hướng tới; khác `amount` khi chuyển động chưa xong. */
  goal = 0;
  #tween = null;

  constructor(assembly, viewer) {
    super();
    this.assembly = assembly;
    this.viewer = viewer;
    this.traces = new LineSegments(
      new BufferGeometry(),
      new LineDashedMaterial({
        color: COLORS.accent, transparent: true, opacity: 0.42, dashSize: 0.16, gapSize: 0.1, depthWrite: false,
      }),
    );
    this.traces.frustumCulled = false;
    this.traces.renderOrder = 2;
    viewer.scene.add(this.traces);
  }

  toggle() {
    this.setAmount(this.goal > 0.5 ? 0 : 1, EXPLODE.toggleMs);
  }

  /** @param {number} duration mili giây; 0 = tức thì */
  setAmount(goal, duration = EXPLODE.toggleMs) {
    this.goal = Math.min(1, Math.max(0, goal));
    this.#tween?.cancel();
    const from = this.amount;
    this.#tween = this.viewer.animator.add({
      duration: Math.abs(this.goal - from) < 1e-4 ? 0 : duration,
      easing: duration <= EXPLODE.sliderMs ? ease.outCubic : ease.inOutCubic,
      onUpdate: (k) => this.#apply(from + (this.goal - from) * k),
    });
  }

  /** Tính lại offset cho mọi chi tiết (hoặc chỉ các chi tiết trong `only`) theo thuật toán. */
  computeOffsets(strategyId, only = null) {
    const { parts } = this.assembly;
    const blocks = parts.map((part) => ({
      center: part.restCenter.toArray(),
      half: part.size.toArray().map((value) => value / 2),
    }));
    const offsets = computeExplode(strategyId, blocks, {
      gap: EXPLODE.gap * MODEL_SIZE,
      maxSpread: EXPLODE.maxSpread * MODEL_SIZE,
    });
    parts.forEach((part, i) => {
      if (!only || only.includes(part)) part.explodeOffset.fromArray(offsets[i]);
    });
    this.refresh();
  }

  /** Áp lại vị trí sau khi offset của chi tiết bị sửa từ bên ngoài. */
  refresh() {
    this.#apply(this.amount);
  }

  dispose() {
    this.#tween?.cancel();
    this.traces.removeFromParent();
    this.traces.geometry.dispose();
    this.traces.material.dispose();
  }

  #apply(amount) {
    const from = this.amount;
    this.amount = amount;
    for (const part of this.assembly.parts) {
      part.node.position.copy(part.explodeOffset).multiplyScalar(amount);
    }
    this.#updateTraces();
    this.viewer.invalidate();
    this.emit('change', { from, to: amount });
  }

  /**
   * Đường gióng: chi tiết dịch theo hai trục (như then bằng) đi dọc trục chính trước rồi mới rẽ
   * vuông góc, đúng lối vẽ bản vẽ phân rã. Dịch chéo cả ba trục thì nối thẳng.
   */
  #updateTraces() {
    const points = [];
    const end = new Vector3();
    const corner = new Vector3();
    for (const part of this.assembly.parts) {
      const length = part.explodeOffset.length();
      if (length * this.amount < 0.05) continue;
      part.center(this.amount, end);
      const travel = part.explodeOffset.toArray().map(Math.abs);
      const main = travel.indexOf(Math.max(...travel));
      corner.copy(end);
      if (Math.min(...travel) < length * 0.02) {
        corner.copy(part.restCenter).setComponent(main, end.getComponent(main));
      }
      points.push(...part.restCenter, ...corner, ...corner, ...end);
    }
    this.traces.visible = points.length > 0;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    this.traces.geometry.dispose();
    this.traces.geometry = geometry;
    if (points.length) this.traces.computeLineDistances();
  }
}
