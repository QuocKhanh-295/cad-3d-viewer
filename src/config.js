/**
 * Hằng số dùng chung. Mọi giá trị "chỉnh cho đẹp" nằm ở đây để không rải số lạ khắp mã nguồn.
 */

/** Kích thước cạnh lớn nhất của cụm sau khi chuẩn hoá (đơn vị scene). */
export const MODEL_SIZE = 10;

export const COLORS = {
  accent: 0x67d4ff,
  accentDeep: 0x2b7fff,
  edit: 0xffb454,
  axisX: 0xff6b6b,
  axisY: 0x5fe08d,
  axisZ: 0x5b9dff,
};

export const CAMERA = {
  /**
   * "Song song" dùng ống kính 1° thay cho OrthographicCamera: sai lệch so với phép chiếu
   * trục đo thật dưới 1 pixel, đổi lại chuyển Song song ↔ Phối cảnh được nội suy liên tục
   * và mọi công cụ (OrbitControls, gizmo, raycast) chỉ phải làm việc với một camera.
   */
  parallelFov: 1,
  perspectiveFov: 32,
  minHeight: 0.08,
  maxHeight: 160,
  flyMs: 950,
};

/** Các hướng nhìn chuẩn, theo toạ độ cầu quanh trục Y (glTF: Y hướng lên, Z hướng ra trước). */
export const VIEWS = {
  iso: { theta: Math.PI / 4, phi: Math.acos(1 / Math.sqrt(3)) },
  front: { theta: 0, phi: Math.PI / 2 },
  top: { theta: 0, phi: 1e-4 },
  right: { theta: Math.PI / 2, phi: Math.PI / 2 },
};

export const EXPLODE = {
  toggleMs: 1300,
  sliderMs: 220,
  /** Khe hở giữa hai chi tiết kề nhau khi tự phân rã (tỉ lệ theo MODEL_SIZE). */
  gap: 0.07,
  /** Tổng độ trải tối đa, tránh mô hình hàng trăm chi tiết bay ra quá xa. */
  maxSpread: 5,
};

export const LIMITS = {
  /** Mesh nhiều tam giác hơn mức này thì bỏ nét cạnh để không treo máy lúc nạp. */
  edgeTrianglesPerMesh: 200_000,
  edgeTrianglesTotal: 1_500_000,
  /** Ngưỡng cảnh báo dung lượng file HTML xuất ra (byte). */
  exportWarnBytes: 25 * 1024 * 1024,
  exportDangerBytes: 100 * 1024 * 1024,
};
