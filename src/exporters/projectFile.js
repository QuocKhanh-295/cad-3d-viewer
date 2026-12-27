import { toBase64 } from '../core/bytes.js';
import { parseProjectJson, toProjectJson } from '../core/project.js';
import { safeFileName } from './exporterRegistry.js';

/** @type {import('./exporterRegistry.js').Exporter} */
export const projectExporter = {
  id: 'project-json',
  label: 'Editable project file',
  description: 'Keeps the title, annotations and explode directions. Reopen it with Open file.',
  action: 'Save .json',
  options: [
    {
      id: 'embedModel',
      label: 'Embed the model (no need to keep the model file separately)',
      initial: ({ modelBytes }) => Boolean(modelBytes) && modelBytes.byteLength < 40 * 1024 * 1024,
      available: ({ modelBytes }) => Boolean(modelBytes),
    },
  ],
  estimate({ project, modelBytes }, { embedModel }) {
    const config = new Blob([JSON.stringify(toProjectJson(project))]).size;
    return config + (embedModel && modelBytes ? modelBytes.byteLength * (4 / 3) : 0);
  },
  async run({ project, modelBytes }, { embedModel }) {
    const json = toProjectJson(project, embedModel && modelBytes ? toBase64(modelBytes) : null);
    return {
      blob: new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }),
      fileName: safeFileName(project.title, 'json'),
    };
  },
};

/** @param {File} file */
export async function readProjectFile(file) {
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error(`Could not read ${file.name}: the content is not valid JSON.`);
  }
  return parseProjectJson(raw);
}
