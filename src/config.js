/**
 * Shared constants. Every "tuned by eye" value lives here instead of being scattered through the code.
 */

/** Longest side of the assembly after normalization (scene units). */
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
   * "Parallel" uses a 1° lens instead of an OrthographicCamera: it differs from a true axonometric
   * projection by less than a pixel, and in return Parallel ↔ Perspective can be interpolated smoothly
   * and every tool (OrbitControls, gizmo, raycasting) only has to deal with one camera.
   */
  parallelFov: 1,
  perspectiveFov: 32,
  minHeight: 0.08,
  maxHeight: 160,
  flyMs: 950,
};

/** Standard view directions in spherical coordinates around the Y axis (glTF: Y up, Z toward the viewer). */
export const VIEWS = {
  iso: { theta: Math.PI / 4, phi: Math.acos(1 / Math.sqrt(3)) },
  front: { theta: 0, phi: Math.PI / 2 },
  top: { theta: 0, phi: 1e-4 },
  right: { theta: Math.PI / 2, phi: Math.PI / 2 },
};

export const EXPLODE = {
  toggleMs: 1300,
  sliderMs: 220,
  /** Gap between neighboring parts when auto-exploding (relative to MODEL_SIZE). */
  gap: 0.07,
  /** Maximum total spread, so models with hundreds of parts don't fly too far apart. */
  maxSpread: 5,
};

export const LIMITS = {
  /** Meshes with more triangles than this get no edge lines, to avoid freezing while loading. */
  edgeTrianglesPerMesh: 200_000,
  edgeTrianglesTotal: 1_500_000,
  /** Size warning thresholds for exported HTML files (bytes). */
  exportWarnBytes: 25 * 1024 * 1024,
  exportDangerBytes: 100 * 1024 * 1024,
};
