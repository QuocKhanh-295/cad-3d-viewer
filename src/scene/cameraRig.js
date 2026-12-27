import { Spherical, Vector3 } from 'three';
import { CAMERA, VIEWS } from '../config.js';

const DEG = Math.PI / 180;
const right = new Vector3();
const up = new Vector3();
const toCamera = new Vector3();
const spherical = new Spherical();

/**
 * @typedef {object} View
 * @property {Vector3} target
 * @property {number} theta   azimuth angle
 * @property {number} phi     angle from the vertical axis
 * @property {number} height  visible height at the target (independent of focal length)
 * @property {number} fov
 * @property {{top:number,right:number,bottom:number,left:number}} padding  area covered by the UI (px)
 */

/** Controls camera placement: exact framing, smooth flights and projection changes. */
export class CameraRig {
  parallel = true;
  /** Radius enclosing everything drawable, used to keep near/far tight around the model. */
  sceneRadius = 60;

  #padding = { top: 0, right: 0, bottom: 0, left: 0 };
  #size = { width: 1, height: 1 };
  #flight = null;

  constructor(camera, controls, animator, invalidate) {
    this.camera = camera;
    this.controls = controls;
    this.animator = animator;
    this.invalidate = invalidate;
    camera.fov = CAMERA.parallelFov;
    // The user touched the model while the camera was flying: hand control back at once.
    controls.addEventListener('start', () => this.cancelFlight());
    controls.addEventListener('change', () => this.refreshProjection());
  }

  get flying() {
    return this.#flight !== null;
  }

  get fov() {
    return this.parallel ? CAMERA.parallelFov : CAMERA.perspectiveFov;
  }

  /** @returns {View} */
  getView() {
    toCamera.subVectors(this.camera.position, this.controls.target);
    spherical.setFromVector3(toCamera);
    return {
      target: this.controls.target.clone(),
      theta: spherical.theta,
      phi: spherical.phi,
      height: 2 * toCamera.length() * Math.tan((this.camera.fov * DEG) / 2),
      fov: this.camera.fov,
      padding: { ...this.#padding },
    };
  }

  /** @param {View} view */
  applyView({ target, theta, phi, height, fov, padding }) {
    const distance = height / (2 * Math.tan((fov * DEG) / 2));
    this.camera.fov = fov;
    this.controls.target.copy(target);
    this.camera.position.setFromSphericalCoords(distance, phi, theta).add(target);
    this.camera.lookAt(target);
    this.#padding = { ...padding };
    this.#updateDistanceLimits();
    this.refreshProjection();
    this.invalidate();
  }

  /**
   * Computes a frame that tightly fits a set of points along a view direction, excluding covered areas.
   * @param {Vector3[]} points
   * @returns {View}
   */
  fit(points, { theta, phi, margin = 1.08, minHeight = CAMERA.minHeight, padding = this.#padding }) {
    const fov = this.fov;
    toCamera.setFromSphericalCoords(1, phi, theta);
    right.set(Math.cos(theta), 0, -Math.sin(theta));
    up.crossVectors(toCamera, right);

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const point of points) {
      const x = point.dot(right), y = point.dot(up), z = point.dot(toCamera);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;

    const { width, height } = this.#size;
    const usableX = Math.max(0.3, (width - padding.left - padding.right) / width);
    const usableY = Math.max(0.3, (height - padding.top - padding.bottom) / height);
    const tanY = Math.tan((fov * DEG) / 2);
    const limitX = tanY * (width / height) * usableX;
    const limitY = tanY * usableY;

    let distance = 0;
    for (const point of points) {
      const depth = point.dot(toCamera) - cz;
      distance = Math.max(
        distance,
        (Math.abs(point.dot(right) - cx) * margin) / limitX + depth,
        (Math.abs(point.dot(up) - cy) * margin) / limitY + depth,
      );
    }

    return {
      target: new Vector3().addScaledVector(right, cx).addScaledVector(up, cy).addScaledVector(toCamera, cz),
      theta,
      phi,
      height: Math.min(CAMERA.maxHeight, Math.max(minHeight, 2 * distance * tanY)),
      fov,
      padding: { ...padding },
    };
  }

  /**
   * Flies to a view. `getGoal` is called again on every frame, so the destination stays correct
   * even while parts are moving (exploding and changing the view at the same time).
   * @param {() => View} getGoal
   */
  flyTo(getGoal, { duration = CAMERA.flyMs } = {}) {
    this.#flight?.tween.cancel();
    this.#flushDamping();

    const from = this.getView();
    const goal = getGoal();
    const turn = Math.atan2(Math.sin(goal.theta - from.theta), Math.cos(goal.theta - from.theta));
    const mix = (a, b, k) => a + (b - a) * k;
    const mixLog = (a, b, k) => Math.exp(mix(Math.log(a), Math.log(b), k));

    const flight = { getGoal, tween: null };
    this.#flight = flight;
    const tween = this.animator.add({
      duration,
      onUpdate: (k) => {
        const to = getGoal();
        this.applyView({
          target: from.target.clone().lerp(to.target, k),
          theta: from.theta + turn * k,
          phi: mix(from.phi, to.phi, k),
          height: mixLog(from.height, to.height, k),
          fov: mixLog(from.fov, to.fov, k),
          padding: Object.fromEntries(
            Object.keys(to.padding).map((side) => [side, mix(from.padding[side], to.padding[side], k)]),
          ),
        });
      },
      onComplete: () => {
        if (this.#flight === flight) this.#flight = null;
        this.controls.update();
      },
    });
    flight.tween = tween;
  }

  cancelFlight() {
    if (!this.#flight) return;
    const { getGoal, tween } = this.#flight;
    tween.cancel();
    this.#flight = null;
    // Stay where the camera is, but finish the projection change and the panel padding.
    const { fov, padding } = getGoal();
    this.applyView({ ...this.getView(), fov, padding });
  }

  /** Shifts and scales the current frame along with the subject, keeping the view direction. */
  adjust({ shift, scale = 1 }) {
    const view = this.getView();
    if (shift) view.target.add(shift);
    view.height = Math.min(CAMERA.maxHeight, Math.max(CAMERA.minHeight, view.height * scale));
    this.applyView(view);
  }

  resize(width, height) {
    this.#size = { width, height };
    this.camera.aspect = width / height;
    this.refreshProjection();
  }

  setPadding(padding) {
    this.#padding = { ...padding };
    this.refreshProjection();
    this.invalidate();
  }

  refreshProjection() {
    const { camera, controls } = this;
    const { width, height } = this.#size;
    const distance = camera.position.distanceTo(controls.target);
    const reach = this.sceneRadius + controls.target.length();
    camera.near = Math.max(distance - reach, distance * 0.01);
    camera.far = distance + reach;
    const { top, right: r, bottom, left } = this.#padding;
    camera.setViewOffset(width, height, (r - left) / 2, (bottom - top) / 2, width, height);
  }

  static direction(name) {
    return VIEWS[name];
  }

  #updateDistanceLimits() {
    const factor = 1 / (2 * Math.tan((this.camera.fov * DEG) / 2));
    this.controls.minDistance = CAMERA.minHeight * factor;
    this.controls.maxDistance = CAMERA.maxHeight * factor;
  }

  /** Clears leftover inertia from the previous rotation so the camera doesn't jerk after a flight. */
  #flushDamping() {
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
  }
}
