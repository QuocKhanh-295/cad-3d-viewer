import { DoubleSide, Group, MeshStandardMaterial } from 'three';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadGlb } from '../gltfAdapter.js';
import { fileExtension, ModelLoadError } from '../modelLoaderAdapter.js';
import { packScene } from './scenePacker.js';

const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp' };
const SMOOTH_ANGLE = Math.PI / 6;
const NEUTRAL_COLOR = 0xa9b6c3;

/** @type {import('../modelLoaderAdapter.js').ModelAdapter} */
export const objAdapter = {
  label: 'Wavefront OBJ',
  extensions: ['obj'],
  async load(main, companions, { onStatus }) {
    await onStatus('Parsing OBJ model…');
    const source = await main.text();
    // OBJLoader never fails: it turns any text into an empty group, one console warning per line.
    if (!/^\s*v\s+\S/m.test(source) || !/^\s*f\s+\S/m.test(source)) {
      throw new ModelLoadError(`${main.name} contains no OBJ surfaces. The file may be corrupted or hold only curves.`);
    }

    const { creator, images, notice } = await readMaterials(source, companions);
    const loader = new OBJLoader();
    if (creator) loader.setMaterials(creator);
    // Lines and points are left out: a part holding both faces and lines would be read as lines only, and the
    // viewer draws its own edges. The leading "o" keeps faces listed before the first group a part of their own.
    const parsed = loader.parse(`o\n${source.replace(/^[ \t]*[lp][ \t].*$/gm, '')}`);

    const hasNormals = /^\s*vn\s/m.test(source);
    const converted = new Map();
    const root = new Group();
    root.name = main.name;
    for (const mesh of parsed.children.filter((child) => child.isMesh)) {
      if (!hasNormals) mesh.geometry = toCreasedNormals(mesh.geometry, SMOOTH_ANGLE);
      const convert = (material) => {
        if (!converted.has(material)) converted.set(material, toStandard(material, images.get(material.name), Boolean(creator)));
        return converted.get(material);
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
      root.add(mesh);
    }
    return { ...(await loadGlb(packScene(root), main.name)), notice };
  },
};

/** Reads the companion .mtl files. Missing ones are reported but never block the model. */
async function readMaterials(source, companions) {
  const images = new Map();
  const wanted = [...source.matchAll(/^\s*mtllib\s+(.+?)\s*$/gm)].map((match) => baseName(match[1]));
  const files = companions.filter((file) => fileExtension(file.name) === 'mtl');
  if (!files.length) {
    const notice = wanted.length
      ? `${wanted.join(', ')} was not included, so default colors are shown. Open it together with the .obj file to get its materials.`
      : undefined;
    return { creator: null, images, notice };
  }

  const text = (await Promise.all(files.map((file) => file.text()))).join('\n');
  const creator = new MTLLoader().parse(text, '');
  const missing = new Set();
  for (const [name, info] of Object.entries(creator.materialsInfo)) {
    const texture = info.map_kd && creator.getTextureParams(info.map_kd, {});
    // Image bytes are packed as they are, so MTLLoader must not try to fetch them by URL.
    for (const key of Object.keys(info)) if (/^(map_|bump|norm|disp|refl)/.test(key)) delete info[key];
    if (!texture) continue;
    const fileName = baseName(texture.url);
    const file = companions.find((item) => item.name.toLowerCase() === fileName.toLowerCase());
    const mimeType = IMAGE_TYPES[fileExtension(fileName)];
    if (file && mimeType) images.set(name, { bytes: new Uint8Array(await file.arrayBuffer()), mimeType, scale: texture.scale, offset: texture.offset });
    else missing.add(fileName);
  }
  const notice = missing.size
    ? `Textures not loaded: ${[...missing].join(', ')}. Open the image files (PNG, JPG, WebP or BMP) together with the .obj file.`
    : undefined;
  return { creator, images, notice };
}

/** OBJ materials describe the older Phong model; this is the usual conversion to roughness. */
function toStandard({ name, color, opacity, shininess, vertexColors }, image, hasLibrary) {
  const material = new MeshStandardMaterial({
    name,
    metalness: 0,
    roughness: Math.min(1, Math.max(0.25, Math.sqrt(2 / ((shininess ?? 30) + 2)))),
    opacity,
    transparent: opacity < 1,
    vertexColors: vertexColors === true,
    side: DoubleSide, // OBJ exporters disagree on face winding
  });
  if (hasLibrary || material.vertexColors) material.color.copy(color);
  else material.color.set(NEUTRAL_COLOR);
  if (image) material.userData.baseColorImage = image;
  return material;
}

const baseName = (path) => path.split(/[\\/]/).pop();
