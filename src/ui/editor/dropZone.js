import { h } from '../dom.js';

/** Drag and drop files anywhere on the page, with a file picker as the alternative. */
export class DropZone {
  constructor(root, { accept, onFiles }) {
    this.input = h('input', { type: 'file', multiple: true, accept, hidden: true });
    this.input.addEventListener('change', () => {
      const files = [...this.input.files];
      this.input.value = ''; // allow picking the same file again
      if (files.length) onFiles(files);
    });
    this.overlay = h('div', { class: 'drop-overlay', hidden: true },
      h('div', { class: 'drop-frame' }, h('strong', {}, 'Drop files to open'), h('span', {}, '.step, .iges, .obj, .glb, .gltf or a .json project'),
        h('span', {}, 'Drop companion files (.bin, .mtl, textures) together with the model')));
    root.append(this.input, this.overlay);

    let depth = 0;
    const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
    const reset = () => {
      depth = 0;
      this.overlay.hidden = true;
    };
    window.addEventListener('dragenter', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      this.overlay.hidden = false;
    });
    window.addEventListener('dragleave', (event) => {
      if (hasFiles(event) && --depth <= 0) reset();
    });
    window.addEventListener('dragover', (event) => hasFiles(event) && event.preventDefault());
    window.addEventListener('drop', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      reset();
      onFiles([...event.dataTransfer.files]);
    });
  }

  browse() {
    this.input.click();
  }
}
