import { parseProjectJson } from '../core/project.js';
import { h } from '../ui/dom.js';
import { ViewerApp } from './viewerApp.js';

/**
 * Shared shell of the exported HTML file: reads the data embedded in the page, then starts the viewer.
 * @param {HTMLElement} root
 * @param {(project) => Promise<import('../loaders/modelLoaderAdapter.js').LoadedModel>} loadModel
 */
export async function startStandalone(root, loadModel) {
  try {
    const project = parseProjectJson(JSON.parse(document.getElementById('project-data').textContent));
    const app = new ViewerApp(root);
    app.setModel(await loadModel(project), project);
    app.toaster.show('Click a part to see its details. Drag to rotate, scroll to zoom.');
  } catch (error) {
    console.error(error);
    root.replaceChildren(h('p', { class: 'boot-error' }, describeStartError(error)));
  }
}

export function describeStartError(error) {
  return /WebGL/i.test(String(error?.message))
    ? 'This browser could not start 3D graphics (WebGL 2). Turn on hardware acceleration or try another browser.'
    : `The model could not be opened. ${error?.message ?? error}`;
}
