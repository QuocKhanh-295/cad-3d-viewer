import { BufferGeometry, Float32BufferAttribute, LineDashedMaterial, LineSegments, Vector3 } from 'three';
import { COLORS, EXPLODE, MODEL_SIZE } from '../config.js';
import { ease } from '../core/animator.js';
import { Emitter } from '../core/emitter.js';
import { computeExplode } from './explodeStrategies.js';

/**
 * Controls the explode amount 0 → 1 and the guide lines back to the assembled position.
 * Event: `change` {from, to} whenever the parts move.
 */
export class ExplodeController extends Emitter {
  amount = 0;
  /** Target amount; differs from `amount` while the motion is running. */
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

  /** @param {number} duration milliseconds; 0 = immediately */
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

  /** Recomputes the offsets of all parts (or only the parts in `only`) with a strategy. */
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

  /** Reapplies the positions after part offsets were changed from outside. */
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
   * Guide lines: a part that moves along two axes (like the shaft key) first follows the main axis and
   * then turns at a right angle, as in exploded drawings. Offsets along all three axes get a straight line.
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
