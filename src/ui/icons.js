import { svg } from './dom.js';

/** Biểu tượng nét mảnh 20×20. Nút góc nhìn dùng khối lập phương với mặt tương ứng được tô. */
const CUBE = 'M10 2.8 16.6 6.4v7.2L10 17.2 3.4 13.6V6.4zM3.4 6.4 10 10l6.6-3.6M10 10v7.2';
const PATHS = {
  iso: { line: CUBE },
  front: { line: CUBE, fill: 'M3.4 6.4 10 10v7.2l-6.6-3.6z' },
  top: { line: CUBE, fill: 'M10 2.8 16.6 6.4 10 10 3.4 6.4z' },
  right: { line: CUBE, fill: 'M16.6 6.4 10 10v7.2l6.6-3.6z' },
  fit: { line: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4M7.5 7.5h5v5h-5z' },
  parallel: { line: 'M3 5h14M3 10h14M3 15h14' },
  perspective: { line: 'M3 10 17 3.5M3 10h14M3 10l14 6.5' },
  label: { line: 'M8.5 5.5h7a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 10V7a1.5 1.5 0 0 1 1.5-1.5zM7.4 11.2 3.8 15M3.2 16.6h1.2' },
  section: { line: 'M10 2.8 16.6 6.4v7.2L10 17.2M10 2.8v14.4', fill: 'M10 2.8v14.4L3.4 13.6V6.4z', dash: 'M10 2.8 3.4 6.4v7.2l6.6 3.6' },
  flip: { line: 'M4 7h11l-3-3M16 13H5l3 3' },
  open: { line: 'M3 15.5v-10h4.6l1.8 2H17v8zM10 14v-4M8.2 11.6 10 9.8l1.8 1.8' },
  edit: { line: 'M4 16l.8-3.4L13.4 4a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2L7.4 15.2zM12 5.4 14.6 8' },
  export: { line: 'M10 12.5v-9M6.8 6.4 10 3.2l3.2 3.2M4 11.5v5h12v-5' },
  close: { line: 'M5 5l10 10M15 5 5 15' },
  previous: { line: 'M12 4.5 6.5 10l5.5 5.5' },
  next: { line: 'M8 4.5 13.5 10 8 15.5' },
  plus: { line: 'M10 4v12M4 10h12' },
  trash: { line: 'M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6M8.5 9v4.5M11.5 9v4.5' },
};

export function icon(name) {
  const { line, fill, dash } = PATHS[name];
  const root = svg('svg', { viewBox: '0 0 20 20', class: 'icon', 'aria-hidden': 'true' });
  if (fill) root.append(svg('path', { d: fill, class: 'icon-fill' }));
  if (dash) root.append(svg('path', { d: dash, class: 'icon-dash' }));
  root.append(svg('path', { d: line }));
  return root;
}
