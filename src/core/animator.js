export const ease = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Chạy các tween trong vòng lặp render duy nhất của Viewer. */
export class Animator {
  #tweens = new Set();

  /**
   * @param {object} options
   * @param {number} options.duration  mili giây
   * @param {(k:number)=>void} options.onUpdate  k đã qua easing, từ 0 đến 1
   * @returns {{cancel: () => void}}
   */
  add({ duration, easing = ease.inOutCubic, onUpdate, onComplete }) {
    if (duration <= 0 || reducedMotion.matches) {
      onUpdate(1);
      onComplete?.();
      return { cancel() {} };
    }
    const tween = { start: null, duration, easing, onUpdate, onComplete };
    this.#tweens.add(tween);
    return { cancel: () => this.#tweens.delete(tween) };
  }

  /** @returns {boolean} còn tween đang chạy hay không */
  update(now) {
    for (const tween of [...this.#tweens]) {
      if (!this.#tweens.has(tween)) continue; // bị huỷ bởi tween khác trong cùng khung hình
      tween.start ??= now;
      const k = Math.min(1, (now - tween.start) / tween.duration);
      tween.onUpdate(tween.easing(k));
      if (k >= 1 && this.#tweens.delete(tween)) tween.onComplete?.();
    }
    return this.#tweens.size > 0;
  }
}
