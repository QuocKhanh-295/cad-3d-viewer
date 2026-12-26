import {
  AlwaysStencilFunc, BackSide, Box3, BufferGeometry, Color, DecrementWrapStencilOp, DoubleSide,
  Float32BufferAttribute, FrontSide, Group, IncrementWrapStencilOp, LineBasicMaterial, LineLoop,
  Matrix4, Mesh, MeshBasicMaterial, NotEqualStencilFunc, Plane, PlaneGeometry, ReplaceStencilOp,
  ShaderMaterial, Vector3,
} from 'three';
import { COLORS } from '../config.js';
import { Emitter } from '../core/emitter.js';

const AXIS_INDEX = { x: 0, y: 1, z: 2 };
const CAP_NORMAL = new Vector3(0, 0, 1);

/**
 * Mặt cắt 3D theo X/Y/Z. Phần bị cắt được tô đặc và gạch vật liệu như bản vẽ kỹ thuật:
 * với từng chi tiết, đếm mặt sau trừ mặt trước vào stencil buffer để biết pixel nào nằm
 * trong lòng vật rắn, rồi vẽ một tấm phẳng chỉ ở những pixel đó.
 *
 * Sự kiện: `change` khi bật/tắt, đổi trục, đảo chiều hoặc trượt vị trí.
 */
export class SectionController extends Emitter {
  enabled = false;
  axis = 'z';
  /** Vị trí 0 → 1 trong hộp bao hiện tại của cụm. */
  position = 0.5;
  flipped = false;
  /** Mặt cắt tự bám đường tâm cụm cho tới khi người dùng tự kéo thanh trượt. */
  centered = true;

  /** Mảng dùng chung, được gán thẳng vào `material.clippingPlanes` của mọi chi tiết. */
  planes = [];
  plane = new Plane(new Vector3(0, 0, -1), 0);
  #caps = null;
  #bounds = new Box3();

  constructor(viewer) {
    super();
    this.viewer = viewer;
    this.frame = createFrame();
    viewer.scene.add(this.frame);
  }

  attach(assembly, explode, appearance) {
    this.detach();
    this.assembly = assembly;
    this.explode = explode;
    this.appearance = appearance;
    this.offExplode = explode.on('change', () => {
      if (!this.enabled) return;
      this.#refresh();
      if (this.centered) this.emit('change');
    });
    this.#refresh();
  }

  detach() {
    this.offExplode?.();
    this.#caps?.forEach((cap) => cap.dispose());
    this.#caps = null;
    this.assembly = null;
  }

  set({ enabled = this.enabled, axis = this.axis, position, flipped = this.flipped }) {
    if (position !== undefined) {
      this.position = Math.min(1, Math.max(0, position));
      this.centered = false;
    } else if (axis !== this.axis || (enabled && !this.enabled)) {
      this.centered = true;
    }
    Object.assign(this, { enabled, axis, flipped });
    this.#refresh();
    this.emit('change');
  }

  /** Điểm có nằm trong phần bị cắt bỏ không (dùng để bỏ qua khi click). */
  hides(point) {
    return this.enabled && this.plane.distanceToPoint(point) < -1e-4;
  }

  /** Chi tiết bị cắt bỏ hoàn toàn. */
  hidesPart(part) {
    return this.enabled && this.#reach(part).max < 0;
  }

  /** Cập nhật độ mờ của mặt cắt theo trạng thái chi tiết; gọi trước mỗi lần vẽ. */
  syncAppearance() {
    if (!this.enabled || !this.#caps) return;
    for (const cap of this.#caps) cap.material.uniforms.uOpacity.value = 1 - 0.93 * this.appearance.ghostOf(cap.part);
  }

  #refresh() {
    if (!this.assembly) return;
    this.planes.length = 0;
    this.frame.visible = this.enabled;
    if (this.enabled) {
      const index = AXIS_INDEX[this.axis];
      const { min, max } = this.assembly.bounds(this.explode.amount, this.#bounds);
      if (this.centered) this.position = this.#centerline(index, min, max);
      const at = min.getComponent(index) + (max.getComponent(index) - min.getComponent(index)) * this.position;
      // Mặc định bỏ nửa phía dương, tức nửa quay về phía camera trục đo.
      const direction = this.flipped ? 1 : -1;
      this.plane.normal.set(0, 0, 0).setComponent(index, direction);
      this.plane.constant = -direction * at;
      this.planes.push(this.plane);
      this.#caps ??= this.assembly.parts.map((part) => new PartCap(part, this.planes, this.viewer.renderer));
      this.#caps.forEach((cap) => cap.place(this.plane, index, at, this.#reach(cap.part), this.explode.amount));
      placeFrame(this.frame, this.#bounds, index, at);
    } else {
      this.#caps?.forEach((cap) => cap.setVisible(false));
    }
    this.viewer.invalidate();
  }

  /**
   * Vị trí cắt mặc định: đi qua trung vị tâm các chi tiết thay vì giữa hộp bao. Với cụm trục –
   * ổ lăn – puly, đó chính là đường tâm máy, kể cả khi có chân đế hay ống nhô về một phía.
   */
  #centerline(index, min, max) {
    const centers = this.assembly.parts
      .map((part) => part.center(this.explode.amount).getComponent(index))
      .sort((a, b) => a - b);
    const low = min.getComponent(index);
    return (centers[centers.length >> 1] - low) / (max.getComponent(index) - low || 1);
  }

  /** Khoảng cách có dấu nhỏ nhất/lớn nhất từ hộp bao chi tiết tới mặt cắt. */
  #reach(part) {
    let min = Infinity, max = -Infinity;
    for (const corner of part.corners(this.explode.amount)) {
      const distance = this.plane.distanceToPoint(corner);
      min = Math.min(min, distance);
      max = Math.max(max, distance);
    }
    return { min, max };
  }
}

/** Mặt cắt đặc của một chi tiết. */
class PartCap {
  constructor(part, planes, renderer) {
    this.part = part;
    const order = 10 + part.index;

    // 1. Đếm vào stencil: mặt sau +1, mặt trước −1 (chỉ phần còn lại sau khi cắt).
    this.counter = new Group();
    for (const mesh of part.meshes) {
      if (mesh.isInstancedMesh) continue;
      for (const [side, operation] of [[BackSide, IncrementWrapStencilOp], [FrontSide, DecrementWrapStencilOp]]) {
        const copy = new Mesh(mesh.geometry, new MeshBasicMaterial({
          transparent: true, colorWrite: false, depthWrite: false, depthTest: false, side,
          stencilWrite: true, stencilFunc: AlwaysStencilFunc,
          stencilFail: operation, stencilZFail: operation, stencilZPass: operation,
          clippingPlanes: planes,
        }));
        copy.matrixAutoUpdate = false;
        copy.matrix.copy(mesh.matrix);
        copy.renderOrder = order + 0.1;
        this.counter.add(copy);
      }
    }
    part.node.add(this.counter);

    // 2. Tấm phẳng chỉ hiện ở nơi stencil khác 0, vẽ xong thì xoá stencil cho chi tiết kế tiếp.
    this.material = createHatchMaterial(part);
    this.quad = new Mesh(new PlaneGeometry(1, 1), this.material);
    this.quad.renderOrder = order + 0.2;
    this.quad.onAfterRender = () => renderer.clearStencil();
    part.node.add(this.quad);
  }

  place(plane, axisIndex, at, reach, amount) {
    const crossing = reach.min < 0 && reach.max > 0;
    this.setVisible(crossing);
    if (!crossing) return;
    const { restCenter, size, explodeOffset } = this.part;
    this.quad.position.copy(restCenter).setComponent(axisIndex, at - explodeOffset.getComponent(axisIndex) * amount);
    this.quad.quaternion.setFromUnitVectors(CAP_NORMAL, plane.normal);
    this.quad.scale.setScalar(size.length() * 1.05);
  }

  setVisible(visible) {
    this.counter.visible = visible;
    this.quad.visible = visible;
  }

  dispose() {
    this.counter.children.forEach((mesh) => mesh.material.dispose());
    this.counter.removeFromParent();
    this.quad.geometry.dispose();
    this.material.dispose();
    this.quad.removeFromParent();
  }
}

/** Gạch mặt cắt 45°; hai chi tiết liền kề nghiêng ngược chiều nhau như quy ước bản vẽ lắp. */
function createHatchMaterial(part) {
  const color = part.color.clone().lerp(new Color(COLORS.accent), 0.35);
  const spacing = Math.min(0.24, Math.max(0.09, part.size.length() * 0.035));
  return new ShaderMaterial({
    transparent: true,
    side: DoubleSide,
    stencilWrite: true,
    stencilRef: 0,
    stencilFunc: NotEqualStencilFunc,
    stencilFail: ReplaceStencilOp,
    stencilZFail: ReplaceStencilOp,
    stencilZPass: ReplaceStencilOp,
    uniforms: {
      uColor: { value: color },
      uOpacity: { value: 1 },
      uFrequency: { value: 1 / spacing },
      uSlant: { value: part.index % 2 ? 1 : -1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vHatch;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec3 facing = abs(normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)));
        vHatch = facing.x > 0.5 ? world.zy : (facing.y > 0.5 ? world.xz : world.xy);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uFrequency;
      uniform float uSlant;
      varying vec2 vHatch;
      void main() {
        float phase = (vHatch.x + uSlant * vHatch.y) * 0.7071 * uFrequency;
        float width = fwidth(phase);
        float line = 1.0 - smoothstep(0.0, 1.4 * width, abs(fract(phase) - 0.5) - 0.04);
        line *= 1.0 - smoothstep(0.35, 0.8, width);
        gl_FragColor = vec4(mix(uColor * 0.42, uColor * 1.15 + 0.12, line), uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}

/** Khung chữ nhật sáng báo vị trí mặt phẳng cắt. */
function createFrame() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  const frame = new LineLoop(
    geometry,
    new LineBasicMaterial({ color: COLORS.accent, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  frame.matrixAutoUpdate = false;
  frame.visible = false;
  frame.renderOrder = 3;
  return frame;
}

function placeFrame(frame, bounds, axisIndex, at) {
  const size = bounds.getSize(new Vector3()).multiplyScalar(1.06);
  const center = bounds.getCenter(new Vector3()).setComponent(axisIndex, at);
  const [u, v] = [[2, 1], [0, 2], [0, 1]][axisIndex];
  const axisU = new Vector3().setComponent(u, size.getComponent(u));
  const axisV = new Vector3().setComponent(v, size.getComponent(v));
  frame.matrix.copy(new Matrix4().makeBasis(axisU, axisV, new Vector3().setComponent(axisIndex, 1)).setPosition(center));
  frame.matrixWorldNeedsUpdate = true;
}
