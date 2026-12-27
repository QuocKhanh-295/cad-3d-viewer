import { Object3D } from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { COLORS } from '../config.js';
import { Emitter } from '../core/emitter.js';

/**
 * Drag X/Y/Z arrows to reposition a part's exploded location.
 * The gizmo is attached to a proxy at the part's center, so it also works when the mesh origin
 * is far away from its geometry (common in files exported from CAD software).
 *
 * Events: `drag` (Part) continuously while dragging, `commit` (Part) on release.
 */
export class ExplodeEditor extends Emitter {
  part = null;

  constructor(viewer, selection) {
    super();
    this.viewer = viewer;
    this.proxy = new Object3D();
    this.gizmo = new TransformControls(viewer.camera, viewer.canvas);
    this.gizmo.setMode('translate');
    this.gizmo.setSize(0.85);
    this.gizmo.setColors(COLORS.axisX, COLORS.axisY, COLORS.axisZ, COLORS.edit);
    this.helper = this.gizmo.getHelper();
    viewer.scene.add(this.proxy);

    this.gizmo.addEventListener('change', () => viewer.invalidate());
    this.gizmo.addEventListener('dragging-changed', ({ value }) => {
      viewer.controls.enabled = !value;
      // Unlock on the next turn: the pointerup of this drag must not count as a selecting click.
      if (value) selection.suspended = true;
      else setTimeout(() => (selection.suspended = false));
      if (!value && this.part) this.emit('commit', this.part);
    });
    this.gizmo.addEventListener('objectChange', () => {
      if (!this.part) return;
      this.part.explodeOffset.subVectors(this.proxy.position, this.part.restCenter);
      this.emit('drag', this.part);
    });
  }

  attach(part) {
    this.part = part;
    this.sync();
    this.viewer.scene.add(this.helper);
    this.gizmo.attach(this.proxy);
    this.viewer.invalidate();
  }

  /** Moves the gizmo back in place after the offset was changed with the sliders. */
  sync() {
    if (!this.part) return;
    this.part.center(1, this.proxy.position);
    this.proxy.updateMatrixWorld();
    this.viewer.invalidate();
  }

  detach() {
    this.part = null;
    this.gizmo.detach();
    this.helper.removeFromParent();
    this.viewer.invalidate();
  }
}
