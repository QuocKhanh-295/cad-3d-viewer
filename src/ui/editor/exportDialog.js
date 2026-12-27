import { LIMITS } from '../../config.js';
import { formatBytes } from '../../core/bytes.js';
import { listExporters } from '../../exporters/exporterRegistry.js';
import { h } from '../dom.js';

/**
 * Save and export dialog. The options come from exporterRegistry, so adding a format
 * (projection drawings, PDF…) needs no change here.
 */
export class ExportDialog {
  /** @param {(exporter, options) => Promise<void>} onRun */
  constructor(root, onRun) {
    this.onRun = onRun;
    this.element = h('dialog', { class: 'export-dialog glass', 'aria-labelledby': 'export-title' });
    this.element.addEventListener('click', (event) => event.target === this.element && this.element.close());
    root.append(this.element);
  }

  open(context) {
    this.element.replaceChildren(
      h('h2', { id: 'export-title' }, 'Save & export'),
      ...listExporters().map((exporter) => this.#option(exporter, context)),
      h('footer', {}, h('button', { type: 'button', class: 'button', onclick: () => this.element.close() }, 'Close')),
    );
    this.element.showModal();
  }

  #option(exporter, context) {
    const options = Object.fromEntries((exporter.options ?? []).map((option) => [option.id, option.initial(context)]));
    const size = h('p', { class: 'export-size' });
    const refreshSize = () => {
      const bytes = exporter.estimate(context, options);
      const level = !exporter.warnSize ? 'ok' : bytes > LIMITS.exportDangerBytes ? 'danger' : bytes > LIMITS.exportWarnBytes ? 'warn' : 'ok';
      size.dataset.level = level;
      size.textContent = {
        ok: `About ${formatBytes(bytes)}.`,
        warn: `About ${formatBytes(bytes)}, above Gmail's 25 MB attachment limit. Share it through a cloud drive, or reduce the model's mesh before exporting.`,
        danger: `About ${formatBytes(bytes)}. Slower computers may take long to open it or run out of memory. Decimate the mesh and compress the textures, then load it again.`,
      }[level];
    };
    refreshSize();

    const button = h('button', { type: 'button', class: `button${exporter.primary ? ' is-primary' : ''}` }, exporter.action);
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Creating file…';
      try {
        await this.onRun(exporter, options);
        this.element.close();
      } finally {
        button.disabled = false;
        button.textContent = exporter.action;
      }
    });

    const toggles = (exporter.options ?? []).filter((option) => option.available(context)).map((option) =>
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: options[option.id], onchange: (event) => { options[option.id] = event.target.checked; refreshSize(); } }),
        option.label));
    return h('section', { class: 'export-option' },
      h('div', {}, h('h3', {}, exporter.label), h('p', {}, exporter.description), ...toggles, size),
      button);
  }
}
