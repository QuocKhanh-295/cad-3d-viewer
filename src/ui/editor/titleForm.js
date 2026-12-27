import { h } from '../dom.js';

/** Edits the project title and description right where they are displayed. */
export function titleForm(project, onChange) {
  const title = h('textarea', { class: 'title-input', rows: '1', 'aria-label': 'Project title', placeholder: 'Project title' });
  const description = h('textarea', { class: 'description-input', rows: '3', 'aria-label': 'Project description', placeholder: 'Short description: what is this assembly and what is it for?' });
  title.value = project.title;
  description.value = project.description;
  title.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault(); // the title is always a single paragraph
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
