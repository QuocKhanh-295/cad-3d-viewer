import { h } from '../dom.js';
import { icon } from '../icons.js';

/** Thanh điều khiển giữa: phân rã, nhãn, mặt cắt. */
export class ControlDock {
  constructor({ onToggleExplode, onSlideExplode, onToggleLabels, onSection }) {
    this.assembleButton = h('button', { type: 'button', onclick: () => onToggleExplode(0) }, 'Lắp ráp');
    this.explodeButton = h('button', { type: 'button', onclick: () => onToggleExplode(1), title: 'Phím E' }, 'Phân rã');
    this.slider = h('input', {
      type: 'range', min: '0', max: '100', step: '0.5', value: '0', class: 'slider', 'aria-label': 'Mức phân rã',
      oninput: () => onSlideExplode(this.slider.valueAsNumber / 100),
    });
    this.readout = h('output', { class: 'readout' }, '0%');

    this.labelButton = h('button', { type: 'button', class: 'dock-button', title: 'Bật/tắt nhãn tên (phím L)', onclick: onToggleLabels },
      icon('label'), h('span', {}, 'Nhãn'));
    this.sectionButton = h('button', { type: 'button', class: 'dock-button', title: 'Bật/tắt mặt cắt (phím C)', onclick: () => onSection('toggle') },
      icon('section'), h('span', {}, 'Mặt cắt'));

    this.axisButtons = Object.fromEntries(['x', 'y', 'z'].map((axis) => [
      axis,
      h('button', { type: 'button', class: `axis-${axis}`, 'aria-label': `Cắt vuông góc trục ${axis.toUpperCase()}`, onclick: () => onSection({ axis }) }, axis.toUpperCase()),
    ]));
    this.sectionSlider = h('input', {
      type: 'range', min: '0', max: '100', step: '0.2', value: '50', class: 'slider', 'aria-label': 'Vị trí mặt cắt',
      oninput: () => onSection({ position: this.sectionSlider.valueAsNumber / 100 }),
    });
    this.sectionReadout = h('output', { class: 'readout' }, '50%');
    this.flipButton = h('button', { type: 'button', class: 'icon-button', title: 'Đảo phía được giữ lại', 'aria-label': 'Đảo phía được giữ lại', onclick: () => onSection('flip') }, icon('flip'));

    this.sectionTray = h('div', { class: 'section-tray', hidden: true },
      h('span', { class: 'tray-label' }, 'Vuông góc trục'),
      h('div', { class: 'segmented is-small', role: 'group', 'aria-label': 'Trục cắt' }, Object.values(this.axisButtons)),
      this.sectionSlider, this.sectionReadout, this.flipButton);

    this.bar = h('div', { class: 'dock glass' },
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'Trạng thái cụm' }, this.assembleButton, this.explodeButton),
      this.slider, this.readout,
      h('span', { class: 'divider' }),
      this.labelButton, this.sectionButton);
    this.element = h('div', { class: 'dock-stack' }, this.sectionTray, this.bar);
  }

  setExplode(amount, goal) {
    const percent = Math.round(amount * 100);
    // Khi chính thanh trượt ra lệnh thì núm đã ở đúng chỗ, không kéo ngược nó về giá trị đang nội suy.
    const drivenBySlider = Math.abs(this.slider.valueAsNumber / 100 - goal) < 0.003;
    if (!drivenBySlider || amount === goal) this.slider.value = amount * 100;
    this.slider.style.setProperty('--fill', `${amount * 100}%`);
    this.readout.textContent = `${percent}%`;
    this.assembleButton.setAttribute('aria-pressed', goal <= 0.5);
    this.explodeButton.setAttribute('aria-pressed', goal > 0.5);
  }

  setLabels(visible) {
    this.labelButton.setAttribute('aria-pressed', visible);
  }

  setSection({ enabled, axis, position }) {
    this.sectionButton.setAttribute('aria-pressed', enabled);
    this.sectionTray.hidden = !enabled;
    for (const [name, button] of Object.entries(this.axisButtons)) button.setAttribute('aria-pressed', name === axis);
    this.sectionSlider.value = position * 100;
    this.sectionSlider.style.setProperty('--fill', `${position * 100}%`);
    this.sectionReadout.textContent = `${Math.round(position * 100)}%`;
  }
}
