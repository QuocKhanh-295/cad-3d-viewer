import { BinaryChunk, writeGlb } from '../gltfPacker.js';

const FLOAT = 5126, UINT16 = 5123, UINT32 = 5125;
const VERTEX_BUFFER = 34962, INDEX_BUFFER = 34963;

/**
 * Packs a Three.js tree of meshes (MeshStandardMaterial) into a self-contained GLB.
 *
 * Formats other than glTF go through here right after parsing. The rest of the app, saved projects and
 * exported HTML files then only ever see a GLB and never need the CAD engine or the OBJ parser again.
 * @param {import('three').Object3D} root
 * @returns {ArrayBuffer}
 */
export function packScene(root) {
  const binary = new BinaryChunk();
  const json = {
    asset: { version: '2.0', generator: 'CAD 3D Viewer' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [],
  };
  const push = (list, item) => list.push(item) - 1;

  const addView = (array, target) => push(json.bufferViews, {
    buffer: 0,
    byteOffset: binary.append(new Uint8Array(array.buffer, array.byteOffset, array.byteLength)),
    byteLength: array.byteLength,
    target,
  });
  const addAttribute = (array, itemSize, bounds) => push(json.accessors, {
    bufferView: addView(array, VERTEX_BUFFER),
    componentType: FLOAT,
    count: array.length / itemSize,
    type: `VEC${itemSize}`,
    ...bounds,
  });

  const materialIds = new Map();
  const addMaterial = (material) => {
    if (materialIds.has(material)) return materialIds.get(material);
    const { color, opacity, metalness, roughness, side, transparent, userData: { baseColorImage } } = material;
    const id = push(json.materials, {
      name: material.name || undefined,
      doubleSided: side === 2 || undefined,
      alphaMode: transparent ? 'BLEND' : undefined,
      pbrMetallicRoughness: {
        baseColorFactor: [color.r, color.g, color.b, opacity],
        metallicFactor: metalness,
        roughnessFactor: roughness,
        baseColorTexture: baseColorImage && addTexture(baseColorImage),
      },
    });
    materialIds.set(material, id);
    return id;
  };

  const imageIds = new Map();
  const addTexture = ({ bytes, mimeType, scale, offset }) => {
    if (!imageIds.has(bytes)) {
      json.images ??= [];
      json.textures ??= [];
      const image = push(json.images, { bufferView: addView(bytes), mimeType });
      imageIds.set(bytes, push(json.textures, { source: image }));
    }
    const plain = scale.x === 1 && scale.y === 1 && offset.x === 0 && offset.y === 0;
    if (!plain) json.extensionsUsed = ['KHR_texture_transform'];
    return {
      index: imageIds.get(bytes),
      // glTF measures V from the top of the image, OBJ from the bottom.
      extensions: plain ? undefined : {
        KHR_texture_transform: { scale: [scale.x, scale.y], offset: [offset.x, 1 - offset.y - scale.y] },
      },
    };
  };

  const addMesh = ({ geometry, material }) => {
    const materials = [material].flat();
    const { index, attributes } = compact(geometry, materials);
    const wide = attributes.POSITION.array.length / 3 > 65535;
    const shared = {};
    for (const [name, { array, itemSize }] of Object.entries(attributes)) {
      shared[name] = addAttribute(array, itemSize, name === 'POSITION' ? boundsOf(array) : null);
    }
    const ranges = geometry.groups.length ? geometry.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
    return push(json.meshes, {
      primitives: ranges.filter(({ count }) => count > 0).map(({ start, count, materialIndex }) => {
        const part = index.subarray(start, start + count);
        return {
          attributes: shared,
          indices: push(json.accessors, {
            bufferView: addView(wide ? part : Uint16Array.from(part), INDEX_BUFFER),
            componentType: wide ? UINT32 : UINT16,
            count: part.length,
            type: 'SCALAR',
          }),
          material: addMaterial(materials[materialIndex]),
        };
      }),
    });
  };

  const addNode = (object) => {
    const node = { name: object.name || undefined };
    const id = push(json.nodes, node);
    object.updateMatrix();
    if (!isIdentity(object.matrix.elements)) node.matrix = object.matrix.toArray();
    if (object.isMesh) node.mesh = addMesh(object);
    const children = object.children.map(addNode);
    if (children.length) node.children = children;
    return id;
  };
  addNode(root);
  return writeGlb(json, binary);
}

const isIdentity = (elements) => elements.every((value, i) => value === (i % 5 === 0 ? 1 : 0));

/** Collects glTF attributes and merges bit-identical vertices of non-indexed geometry (OBJ), typically 3–6× smaller. */
function compact(geometry, materials) {
  const { position, normal, uv, color } = geometry.attributes;
  const textured = uv && materials.some((material) => material.userData.baseColorImage);
  const attributes = { POSITION: { array: position.array, itemSize: 3 }, NORMAL: { array: normal.array, itemSize: 3 } };
  if (textured) attributes.TEXCOORD_0 = { array: uv.array.map((value, i) => (i % 2 ? 1 - value : value)), itemSize: 2 };
  if (color && materials.some((material) => material.vertexColors)) attributes.COLOR_0 = { array: color.array, itemSize: 3 };
  if (geometry.index) return { index: Uint32Array.from(geometry.index.array), attributes };

  const columns = Object.values(attributes);
  const bits = columns.map(({ array }) => new Uint32Array(array.buffer, array.byteOffset, array.length));
  const { count } = position;
  const index = new Uint32Array(count);
  const first = new Uint32Array(count); // first[n] = source vertex of the n-th unique vertex
  const table = new Int32Array(2 ** Math.ceil(Math.log2(count * 2 + 1))).fill(-1);
  const mask = table.length - 1;
  const same = (a, b) => columns.every(({ itemSize }, c) => {
    for (let k = 0; k < itemSize; k++) if (bits[c][a * itemSize + k] !== bits[c][b * itemSize + k]) return false;
    return true;
  });
  let unique = 0;
  for (let vertex = 0; vertex < count; vertex++) {
    let hash = 0x811c9dc5;
    columns.forEach(({ itemSize }, c) => {
      for (let k = 0; k < itemSize; k++) {
        hash = Math.imul(hash ^ bits[c][vertex * itemSize + k], 0x01000193);
        hash ^= hash >>> 15;
      }
    });
    let slot = hash & mask;
    while (table[slot] !== -1 && !same(first[table[slot]], vertex)) slot = (slot + 1) & mask;
    if (table[slot] === -1) {
      first[unique] = vertex;
      table[slot] = unique++;
    }
    index[vertex] = table[slot];
  }
  for (const column of columns) {
    const { array, itemSize } = column;
    const packed = new Float32Array(unique * itemSize);
    for (let n = 0; n < unique; n++) {
      for (let k = 0; k < itemSize; k++) packed[n * itemSize + k] = array[first[n] * itemSize + k];
    }
    column.array = packed;
  }
  return { index, attributes };
}

/** glTF requires the bounds of POSITION. */
function boundsOf(array) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < array.length; i++) {
    min[i % 3] = Math.min(min[i % 3], array[i]);
    max[i % 3] = Math.max(max[i % 3], array[i]);
  }
  return { min, max };
}
