/**
 * Project data: the single source of truth for the title, annotations and explode offsets.
 * It is plain JSON (no Three.js objects), so saving to a file, embedding in HTML
 * and a future cloud upload all share one structure.
 *
 * @typedef {{label: string, value: string}} Spec
 * @typedef {object} PartRecord
 * @property {string} id           Stable key of the part inside the model file
 * @property {string} sourceName   Original name in the file, used to match the part again when `id` changes
 * @property {string} name
 * @property {string} material
 * @property {Spec[]} specs
 * @property {string} description  Function
 * @property {[number, number, number]} explode  Offset at 100% explode (1 = the assembly's longest side)
 *
 * @typedef {object} ModelRef
 * @property {'demo'|'glb'} kind
 * @property {string} name
 * @property {number} byteLength
 * @property {string} fingerprint
 * @property {string} [data]  GLB as base64 (only when the user chose to embed it)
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

/** Creates a new project from a freshly loaded model. */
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
 * Merges a saved configuration into the project of the open model.
 *
 * When both come from the very same model, `id` alone identifies a part. Names must not matter there,
 * because the names of the sample model and of unnamed parts ("Part 5") come from this app's language.
 * Otherwise parts match by `id` + original name, then by original name only, which rescues annotations
 * after the model was exported again from CAD software and its nodes were reordered.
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
  const sameModel = project.model.kind === saved.model.kind && project.model.fingerprint === saved.model.fingerprint;
  for (const part of sameModel ? project.parts : []) {
    const record = take((r) => r.id === part.id);
    if (record) found.set(part, record);
  }
  for (const part of project.parts) {
    if (found.has(part)) continue;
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

/** Clean copy for writing to a file. `modelData` is the base64 GLB when it should be embedded. */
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

/** Validates and normalizes external JSON. Throws an Error whose message can be shown to the user. */
export function parseProjectJson(raw) {
  if (raw?.schema !== PROJECT_SCHEMA) {
    throw new Error('This JSON file is not a CAD 3D Viewer project.');
  }
  if (!(raw.version <= PROJECT_VERSION)) {
    throw new Error('This project was saved by a newer version. Reload the page to update, then open it again.');
  }
  if (!Array.isArray(raw.parts) || !['demo', 'glb'].includes(raw.model?.kind)) {
    throw new Error('The project file is incomplete (the part list or the model information is missing).');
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
