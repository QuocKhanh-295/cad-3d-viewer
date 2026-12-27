/** Entry point of files exported from the sample model: the model is rebuilt in code, so no GLB is embedded. */
import { buildDemoPump } from '../loaders/demoPump.js';
import { startStandalone } from './standaloneShell.js';

export const start = (root) => startStandalone(root, async () => buildDemoPump());
