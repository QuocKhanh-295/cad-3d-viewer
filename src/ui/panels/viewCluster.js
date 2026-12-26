import { h } from '../dom.js';
import { icon } from '../icons.js';

const VIEW_BUTTONS = [
  ['iso', 'Trục đo'],
  ['front', 'Trước'],
  ['top', 'Trên'],
  ['right', 'Phải'],
];

/** Cụm nút góc nhìn chuẩn, đổi phép chiếu và đưa về toàn cảnh. */
export class ViewCluster {
  constructor({ onView, onProjection, onReset }) {
    this.projectionButton = h('button', { type: 'button', class: 'view-button', onclick: onProjection });
    this.element = h('div', { class: 'view-cluster glass', role: 'group', 'aria-label': 'Góc nhìn' },
      VIEW_BUTTONS.map(([name, label]) =>
        h('button', { type: 'button', class: 'view-button', title: `Nhìn từ hướng: ${label}`, onclick: () => onView(name) },
          icon(name), h('span', {}, label))),
      h('span', { class: 'divider' }),
      this.projectionButton,
      h('button', { type: 'button', class: 'view-button', title: 'Bỏ chọn và nhìn lại toàn bộ cụm', onclick: onReset },
        icon('fit'), h('span', {}, 'Toàn cảnh')));
  }

  setProjection(parallel) {
    const label = parallel ? 'Song song' : 'Phối cảnh';
    this.projectionButton.replaceChildren(icon(parallel ? 'parallel' : 'perspective'), h('span', {}, label));
    this.projectionButton.title = parallel
      ? 'Đang chiếu song song (đúng tỉ lệ như bản vẽ). Bấm để xem phối cảnh.'
      : 'Đang chiếu phối cảnh (như mắt nhìn). Bấm để xem song song.';
  }
}
