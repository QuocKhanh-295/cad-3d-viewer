import { Color, EdgesGeometry, LineBasicMaterial, LineSegments } from 'three';
import { COLORS, LIMITS } from '../config.js';

/** ghost: mức "tan" thành bóng hologram · holo: viền sáng · edge: độ rõ nét cạnh. */
const STATES = {
  normal: { ghost: 0, holo: 0, edge: 0.2 },
  hover: { ghost: 0, holo: 0.55, edge: 0.65 },
  selected: { ghost: 0, holo: 0.8, edge: 0.95 },
  dimmed: { ghost: 1, holo: 0, edge: 0.13 },
  context: { ghost: 0.55, holo: 0, edge: 0.18 },
};

const holoColor = { value: new Color(COLORS.accent) };

/**
 * Trạng thái hiển thị của từng chi tiết: thường, đang rê chuột, được chọn, làm mờ.
 * Mỗi chi tiết dùng bản sao vật liệu riêng vì file CAD thường chia sẻ một vật liệu cho nhiều chi tiết.
 */
export class PartAppearance {
  #entries = new Map();

  constructor(assembly, viewer, clippingPlanes) {
    this.assembly = assembly;
    this.viewer = viewer;
    let triangleBudget = LIMITS.edgeTrianglesTotal;

    for (const part of assembly.parts) {
      const uniforms = { uGhost: { value: 0 }, uHolo: { value: 0 }, uHoloColor: holoColor };
      const materials = [];
      const clones = new Map();
      const adopt = (source) => {
        if (!clones.has(source)) {
          const clone = prepareMaterial(source.clone(), uniforms, clippingPlanes);
          clones.set(source, clone);
          materials.push({ material: clone, transparent: clone.transparent, depthWrite: clone.depthWrite, opacity: clone.opacity });
        }
        return clones.get(source);
      };

      const edgeMaterial = new LineBasicMaterial({
        color: COLORS.accent, transparent: true, opacity: STATES.normal.edge, depthWrite: false, clippingPlanes,
      });
      for (const object of part.objects) {
        object.material = Array.isArray(object.material) ? object.material.map(adopt) : adopt(object.material);
        if (!object.isMesh || object.isInstancedMesh) continue;
        const { geometry } = object;
        const triangles = (geometry.index?.count ?? geometry.attributes.position.count) / 3;
        if (triangles > LIMITS.edgeTrianglesPerMesh || triangles > triangleBudget) continue;
        triangleBudget -= triangles;
        const edges = new LineSegments(new EdgesGeometry(geometry, 28), edgeMaterial);
        edges.matrixAutoUpdate = false;
        edges.matrix.copy(object.matrix);
        edges.renderOrder = 1;
        part.node.add(edges);
      }
      const current = { ...STATES.normal };
      this.#entries.set(part, { uniforms, materials, edgeMaterial, current, target: STATES.normal });
    }
  }

  /**
   * @param {(part: import('./assembly.js').Part) => keyof STATES} resolve
   */
  setStates(resolve) {
    for (const [part, entry] of this.#entries) entry.target = STATES[resolve(part)];
    this.viewer.invalidate();
  }

  /** Hiệu ứng "hiện hình" khi vừa nạp: bắt đầu từ bóng hologram rồi đặc dần. */
  materialize() {
    for (const entry of this.#entries.values()) {
      entry.current = { ghost: 1, holo: 1, edge: 0.9 };
      this.#apply(entry);
    }
    this.viewer.invalidate();
  }

  /** Độ mờ hiện tại, để mặt cắt mờ theo chi tiết. */
  ghostOf(part) {
    return this.#entries.get(part).current.ghost;
  }

  /** Nội suy về trạng thái đích; gọi mỗi khung hình. */
  update(deltaMs) {
    const k = 1 - Math.exp(-deltaMs / 130);
    let moving = false;
    for (const entry of this.#entries.values()) {
      const { current, target } = entry;
      let changed = false;
      for (const key of ['ghost', 'holo', 'edge']) {
        const gap = target[key] - current[key];
        if (gap === 0) continue;
        current[key] = Math.abs(gap) < 0.004 ? target[key] : current[key] + gap * k;
        changed = true;
      }
      if (changed) {
        this.#apply(entry);
        moving = true;
      }
    }
    if (moving) this.viewer.invalidate();
  }

  dispose() {
    for (const { materials, edgeMaterial } of this.#entries.values()) {
      materials.forEach(({ material }) => material.dispose());
      edgeMaterial.dispose();
    }
    this.#entries.clear();
  }

  #apply({ uniforms, materials, edgeMaterial, current }) {
    uniforms.uGhost.value = current.ghost;
    uniforms.uHolo.value = current.holo;
    edgeMaterial.opacity = current.edge;
    const ghosted = current.ghost > 0.001;
    for (const { material, transparent, depthWrite, opacity } of materials) {
      const nextTransparent = transparent || ghosted;
      if (material.transparent !== nextTransparent) {
        material.transparent = nextTransparent;
        material.needsUpdate = true;
      }
      material.depthWrite = depthWrite && current.ghost < 0.5;
      // Vật liệu không chiếu sáng (Basic, Line…) không có shader viền sáng nên mờ bằng opacity.
      if (!material.isMeshStandardMaterial) material.opacity = opacity * (1 - 0.9 * current.ghost);
    }
  }
}

function prepareMaterial(material, uniforms, clippingPlanes) {
  material.clippingPlanes = clippingPlanes;
  material.polygonOffset = true; // đẩy mặt lùi lại để nét cạnh không bị nhấp nháy
  material.polygonOffsetFactor = 1;
  material.polygonOffsetUnits = 1;
  if (!material.isMeshStandardMaterial) return material;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uGhost;\nuniform float uHolo;\nuniform vec3 uHoloColor;\nvoid main() {')
      .replace('#include <opaque_fragment>', /* glsl */ `
        float holoRim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.4);
        outgoingLight += uHoloColor * uHolo * (0.10 + 0.95 * holoRim);
        outgoingLight = mix(outgoingLight, uHoloColor * (0.35 + 0.65 * holoRim), uGhost);
        diffuseColor.a = mix(diffuseColor.a, 0.035 + 0.24 * holoRim, uGhost);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'hologram-part';
  return material;
}
