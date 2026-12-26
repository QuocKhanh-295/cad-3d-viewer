import { Object3D } from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { COLORS } from '../config.js';
import { Emitter } from '../core/emitter.js';

/**
 * Kéo mũi tên X/Y/Z để đặt lại vị trí phân rã của một chi tiết.
 * Gizmo gắn vào một điểm ảo tại tâm chi tiết nên hoạt động đúng cả khi gốc toạ độ
 * của mesh nằm rất xa hình học (thường gặp ở file xuất từ phần mềm CAD).
 *
 * Sự kiện: `drag` (Part) liên tục khi kéo, `commit` (Part) khi thả chuột.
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
      // Nhả khoá ở lượt sau: sự kiện pointerup của lần kéo này không được tính là một cú bấm chọn.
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

  /** Đưa gizmo về đúng chỗ sau khi offset bị sửa bằng thanh trượt. */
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
