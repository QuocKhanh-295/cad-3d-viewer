/**
 * Cổng nạp mô hình. Mỗi định dạng là một adapter đăng ký vào đây; phần còn lại của ứng dụng
 * chỉ biết đến `LoadedModel`. Thêm .STEP/.IGES sau này = viết adapter trả về cùng cấu trúc
 * rồi gọi `registerAdapter`, không phải sửa viewer.
 *
 * @typedef {object} PartSource
 * @property {string} id        Khoá ổn định trong file (glTF: chỉ số node)
 * @property {string} name      Tên gốc, có thể rỗng
 * @property {import('three').Object3D[]} objects  Mesh/Line/Points, `matrixWorld` là vị trí trong cụm
 * @property {{material?: string, specs?: [string,string][], description?: string}} [annotation]
 * @property {[number,number,number]} [explode]  Offset phân rã soạn sẵn, cùng đơn vị với mô hình
 *
 * @typedef {object} LoadedModel
 * @property {import('../core/project.js').ModelRef} ref
 * @property {string} title
 * @property {string} description
 * @property {ArrayBuffer|null} bytes  GLB tự chứa, dùng để nhúng khi lưu/xuất (null với mô hình mẫu)
 * @property {PartSource[]} parts
 *
 * @typedef {object} ModelAdapter
 * @property {string} label
 * @property {string[]} extensions  chữ thường, không có dấu chấm
 * @property {(main: File, companions: File[]) => Promise<LoadedModel>} load
 */

/** @type {ModelAdapter[]} */
const adapters = [];

/** Lỗi có thông báo viết cho người dùng cuối, giao diện hiển thị nguyên văn. */
export class ModelLoadError extends Error {}

export const fileExtension = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

export function registerAdapter(adapter) {
  adapters.push(adapter);
}

export function supportedExtensions() {
  return adapters.flatMap((adapter) => adapter.extensions);
}

/**
 * Nạp từ các file người dùng chọn. File đầu tiên có adapter là file chính,
 * các file còn lại (.bin, ảnh texture) được chuyển cho adapter tự ghép.
 * @param {File[]} files
 * @returns {Promise<LoadedModel>}
 */
export async function loadModelFiles(files) {
  for (const file of files) {
    const adapter = adapters.find((item) => item.extensions.includes(fileExtension(file.name)));
    if (adapter) return adapter.load(file, files.filter((other) => other !== file));
  }
  const names = files.map((file) => file.name).join(', ');
  const formats = supportedExtensions().map((ext) => `.${ext}`).join(', ');
  const cad = files.some((file) => ['step', 'stp', 'iges', 'igs', 'sldprt', 'sldasm', 'ipt', 'iam'].includes(fileExtension(file.name)));
  throw new ModelLoadError(
    cad
      ? `Chưa đọc trực tiếp được file CAD gốc (${names}). Hãy xuất sang GLB từ phần mềm CAD hoặc Blender rồi mở lại.`
      : `Không hỗ trợ file ${names}. Định dạng mở được: ${formats}.`,
  );
}
