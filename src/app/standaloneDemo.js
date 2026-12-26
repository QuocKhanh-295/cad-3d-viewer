/** Điểm vào của file xuất dùng mô hình mẫu: mô hình được dựng lại bằng mã, không nhúng GLB. */
import { buildDemoPump } from '../loaders/demoPump.js';
import { startStandalone } from './standaloneShell.js';

export const start = (root) => startStandalone(root, async () => buildDemoPump());
