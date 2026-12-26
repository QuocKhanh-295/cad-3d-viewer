import {
  Box3, BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, Vector3,
} from 'three';
import { MODEL_SIZE } from '../config.js';
import { ModelLoadError } from '../loaders/modelLoaderAdapter.js';

/**
 * Một chi tiết trong cụm. `node.position` chính là offset phân rã hiện tại,
 * nên di chuyển chi tiết không bao giờ đụng tới hình học hay ma trận gốc.
 */
export class Part {
  /** Offset khi phân rã 100% (đơn vị scene). */
  explodeOffset = new Vector3();

  constructor({ id, index, sourceName, annotation, objects, authoredExplode }) {
    this.id = id;
    this.index = index;
    this.sourceName = sourceName;
    this.annotation = annotation;
    this.objects = objects;
    this.authoredExplode = authoredExplode;
    this.node = new Group();
    this.node.add(...objects);
    this.restBox = new Box3().setFromObject(this.node, true);
    this.restCenter = this.restBox.getCenter(new Vector3());
    this.size = this.restBox.getSize(new Vector3());
    this.color = mainColor(objects);
  }

  get meshes() {
    return this.objects.filter((object) => object.isMesh);
  }

  /** 8 đỉnh hộp bao khi phân rã theo tỉ lệ `amount`. */
  corners(amount) {
    const { min, max } = this.restBox;
    const offset = this.explodeOffset;
    const result = [];
    for (let i = 0; i < 8; i++) {
      result.push(new Vector3(
        (i & 1 ? max.x : min.x) + offset.x * amount,
        (i & 2 ? max.y : min.y) + offset.y * amount,
        (i & 4 ? max.z : min.z) + offset.z * amount,
      ));
    }
    return result;
  }

  center(amount, target = new Vector3()) {
    return target.copy(this.restCenter).addScaledVector(this.explodeOffset, amount);
  }
}

/** Cụm lắp đã chuẩn hoá: căn giữa gốc toạ độ, cạnh lớn nhất = MODEL_SIZE. */
export class Assembly {
  group = new Group();

  /** @param {import('../loaders/modelLoaderAdapter.js').LoadedModel} model */
  constructor(model) {
    const sources = model.parts
      .map((part) => ({ ...part, objects: part.objects.map(toStaticObject).filter(hasGeometry) }))
      .filter((part) => part.objects.length > 0);
    if (!sources.length) {
      throw new ModelLoadError('File không chứa chi tiết 3D nào để hiển thị (chỉ có camera, đèn hoặc node rỗng).');
    }

    const bounds = new Box3();
    for (const { objects } of sources) objects.forEach((object) => expandByObject(bounds, object));
    const size = bounds.getSize(new Vector3());
    const largest = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(largest) || largest <= 0) {
      throw new ModelLoadError('Kích thước mô hình không hợp lệ (toạ độ rỗng hoặc bằng 0). Hãy kiểm tra lại file gốc.');
    }

    /** Hệ số từ đơn vị gốc của file sang đơn vị scene. */
    this.scale = MODEL_SIZE / largest;
    const normalize = new Matrix4()
      .makeScale(this.scale, this.scale, this.scale)
      .multiply(new Matrix4().makeTranslation(bounds.getCenter(new Vector3()).negate()));

    const names = uniqueNames(sources.map((source) => source.name));
    /** @type {Part[]} */
    this.parts = sources.map((source, index) => {
      for (const object of source.objects) {
        object.removeFromParent();
        // Nướng vị trí vào ma trận cục bộ: giữ đúng cả phép co giãn không đều và đối xứng gương.
        object.matrixAutoUpdate = false;
        object.matrix.multiplyMatrices(normalize, object.matrixWorld);
        object.matrixWorldNeedsUpdate = true;
        object.children.length = 0;
      }
      return new Part({
        id: source.id,
        index,
        sourceName: names[index],
        annotation: source.annotation,
        objects: source.objects,
        authoredExplode: source.explode ? new Vector3(...source.explode).multiplyScalar(this.scale) : null,
      });
    });
    this.byId = new Map(this.parts.map((part) => [part.id, part]));
    this.group.add(...this.parts.map((part) => part.node));
  }

  /** Hộp bao toàn cụm ở mức phân rã `amount`. */
  bounds(amount, target = new Box3()) {
    target.makeEmpty();
    const box = new Box3();
    const offset = new Vector3();
    for (const part of this.parts) {
      target.union(box.copy(part.restBox).translate(offset.copy(part.explodeOffset).multiplyScalar(amount)));
    }
    return target;
  }

  corners(amount) {
    return this.parts.flatMap((part) => part.corners(amount));
  }

  dispose() {
    this.group.removeFromParent();
    const geometries = new Set();
    this.group.traverse((object) => object.geometry && geometries.add(object.geometry));
    geometries.forEach((geometry) => geometry.dispose());
  }
}

const hasGeometry = (object) => (object.geometry?.attributes.position?.count ?? 0) > 0;

/** Mở rộng hộp bao theo từng đỉnh, chính xác hơn hộp bao xoay khi chi tiết nằm nghiêng. */
function expandByObject(bounds, object) {
  if (object.isInstancedMesh) {
    object.computeBoundingBox();
    bounds.union(object.boundingBox.clone().applyMatrix4(object.matrixWorld));
    return;
  }
  const { position } = object.geometry.attributes;
  const vertex = new Vector3();
  for (let i = 0; i < position.count; i++) {
    bounds.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
  }
}

/** Mesh có khung xương được "đóng băng" ở tư thế hiện tại để có thể tách rời như chi tiết cứng. */
function toStaticObject(object) {
  if (!object.isSkinnedMesh) return object;
  const source = object.geometry;
  const position = new Float32Array(source.attributes.position.count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < source.attributes.position.count; i++) {
    object.getVertexPosition(i, vertex).toArray(position, i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  for (const name of ['uv', 'color']) {
    if (source.attributes[name]) geometry.setAttribute(name, source.attributes[name]);
  }
  geometry.setIndex(source.index);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, object.material);
  mesh.matrixWorld.copy(object.matrixWorld);
  return mesh;
}

/** Đặt tên cho chi tiết khuyết tên và đánh số các tên trùng nhau: "Bulong (2)". */
function uniqueNames(names) {
  const total = new Map();
  const base = names.map((name, index) => name.trim() || `Chi tiết ${index + 1}`);
  base.forEach((name) => total.set(name, (total.get(name) ?? 0) + 1));
  const used = new Map();
  return base.map((name) => {
    if (total.get(name) === 1) return name;
    const order = (used.get(name) ?? 0) + 1;
    used.set(name, order);
    return `${name} (${order})`;
  });
}

function mainColor(objects) {
  const material = objects.flatMap((object) => object.material)[0];
  return material?.color ? material.color.clone() : new Color(0x9fb4c8);
}
