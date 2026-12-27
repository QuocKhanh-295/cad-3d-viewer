/**
 * Model loading gateway. Every format is an adapter registered here; the rest of the app only
 * knows `LoadedModel`. Supporting a new format means writing an adapter that returns this
 * structure and calling `registerAdapter`, without touching the viewer.
 *
 * @typedef {object} PartSource
 * @property {string} id        Stable key inside the file (glTF: node index)
 * @property {string} name      Original name, may be empty
 * @property {import('three').Object3D[]} objects  Mesh/Line/Points; `matrixWorld` is the position in the assembly
 * @property {{material?: string, specs?: [string,string][], description?: string}} [annotation]
 * @property {[number,number,number]} [explode]  Authored explode offset, in model units
 *
 * @typedef {object} LoadedModel
 * @property {import('../core/project.js').ModelRef} ref
 * @property {string} title
 * @property {string} description
 * @property {ArrayBuffer|null} bytes  Self-contained GLB, embedded when saving/exporting (null for the sample model)
 * @property {PartSource[]} parts
 * @property {string} [notice]  Something the user should know although loading succeeded
 *
 * @typedef {object} ModelAdapter
 * @property {string} label
 * @property {string[]} extensions  lowercase, without the dot
 * @property {(main: File, companions: File[], progress: LoadProgress) => Promise<LoadedModel>} load
 *
 * @typedef {object} LoadProgress
 * @property {(message: string) => Promise<void>} onStatus  shows what is happening; resolves once it is on screen
 */

/** @type {ModelAdapter[]} */
const adapters = [];

/** Formats owned by CAD vendors. No browser library can read them, so users get a way forward instead. */
const PROPRIETARY = [
  'sldprt', 'sldasm', 'slddrw', 'ipt', 'iam', 'dwg', 'catpart', 'catproduct', 'prt', 'asm', 'f3d', 'f3z', '3dm', 'x_t', 'x_b', 'jt',
];

/** An error whose message is written for end users; the UI shows it verbatim. */
export class ModelLoadError extends Error {}

export const fileExtension = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

export function registerAdapter(adapter) {
  adapters.push(adapter);
}

export function supportedExtensions() {
  return adapters.flatMap((adapter) => adapter.extensions);
}

/**
 * Loads the files the user selected. The first file with a matching adapter is the main file;
 * the others (.bin, textures) are handed to the adapter as companions.
 * @param {File[]} files
 * @param {LoadProgress} [progress]
 * @returns {Promise<LoadedModel>}
 */
export async function loadModelFiles(files, progress = { onStatus: async () => {} }) {
  for (const file of files) {
    const adapter = adapters.find((item) => item.extensions.includes(fileExtension(file.name)));
    if (adapter) return adapter.load(file, files.filter((other) => other !== file), progress);
  }
  const names = files.map((file) => file.name).join(', ');
  const formats = supportedExtensions().map((ext) => `.${ext}`).join(', ');
  const proprietary = files.some((file) => PROPRIETARY.includes(fileExtension(file.name)));
  throw new ModelLoadError(
    proprietary
      ? `${names}: this is a proprietary CAD format that browsers cannot read. Export it as STEP (.step) or IGES (.igs) from your CAD software and open that file.`
      : `Unsupported file: ${names}. Supported formats: ${formats}.`,
  );
}
