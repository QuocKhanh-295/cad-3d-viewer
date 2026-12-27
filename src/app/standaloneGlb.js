/** Entry point of files exported from a user model: reads the base64 GLB embedded in the page. */
import { fromBase64 } from '../core/bytes.js';
import { loadGlb } from '../loaders/gltfAdapter.js';
import { startStandalone } from './standaloneShell.js';

export const start = (root) => startStandalone(root, async (project) => {
  const holder = document.getElementById('model-data');
  const bytes = fromBase64(holder.textContent);
  holder.remove(); // release the base64 string from memory
  return loadGlb(bytes, project.model.name);
});
