import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fingerprint } from '../core/bytes.js';
import { fileExtension, ModelLoadError } from './modelLoaderAdapter.js';
import { assertGlb, packGltf } from './gltfPacker.js';

/** Tên vật liệu do phần mềm tự sinh ("Material.001", "default"…) không có giá trị làm chú thích. */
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
 * Đọc GLB thành danh sách chi tiết.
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
   * Một chi tiết = một node glTF có gắn mesh. Mesh nhiều vật liệu bị GLTFLoader tách thành
   * nhiều Mesh con, nên phải gom ngược lên node gần nhất.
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
      // Lấy tên từ JSON gốc: GLTFLoader đã đổi dấu cách/dấu chấm trong object.name.
      name: node?.name || json.meshes?.[node?.mesh]?.name || '',
      objects,
      annotation: { material: materialNames.filter((item) => !GENERIC_MATERIAL.test(item)).join(', ') },
    };
  });

  return {
    ref: { kind: 'glb', name, byteLength: bytes.byteLength, fingerprint: fingerprint(bytes) },
    title: name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Mô hình chưa đặt tên',
    description: '',
    bytes,
    parts,
  };
}

function explainGltfError(error) {
  const message = String(error?.message ?? error);
  if (/DRACO/i.test(message)) {
    return 'Mô hình dùng nén Draco, phiên bản này chưa giải nén được. Hãy xuất lại GLB và tắt tuỳ chọn "Compression".';
  }
  if (/KTX2|basisu/i.test(message)) {
    return 'Mô hình dùng ảnh KTX2, phiên bản này chưa đọc được. Hãy xuất lại với texture PNG hoặc JPG.';
  }
  return `Không đọc được mô hình, file có thể đã hỏng. (Chi tiết: ${message.slice(0, 160)})`;
}
