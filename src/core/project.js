/**
 * Dữ liệu dự án: nguồn sự thật duy nhất cho tiêu đề, chú thích và offset phân rã.
 * Toàn bộ là JSON thuần (không chứa đối tượng Three.js) nên lưu file, nhúng HTML
 * hay sau này đẩy lên cloud đều dùng chung một cấu trúc.
 *
 * @typedef {{label: string, value: string}} Spec
 * @typedef {object} PartRecord
 * @property {string} id           Khoá ổn định của chi tiết trong file mô hình
 * @property {string} sourceName   Tên gốc trong file, dùng để khớp lại khi `id` thay đổi
 * @property {string} name
 * @property {string} material
 * @property {Spec[]} specs
 * @property {string} description  Chức năng
 * @property {[number, number, number]} explode  Offset khi phân rã 100% (1 = cạnh dài nhất của cụm)
 *
 * @typedef {object} ModelRef
 * @property {'demo'|'glb'} kind
 * @property {string} name
 * @property {number} byteLength
 * @property {string} fingerprint
 * @property {string} [data]  GLB dạng base64 (chỉ có khi người dùng chọn nhúng)
 *
 * @typedef {object} Project
 * @property {string} title
 * @property {string} description
 * @property {string} explodeStrategy
 * @property {ModelRef} model
 * @property {PartRecord[]} parts
 */
import { MODEL_SIZE } from '../config.js';

export const PROJECT_SCHEMA = 'cad-3d-viewer/project';
export const PROJECT_VERSION = 1;

/** Tạo dự án mới từ một mô hình vừa nạp. */
export function createProject(model, assembly) {
  return {
    title: model.title,
    description: model.description,
    explodeStrategy: 'auto',
    model: { ...model.ref },
    parts: assembly.parts.map((part) => ({
      id: part.id,
      sourceName: part.sourceName,
      name: part.sourceName,
      material: part.annotation?.material ?? '',
      specs: (part.annotation?.specs ?? []).map(([label, value]) => ({ label, value })),
      description: part.annotation?.description ?? '',
      explode: [0, 0, 0],
    })),
  };
}

/**
 * Ghép cấu hình đã lưu vào dự án của mô hình đang mở.
 * Khớp theo `id` + tên gốc trước, sau đó mới theo tên gốc, để vẫn cứu được chú thích
 * khi người dùng xuất lại GLB từ phần mềm CAD và thứ tự node bị xáo trộn.
 * @returns {{matched: number, total: number}}
 */
export function mergeSavedProject(project, saved) {
  project.title = saved.title;
  project.description = saved.description;
  project.explodeStrategy = saved.explodeStrategy;

  const remaining = new Set(saved.parts);
  const take = (predicate) => {
    for (const record of remaining) {
      if (predicate(record)) {
        remaining.delete(record);
        return record;
      }
    }
    return null;
  };

  const found = new Map();
  for (const part of project.parts) {
    const record = take((r) => r.id === part.id && r.sourceName === part.sourceName);
    if (record) found.set(part, record);
  }
  for (const part of project.parts) {
    if (found.has(part)) continue;
    const record = take((r) => r.sourceName === part.sourceName);
    if (record) found.set(part, record);
  }

  for (const [part, record] of found) {
    part.name = record.name || part.name;
    part.material = record.material;
    part.specs = record.specs.map((spec) => ({ ...spec }));
    part.description = record.description;
    part.explode = [...record.explode];
  }
  return { matched: found.size, total: saved.parts.length };
}

/** Bản sao sạch để ghi ra file. `modelData` là GLB base64 nếu muốn nhúng kèm. */
export function toProjectJson(project, modelData = null) {
  const { data: _ignored, ...model } = project.model;
  return {
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION,
    title: project.title,
    description: project.description,
    explodeStrategy: project.explodeStrategy,
    model: modelData ? { ...model, data: modelData } : model,
    parts: project.parts.map((part) => ({
      ...part,
      specs: part.specs.filter((spec) => spec.label.trim() || spec.value.trim()),
      explode: part.explode.map((value) => Number(value.toFixed(5))),
    })),
  };
}

/** Kiểm tra và chuẩn hoá JSON từ bên ngoài. Ném Error với thông báo hiển thị được cho người dùng. */
export function parseProjectJson(raw) {
  if (raw?.schema !== PROJECT_SCHEMA) {
    throw new Error('File JSON này không phải dự án của CAD 3D Viewer.');
  }
  if (!(raw.version <= PROJECT_VERSION)) {
    throw new Error('Dự án được lưu từ phiên bản mới hơn. Hãy tải lại trang để cập nhật rồi mở lại.');
  }
  if (!Array.isArray(raw.parts) || !['demo', 'glb'].includes(raw.model?.kind)) {
    throw new Error('File dự án bị thiếu dữ liệu (không có danh sách chi tiết hoặc thông tin mô hình).');
  }

  const text = (value) => (typeof value === 'string' ? value : '');
  const number = (value) => (Number.isFinite(value) ? value : 0);
  return {
    title: text(raw.title),
    description: text(raw.description),
    explodeStrategy: text(raw.explodeStrategy) || 'auto',
    model: {
      kind: raw.model.kind,
      name: text(raw.model.name),
      byteLength: number(raw.model.byteLength),
      fingerprint: text(raw.model.fingerprint),
      data: text(raw.model.data) || undefined,
    },
    parts: raw.parts.map((part) => ({
      id: text(part?.id),
      sourceName: text(part?.sourceName),
      name: text(part?.name),
      material: text(part?.material),
      specs: (Array.isArray(part?.specs) ? part.specs : []).map((spec) => ({
        label: text(spec?.label),
        value: text(spec?.value),
      })),
      description: text(part?.description),
      explode: [0, 1, 2].map((axis) => number(part?.explode?.[axis])),
    })),
  };
}

export const toSceneOffset = (explode, target) => target.fromArray(explode).multiplyScalar(MODEL_SIZE);
export const fromSceneOffset = (offset) => offset.toArray().map((value) => value / MODEL_SIZE);
