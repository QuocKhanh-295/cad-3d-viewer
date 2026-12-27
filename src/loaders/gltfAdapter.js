import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fingerprint } from '../core/bytes.js';
import { fileExtension, ModelLoadError } from './modelLoaderAdapter.js';
import { assertGlb, packGltf } from './gltfPacker.js';

/** Auto-generated material names ("Material.001", "default"…) are useless as annotations. */
const GENERIC_MATERIAL = /^(material|mat|default|none|untitled|color|colour|_)*[\s._-]*\d*$/i;

/** @type {import('./modelLoaderAdapter.js').ModelAdapter} */
export const gltfAdapter = {
  label: 'glTF 2.0',
  extensions: ['glb', 'gltf'],
  async load(main, companions) {
    const bytes = fileExtension(main.name) === 'gltf' ? await packGltf(main, companions) : await main.arrayBuffer();
    return loadGlb(bytes, main.name);
  },
};

/**
 * Reads a GLB into a list of parts.
 * @param {ArrayBuffer} bytes
 * @param {string} name
 * @returns {Promise<import('./modelLoaderAdapter.js').LoadedModel>}
 */
export async function loadGlb(bytes, name) {
  assertGlb(bytes);
  let gltf;
  try {
    gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
  } catch (error) {
    throw new ModelLoadError(explainGltfError(error), { cause: error });
  }

  const { json } = gltf.parser;
  const associations = gltf.parser.associations;
  gltf.scene.updateMatrixWorld(true);

  /**
   * One part = one glTF node with a mesh. GLTFLoader splits multi-material meshes into several
   * child Mesh objects, so they are grouped back under the nearest node.
   */
  const byNode = new Map();
  gltf.scene.traverse((object) => {
    if (!object.isMesh && !object.isLine && !object.isPoints) return;
    let owner = object;
    while (owner && associations.get(owner)?.nodes === undefined) owner = owner.parent;
    owner ??= object;
    if (!byNode.has(owner)) byNode.set(owner, []);
    byNode.get(owner).push(object);
  });

  const parts = [...byNode].map(([owner, objects], order) => {
    const nodeIndex = associations.get(owner)?.nodes;
    const node = json.nodes?.[nodeIndex];
    const materialNames = [...new Set(objects.flatMap((object) => object.material).map((item) => item?.name ?? ''))];
    return {
      id: nodeIndex === undefined ? `o${order}` : `n${nodeIndex}`,
      // Take the name from the raw JSON: GLTFLoader alters spaces and dots in object.name.
      name: node?.name || json.meshes?.[node?.mesh]?.name || '',
      objects,
      annotation: { material: materialNames.filter((item) => !GENERIC_MATERIAL.test(item)).join(', ') },
    };
  });

  return {
    ref: { kind: 'glb', name, byteLength: bytes.byteLength, fingerprint: fingerprint(bytes) },
    title: name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Untitled model',
    description: '',
    bytes,
    parts,
  };
}

function explainGltfError(error) {
  const message = String(error?.message ?? error);
  if (/DRACO/i.test(message)) {
    return 'This model uses Draco compression, which is not supported yet. Export the GLB again with "Compression" turned off.';
  }
  if (/KTX2|basisu/i.test(message)) {
    return 'This model uses KTX2 textures, which are not supported yet. Export it again with PNG or JPG textures.';
  }
  return `The model could not be read; the file may be corrupted. (Details: ${message.slice(0, 160)})`;
}
