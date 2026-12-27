import { toBase64Chunks } from '../core/bytes.js';
import { toProjectJson } from '../core/project.js';
import { safeFileName } from './exporterRegistry.js';
import { inlineModules, inlineStylesheet } from './moduleInliner.js';

/** Fixed part of the exported file: Three.js, view-only code and fonts (measured, used for estimates only). */
const RUNTIME_BYTES = 1.7 * 1024 * 1024;

const ENTRIES = {
  demo: new URL('../app/standaloneDemo.js', import.meta.url).href,
  glb: new URL('../app/standaloneGlb.js', import.meta.url).href,
};
const STYLES = ['../../styles/fonts.css', '../../styles/viewer.css'].map((path) => new URL(path, import.meta.url).href);

/** @type {import('./exporterRegistry.js').Exporter} */
export const htmlExporter = {
  id: 'standalone-html',
  label: 'Standalone HTML file',
  description: 'A single view-only file. Recipients open it in a browser, with no internet or CAD software needed.',
  action: 'Export .html',
  primary: true,
  warnSize: true,
  estimate: ({ modelBytes }) => RUNTIME_BYTES + (modelBytes ? modelBytes.byteLength * (4 / 3) : 0),
  async run({ project, modelBytes }) {
    const [runtime, ...styles] = await Promise.all([
      inlineModules(ENTRIES[project.model.kind]),
      ...STYLES.map(inlineStylesheet),
    ]);
    return {
      blob: new Blob(buildDocument(project, modelBytes, runtime, styles), { type: 'text/html' }),
      fileName: safeFileName(project.title, 'html'),
    };
  },
};

/** Returns pieces instead of one big string, so models of several hundred MB don't exceed the string length limit. */
function buildDocument(project, modelBytes, runtime, styles) {
  const title = escapeHtml(project.title || '3D model');
  const head = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="generator" content="CAD 3D Viewer">
<title>${title}</title>
<style>${styles.join('\n')}</style>
<script type="importmap">${escapeJson({ imports: runtime.imports })}</script>
</head>
<body>
<div id="app"></div>
<noscript>Open this file in Chrome, Edge, Firefox or Safari with JavaScript enabled to view the 3D model.</noscript>
<script>
addEventListener('DOMContentLoaded', function () {
  if (!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap'))) {
    document.getElementById('app').innerHTML = '<p class="boot-error">This browser is out of date. Open the file in a recent version of Chrome, Edge, Firefox or Safari.</p>';
  }
});
</script>
<script type="application/json" id="project-data">${escapeJson(toProjectJson(project))}</script>
`;
  const tail = `<script type="module">import { start } from ${JSON.stringify(runtime.entry)}; start(document.getElementById('app'));</script>
</body>
</html>
`;
  const model = modelBytes ? ['<script type="text/plain" id="model-data">', ...toBase64Chunks(modelBytes), '</script>\n'] : [];
  return [head, ...model, tail];
}

const escapeHtml = (text) => text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

/** Keeps a "</script>" string in user annotations from breaking out of the script tag. */
const escapeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
