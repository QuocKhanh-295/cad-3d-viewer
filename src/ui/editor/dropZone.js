import { h } from '../dom.js';

/** Kéo-thả file vào bất kỳ đâu trên trang, kèm hộp chọn file dự phòng. */
export class DropZone {
  constructor(root, { accept, onFiles }) {
    this.input = h('input', { type: 'file', multiple: true, accept, hidden: true });
    this.input.addEventListener('change', () => {
      const files = [...this.input.files];
      this.input.value = ''; // cho phép chọn lại đúng file vừa mở
      if (files.length) onFiles(files);
    });
    this.overlay = h('div', { class: 'drop-overlay', hidden: true },
      h('div', { class: 'drop-frame' }, h('strong', {}, 'Thả file để mở'), h('span', {}, '.glb, .gltf kèm .bin và ảnh, hoặc dự án .json')));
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
