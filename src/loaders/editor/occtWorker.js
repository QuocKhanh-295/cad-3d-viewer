/**
 * Classic Web Worker that reads STEP/IGES with OpenCascade (occt-import-js, WebAssembly).
 *
 * Running here keeps the page responsive while OpenCascade works, which can take minutes for large
 * assemblies, and ending the worker returns all of the WebAssembly memory. The engine is downloaded
 * by the first line that needs it, so it never costs anything until a CAD file is opened.
 *
 * In:  {format: 'step'|'iges', buffer: ArrayBuffer}
 * Out: {type: 'status', stage: 'parse'} | {type: 'result', root, meshes} | {type: 'error', code, detail}
 */
const ENGINE_URL = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/';

/** Mesh quality: 0.1% of the model size, and at most 14° between facets so round parts look round. */
const TESSELLATION = {
  linearUnit: 'millimeter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.001,
  angularDeflection: 0.25,
};

self.onmessage = async ({ data: { format, buffer } }) => {
  let engine;
  try {
    importScripts(`${ENGINE_URL}occt-import-js.js`);
    engine = await self.occtimportjs({
      locateFile: (file) => ENGINE_URL + file,
      print: () => {}, // OpenCascade reports every translated entity here
      printErr: (text) => console.warn(`[OpenCascade] ${text}`),
    });
  } catch (error) {
    fail('engine', error);
    return;
  }

  try {
    self.postMessage({ type: 'status', stage: 'parse' });
    const read = format === 'iges' ? engine.ReadIgesFile : engine.ReadStepFile;
    const result = read(new Uint8Array(buffer), TESSELLATION);
    if (!result.success) {
      fail('unreadable');
      return;
    }
    const { root, meshes } = convert(result, format);
    if (!meshes.length) {
      fail('empty');
      return;
    }
    const transfer = meshes.flatMap(({ position, normal, index }) => [position.buffer, index.buffer, ...(normal ? [normal.buffer] : [])]);
    self.postMessage({ type: 'result', root, meshes }, transfer);
  } catch (error) {
    fail('crash', error);
  }
};

function fail(code, error) {
  self.postMessage({ type: 'error', code, detail: String(error?.message ?? error ?? '') });
}

/** Turns the plain arrays of occt-import-js into compact typed arrays that can be transferred. */
function convert(result, format) {
  let { root } = result;
  let meshes = result.meshes.map((mesh) => ({
    name: mesh.name,
    color: mesh.color ?? null,
    position: mesh.attributes.position.array,
    normal: mesh.attributes.normal?.array ?? null,
    index: mesh.index.array,
    faces: mesh.brep_faces,
  }));
  ({ root, meshes } = keepMeshes(root, meshes, (mesh) => mesh.index.length > 0));
  if (format === 'iges') {
    ({ root, meshes } = regroupLooseFaces(root, meshes));
    meshes.forEach(orientFaces);
  }

  // Many exporters write "black" when no color was assigned. A file with nothing but black has no colors.
  const colored = meshes.some((mesh) => [mesh.color, ...mesh.faces.map((face) => face.color)].some((color) => color && Math.max(...color) > 0));
  const center = centerOf(meshes);
  return {
    root,
    meshes: meshes.map(({ name, color, position, normal, index, faces }) => ({
      name,
      // Coordinates arrive as 64-bit numbers. Centering first keeps detail when the model sits far from its origin.
      position: Float32Array.from(position, (value, i) => value - center[i % 3]),
      normal: normal ? Float32Array.from(normal) : null,
      ...groupByColor(index, faces, colored ? color : null, colored),
    })),
  };
}

/** Drops meshes and renumbers the references in the tree, removing branches that end up empty. */
function keepMeshes(root, meshes, keep) {
  const kept = [];
  const moved = meshes.map((mesh) => (keep(mesh) ? kept.push(mesh) - 1 : -1));
  const visit = (node) => ({
    name: node.name,
    meshes: node.meshes.map((i) => moved[i]).filter((i) => i >= 0),
    children: node.children.map(visit).filter((child) => child.meshes.length || child.children.length),
  });
  return { root: visit(root), meshes: kept };
}

/** Reorders triangles so each color becomes one contiguous range. Color null = not specified. */
function groupByColor(index, faces, meshColor, colored) {
  const byColor = new Map();
  for (const face of faces) {
    if (face.last < face.first) continue;
    const color = (colored && face.color) || meshColor;
    const key = String(color);
    if (!byColor.has(key)) byColor.set(key, { color, faces: [] });
    byColor.get(key).faces.push(face);
  }
  const sorted = new Uint32Array(index.length);
  const groups = [];
  let cursor = 0;
  for (const { color, faces: sameColor } of byColor.values()) {
    const start = cursor;
    for (const face of sameColor) {
      for (let i = face.first * 3; i < (face.last + 1) * 3; i++) sorted[cursor++] = index[i];
    }
    groups.push({ color, start, count: cursor - start });
  }
  return { index: sorted.subarray(0, cursor).slice(), groups };
}

function centerOf(meshes) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { position } of meshes) {
    for (let i = 0; i < position.length; i++) {
      const axis = i % 3;
      if (position[i] < min[axis]) min[axis] = position[i];
      if (position[i] > max[axis]) max[axis] = position[i];
    }
  }
  return min.map((value, axis) => (value + max[axis]) / 2 || 0);
}

/**
 * IGES often stores a model as loose surfaces: either one unnamed lump holding every part, or one
 * object per face. Neither can be exploded, so faces that touch are regrouped into connected bodies.
 * Named solids are left alone. A body keeps its name when all of its faces agree on one.
 */
function regroupLooseFaces(root, meshes) {
  const isLoose = (mesh) => !mesh.name || mesh.faces.length === 1;
  const loose = meshes.filter(isLoose);
  if (!loose.length) return { root, meshes };

  const pool = { position: [], normal: [], index: [], faces: [] };
  for (const mesh of loose) {
    const vertexOffset = pool.position.length / 3;
    const triangleOffset = pool.index.length / 3;
    for (const value of mesh.position) pool.position.push(value);
    if (mesh.normal && pool.normal) for (const value of mesh.normal) pool.normal.push(value);
    else pool.normal = null;
    for (const vertex of mesh.index) pool.index.push(vertex + vertexOffset);
    for (const face of mesh.faces) {
      if (face.last < face.first) continue;
      pool.faces.push({ first: face.first + triangleOffset, last: face.last + triangleOffset, color: face.color ?? mesh.color, name: mesh.name });
    }
  }

  const named = keepMeshes(root, meshes, (mesh) => !isLoose(mesh));
  const bodies = connectedFaces(pool).map((faces) => extractBody(pool, faces));
  const nodes = bodies.map((_, i) => ({ name: '', meshes: [named.meshes.length + i], children: [] }));
  return {
    root: { ...named.root, children: [...named.root.children, ...nodes] },
    meshes: [...named.meshes, ...bodies],
  };
}

/** Union-find over faces that share a vertex position (within 0.002% of the model size). */
function connectedFaces({ position, index, faces }) {
  const center = centerOf([{ position }]);
  let radius = 0;
  for (let i = 0; i < position.length; i++) radius = Math.max(radius, Math.abs(position[i] - center[i % 3]));
  const cell = (radius * 4e-5) || 1;

  const parent = faces.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const owner = new Map();
  const claim = (key, face) => {
    const other = owner.get(key);
    if (other === undefined) owner.set(key, face);
    else parent[find(face)] = find(other);
  };
  faces.forEach((face, id) => {
    for (let i = face.first * 3; i < (face.last + 1) * 3; i++) {
      const v = index[i] * 3;
      // A point near a cell border registers in both cells, so close neighbors always meet in one of them.
      const [x, y, z] = [0, 1, 2].map((axis) => {
        const at = (position[v + axis] - center[axis]) / cell;
        return [...new Set([Math.floor(at - 0.5), Math.floor(at + 0.5)])];
      });
      for (const a of x) for (const b of y) for (const c of z) claim(`${a},${b},${c}`, id);
    }
  });

  const groups = new Map();
  faces.forEach((face, id) => {
    const key = find(id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(face);
  });
  return [...groups.values()];
}

/** Copies the given faces and only the vertices they use into a mesh of their own. */
function extractBody({ position, normal, index }, faces) {
  const name = faces.every((face) => face.name === faces[0].name) ? faces[0].name : '';
  const body = { name, color: null, position: [], normal: normal ? [] : null, index: [], faces: [] };
  const moved = new Map();
  for (const { first, last, color } of faces) {
    const start = body.index.length / 3;
    for (let i = first * 3; i < (last + 1) * 3; i++) {
      const vertex = index[i];
      if (!moved.has(vertex)) {
        moved.set(vertex, body.position.length / 3);
        for (let axis = 0; axis < 3; axis++) {
          body.position.push(position[vertex * 3 + axis]);
          if (normal) body.normal.push(normal[vertex * 3 + axis]);
        }
      }
      body.index.push(moved.get(vertex));
    }
    body.faces.push({ first: start, last: body.index.length / 3 - 1, color });
  }
  return body;
}

/** Skewed on purpose: rays along a model axis would run through edges and along flat faces. */
const RAY_DIRECTIONS = [[0.58, 0.12, 0.81], [-0.31, 0.87, 0.38], [0.83, -0.41, -0.38], [-0.47, -0.62, 0.63], [0.12, 0.33, -0.94]];

/**
 * Filling a section cut needs every face of a body to point outward, which loose IGES surfaces don't
 * guarantee. Rays from a point just in front of each face tell two things:
 * - Counting crossings with their sign gives the same total in every direction when the faces agree with
 *   each other. Such a body is left untouched, even if it has overlapping volumes inside.
 * - Otherwise, an odd number of crossings means the point is inside the body, so the face is turned around.
 */
function orientFaces(mesh) {
  const { normal, index, faces } = mesh;
  const casters = RAY_DIRECTIONS.map((direction) => rayCaster(mesh, direction));
  const most = RAY_DIRECTIONS.length - 1; // tolerates one unlucky ray, e.g. through an edge or a gap

  let consistent = 0;
  const inward = [];
  for (const face of faces) {
    const crossings = casters.map((cast) => cast(...pointInFront(mesh, face)));
    if (crossings.some(({ signed }) => crossings.filter((other) => other.signed === signed).length >= most)) consistent++;
    if (crossings.filter(({ total }) => total % 2 === 1).length >= most) inward.push(face);
  }
  if (consistent >= faces.length * 0.9) return;

  for (const { first, last } of inward) {
    const vertices = new Set();
    for (let t = first * 3; t < (last + 1) * 3; t += 3) {
      for (let k = 0; k < 3; k++) vertices.add(index[t + k]);
      [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
    }
    if (normal) for (const i of vertices) for (let k = 0; k < 3; k++) normal[i * 3 + k] *= -1;
  }
}

/** The center of the face's largest triangle, moved off the surface by a tiny step along its normal. */
function pointInFront({ position, index }, { first, last }) {
  let largest = 0;
  let point = [0, 0, 0];
  for (let t = first * 3; t < (last + 1) * 3; t += 3) {
    const corner = (n, k) => position[index[t + n] * 3 + k];
    const [ax, ay, az] = [0, 1, 2].map((k) => corner(1, k) - corner(0, k));
    const [bx, by, bz] = [0, 1, 2].map((k) => corner(2, k) - corner(0, k));
    const cross = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const area = Math.hypot(...cross);
    if (area <= largest) continue;
    largest = area;
    const step = Math.sqrt(area) * 1e-4;
    point = cross.map((value, k) => (corner(0, k) + corner(1, k) + corner(2, k)) / 3 + (value / area) * step);
  }
  return point;
}

/**
 * Prepares rays that all run in one direction. Triangles are sorted into a 2D grid seen along that
 * direction, so each ray only tests the few triangles in its own cell.
 */
function rayCaster({ position, index }, [dx, dy, dz]) {
  const length = Math.hypot(dx, dz);
  const [ux, uz] = [dz / length, -dx / length]; // U = Y × direction, V = direction × U
  const [vx, vy, vz] = [dy * uz, dz * ux - dx * uz, -dy * ux];
  const project = (x, y, z) => [x * ux + z * uz, x * vx + y * vy + z * vz, x * dx + y * dy + z * dz];

  const count = position.length / 3;
  const u = new Float64Array(count), v = new Float64Array(count), w = new Float64Array(count);
  let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    [u[i], v[i], w[i]] = project(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
    minU = Math.min(minU, u[i]);
    maxU = Math.max(maxU, u[i]);
    minV = Math.min(minV, v[i]);
    maxV = Math.max(maxV, v[i]);
  }
  const size = Math.max(maxU - minU, maxV - minV) || 1;
  const cells = Math.min(512, Math.ceil(Math.sqrt(index.length / 3)));
  const cellAt = (value, min) => Math.min(cells - 1, Math.max(0, Math.floor(((value - min) / size) * cells)));
  const grid = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const lastU = cellAt(Math.max(u[a], u[b], u[c]), minU);
    const lastV = cellAt(Math.max(v[a], v[b], v[c]), minV);
    for (let i = cellAt(Math.min(u[a], u[b], u[c]), minU); i <= lastU; i++) {
      for (let j = cellAt(Math.min(v[a], v[b], v[c]), minV); j <= lastV; j++) {
        const key = i * cells + j;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(t);
      }
    }
  }

  return (x, y, z) => {
    const [pu, pv, pw] = project(x, y, z);
    let total = 0;
    let signed = 0;
    for (const t of grid.get(cellAt(pu, minU) * cells + cellAt(pv, minV)) ?? []) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      const ab = (u[b] - u[a]) * (pv - v[a]) - (v[b] - v[a]) * (pu - u[a]);
      const bc = (u[c] - u[b]) * (pv - v[b]) - (v[c] - v[b]) * (pu - u[b]);
      const ca = (u[a] - u[c]) * (pv - v[c]) - (v[a] - v[c]) * (pu - u[c]);
      const hit = (ab > 0 && bc > 0 && ca > 0) || (ab < 0 && bc < 0 && ca < 0);
      if (!hit || (bc * w[a] + ca * w[b] + ab * w[c]) / (ab + bc + ca) <= pw) continue;
      total++;
      signed += Math.sign(ab);
    }
    return { total, signed };
  };
}
