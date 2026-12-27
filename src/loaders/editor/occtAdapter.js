import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { formatBytes } from '../../core/bytes.js';
import { loadGlb } from '../gltfAdapter.js';
import { ModelLoadError, fileExtension } from '../modelLoaderAdapter.js';
import { packScene } from './scenePacker.js';

const FORMATS = {
  step: { name: 'STEP', signature: /ISO-10303-21/ },
  iges: { name: 'IGES', signature: /^.{72}[SBC] *\d+/m },
};

/** Placeholder names written by CAD exporters. They say nothing about the part. */
const GENERIC_NAME = /^(solid|shell|compound|compsolid|face|body|shape|none|unnamed|untitled|open cascade.*)[\s._-]*\d*$/i;

/**
 * STEP and IGES don't store which way is up. These programs model with Y up, like glTF;
 * the rest of the CAD world uses Z up.
 */
const Y_UP_SOFTWARE = /solidworks|swstep|autodesk inventor|creo|pro\/engineer/i;

const NEUTRAL_COLOR = 0xa9b6c3;

/** Files above this size can take minutes, so the user is told to expect it. */
const LARGE_FILE_BYTES = 4 * 1024 * 1024;

/** @type {import('../modelLoaderAdapter.js').ModelAdapter} */
export const occtAdapter = {
  label: 'STEP / IGES',
  extensions: ['step', 'stp', 'iges', 'igs'],
  async load(main, _companions, { onStatus }) {
    const format = /^i/.test(fileExtension(main.name)) ? 'iges' : 'step';
    const { name, signature } = FORMATS[format];
    const head = await main.slice(0, 8192).text();
    // Checked before the 7.6 MB engine is downloaded, so a wrong file fails immediately.
    if (!signature.test(head)) {
      throw new ModelLoadError(`${main.name} is not a valid ${name} file. Export it again from your CAD software.`);
    }

    await onStatus('Loading CAD engine… (7.6 MB, first time only)');
    const wait = main.size > LARGE_FILE_BYTES ? ` ${formatBytes(main.size)} is a large CAD file, this can take a few minutes.` : '';
    const cad = await parseInWorker(format, await main.arrayBuffer(), () => onStatus(`Parsing ${name} assembly…${wait}`))
      .catch((error) => { throw explain(error, main.name, name); });

    await onStatus('Building 3D model…');
    const root = buildScene(cad);
    if (!Y_UP_SOFTWARE.test(head)) root.rotation.x = -Math.PI / 2;
    return loadGlb(packScene(root), main.name);
  },
};

/** Runs one file through a short-lived worker; ending it frees the engine's memory. */
function parseInWorker(format, buffer, onParse) {
  const worker = new Worker(new URL('./occtWorker.js', import.meta.url));
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.type === 'status') onParse();
      else if (data.type === 'result') resolve(data);
      else reject(Object.assign(new Error(data.detail), { code: data.code }));
    };
    worker.onerror = (event) => reject(Object.assign(new Error(event.message ?? 'worker failed'), { code: 'crash' }));
    worker.postMessage({ format, buffer }, [buffer]);
  }).finally(() => worker.terminate());
}

function explain(error, fileName, formatName) {
  const message = {
    engine: 'The CAD engine could not be downloaded. Opening STEP and IGES files needs an internet connection.',
    unreadable: `${fileName} could not be read. The file may be corrupted or incomplete; export it again from your CAD software.`,
    empty: `${fileName} contains no solids or surfaces. If it only references other part files, export the assembly again as one single ${formatName} file.`,
  }[error.code] ?? `The CAD engine stopped while reading ${fileName}. The file may be corrupted or too large for this browser. Try exporting fewer parts or a GLB file.`;
  return new ModelLoadError(message, { cause: error });
}

/**
 * Rebuilds the assembly tree as Three.js groups, with one Mesh per solid.
 * occt-import-js flattens nested sub-assemblies, so a solid without a name of its own takes the closest known one.
 */
function buildScene({ root, meshes }) {
  const materials = new Map();
  const materialFor = (color) => {
    const key = String(color);
    if (!materials.has(key)) {
      materials.set(key, new MeshStandardMaterial({
        // OpenCascade colors are already linear, the same as Three.js working colors.
        color: color ? new Color(...color) : new Color(NEUTRAL_COLOR),
        metalness: 0.25,
        roughness: 0.5,
        side: DoubleSide, // surface models are often open, and must stay visible from behind
      }));
    }
    return materials.get(key);
  };

  const visit = (node, inheritedName) => {
    const name = meaningful(node.name) || inheritedName;
    const group = new Group();
    group.name = node.name;
    for (const i of node.meshes) {
      const mesh = buildMesh(meshes[i], materialFor);
      const own = meaningful(meshes[i].name);
      // A single solid is the component itself; several solids are told apart by their own names.
      mesh.name = node.meshes.length === 1 ? name || own : own || name;
      group.add(mesh);
    }
    for (const child of node.children) group.add(visit(child, name));
    return group;
  };
  return visit(root, '');
}

function buildMesh({ position, normal, index, groups }, materialFor) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  if (normal) geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  else geometry.computeVertexNormals();
  groups.forEach(({ start, count }, i) => geometry.addGroup(start, count, i));
  return new Mesh(geometry, groups.map(({ color }) => materialFor(color)));
}

/** Real part names only, with the line breaks and control characters some CAD systems leave in them removed. */
function meaningful(rawName) {
  const name = rawName.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return GENERIC_NAME.test(name) ? '' : name;
}
