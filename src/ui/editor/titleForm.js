import { h } from '../dom.js';

/** Ô sửa tiêu đề và mô tả dự án ngay tại vị trí hiển thị. */
export function titleForm(project, onChange) {
  const title = h('textarea', { class: 'title-input', rows: '1', 'aria-label': 'Tiêu đề dự án', placeholder: 'Tiêu đề dự án' });
  const description = h('textarea', { class: 'description-input', rows: '3', 'aria-label': 'Mô tả dự án', placeholder: 'Mô tả ngắn: cụm này là gì, dùng để làm gì?' });
  title.value = project.title;
  description.value = project.description;
  title.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault(); // tiêu đề luôn là một đoạn
  });
  title.addEventListener('input', () => {
    project.title = title.value.replace(/\s*\n\s*/g, ' ');
    onChange();
  });
  description.addEventListener('input', () => {
    project.description = description.value;
    onChange();
  });
  return [title, description];
}
