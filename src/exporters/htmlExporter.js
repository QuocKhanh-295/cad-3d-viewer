import { toBase64Chunks } from '../core/bytes.js';
import { toProjectJson } from '../core/project.js';
import { safeFileName } from './exporterRegistry.js';
import { inlineModules, inlineStylesheet } from './moduleInliner.js';

/** Phần cố định của file xuất: Three.js, mã chỉ-xem và font (đo thực tế, chỉ dùng để ước tính). */
const RUNTIME_BYTES = 1.7 * 1024 * 1024;

const ENTRIES = {
  demo: new URL('../app/standaloneDemo.js', import.meta.url).href,
  glb: new URL('../app/standaloneGlb.js', import.meta.url).href,
};
const STYLES = ['../../styles/fonts.css', '../../styles/viewer.css'].map((path) => new URL(path, import.meta.url).href);

/** @type {import('./exporterRegistry.js').Exporter} */
export const htmlExporter = {
  id: 'standalone-html',
  label: 'File HTML để nộp bài',
  description: 'Một file duy nhất, chỉ xem. Người nhận mở bằng trình duyệt, không cần mạng hay phần mềm CAD.',
  action: 'Xuất .html',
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

/** Trả về các mảnh thay vì một chuỗi lớn, để mô hình vài trăm MB không vượt giới hạn độ dài chuỗi. */
function buildDocument(project, modelBytes, runtime, styles) {
  const title = escapeHtml(project.title || 'Mô hình 3D');
  const head = `<!DOCTYPE html>
<html lang="vi">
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
<noscript>Hãy mở file này bằng Chrome, Edge, Firefox hoặc Safari và bật JavaScript để xem mô hình 3D.</noscript>
<script>
addEventListener('DOMContentLoaded', function () {
  if (!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap'))) {
    document.getElementById('app').innerHTML = '<p class="boot-error">Trình duyệt này đã cũ. Hãy mở file bằng Chrome, Edge, Firefox hoặc Safari phiên bản mới.</p>';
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

/** Chặn chuỗi "</script>" trong chú thích của người dùng phá vỡ thẻ script. */
const escapeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
