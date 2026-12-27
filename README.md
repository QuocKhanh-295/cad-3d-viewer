English | [Tiếng Việt](README.vi.md)

# cad-3d-viewer

Interactive 3D exploded view web app for engineering projects.

Open a CAD model, explode the assembly, cut it with a section plane, annotate every part, then export **a single HTML file** to hand in or present. Recipients only need a browser: no internet connection and no CAD software.

Plain HTML, CSS and ES Modules. There is no build step and Node is not required.

## Getting started

1. Open this folder in VS Code and install the **Live Server** extension (Ritwick Dey).
2. Right-click `index.html` and choose **Open with Live Server**.

The Editor needs an internet connection to load Three.js and the fonts from jsDelivr. Double-clicking `index.html` does not work, because browsers block ES Modules on `file://`. Exported files don't have this limit.

Save exported files **outside** the project folder. Live Server reloads the page whenever a file appears in the folder, and unsaved edits would be lost.

**GitHub Pages:** Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`.

## Supported formats

| Format | Files | Notes |
|---|---|---|
| STEP | `.step`, `.stp` | Recommended for CAD assemblies. Keeps part names and colors |
| IGES | `.iges`, `.igs` | For software without STEP export. Loose surfaces that touch are joined into one part |
| Wavefront OBJ | `.obj`, optional `.mtl` and textures | Each object or group becomes a part. Select all files together |
| glTF | `.glb`, `.gltf` with its `.bin` and images | Opens fastest |
| Project | `.json` | Saved by this app |

`.dwg`, `.sldprt`, `.sldasm`, `.ipt`, `.iam` and similar files are proprietary formats that browsers cannot read. Export them first:

- **SolidWorks:** open the assembly, then **File → Save As → STEP**. Choose **AP214** to keep colors, and save one single file rather than one file per component.
- **AutoCAD 3D:** run `IGESEXPORT` and select the solids. `OBJ` works too where your version or a plug-in offers it.

### How STEP and IGES files are read

The CAD engine ([occt-import-js](https://github.com/kovacsv/occt-import-js), OpenCascade compiled to WebAssembly, LGPL-2.1) is about 7.6 MB. It is downloaded from jsDelivr only when you open the first STEP or IGES file, and runs in a Web Worker so the page stays responsive.

It is used **only in the Editor**. Every STEP, IGES or OBJ model is converted to GLB as soon as it is opened, and that GLB is what gets saved and exported. Exported HTML files therefore contain the geometry as base64 GLB, without WebAssembly or CAD code, and work offline.

These files don't say which way is up. STEP and IGES are treated as Z-up, except files written by SolidWorks, Inventor or Creo, which are Y-up. OBJ is treated as Y-up. If a model lies on its side, rotate it before exporting.

## Preparing a model

- **One solid, OBJ object or glTF node with a mesh is one part.** An assembly merged into a single body cannot be exploded.
- Name the parts in your CAD software or in Blender. Unnamed parts become "Part 1", "Part 2"…
- When exporting from Blender, turn **Compression** (Draco) off.

## Feature checklist

| # | Action | Expected result |
|---|---|---|
| 1 | Open the page | A sample centrifugal pump with 12 parts, in isometric view with name labels |
| 2 | Drop a `.step`, `.iges`, `.obj` or `.glb` file on the page, or click **Open file** | The model is centered and scaled to fit. A damaged file shows a message and the current model stays open |
| 3 | Click **Isometric / Front / Top / Right**, **Parallel**, **Fit all** | The camera flies to the view, switches projection, returns to the whole assembly |
| 4 | Click **Explode**, drag the 0–100% slider | Parts separate along the assembly axis with dashed guide lines |
| 5 | Click a part or its label | The part lights up, the others fade, the camera flies to it and an info card opens |
| 6 | **Edit** → click a part → **Annotation** tab | Edit name, material, specifications and function. Title and description are edited in the bottom left corner |
| 7 | **Edit** → **Explode direction** tab | Drag the X/Y/Z arrows on the model or use the sliders. Another strategy can be chosen for the whole assembly |
| 8 | **Section** → choose X/Y/Z, drag the position slider | The assembly is cut and the cut faces are hatched. The arrow button flips the side that is kept |
| 9 | **Save & export** → **Save .json**, then open that file again | Title, annotations and explode directions are restored |
| 10 | **Save & export** → **Export .html**, disconnect from the internet, double-click the file | The view-only version supports items 3, 4, 5 and 8 |
| 11 | Open the page or an exported file on a phone held upright | A prompt asks to rotate to landscape. It disappears on rotation, or with **Continue in portrait mode** for the rest of the session |

Shortcuts: `E` explode, `L` labels, `C` section, `←` `→` previous/next part, `Esc` deselect.

## Architecture

```
index.html              Editor page + import map that pins the Three.js version
styles/                 viewer.css, fonts.css (embedded in exports), editor.css (Editor only)
src/
  config.js             shared constants
  core/                 project data (pure JSON), animator, emitter, byte helpers
  loaders/              modelLoaderAdapter (format registry), gltfAdapter, gltfPacker, sample model
    editor/             occtAdapter + occtWorker (STEP, IGES), objAdapter, scenePacker (converts to GLB)
  scene/                viewer (render loop), cameraRig, assembly (parts + normalization), partAppearance
  features/             explode + explodeStrategies + explodeEditor, annotations, clipping, selection
  exporters/            exporterRegistry, projectFile (.json), htmlExporter + moduleInliner (.html)
  ui/                   panels/ (shared) and editor/ (Editor only)
  app/                  viewerApp (view-only core), editorApp (adds editing), standalone* (entry points of exports)
```

```
.step .iges .obj ─► editor adapter ─► scenePacker ─┐
                                                   ▼
.glb .gltf ─► gltfAdapter ──────────────────────► GLB ─► LoadedModel ─► Assembly ─► Viewer (draws on change)
                                                              │            ▲
                                                              ▼            │ explode · clipping · annotations · selection
.json ─────────────────────────────────────────────────► Project ◄─────────┘
                                                (title, annotations, offsets)
                                                              │
                                                              ├─► projectFile   ─► .json
                                                              └─► htmlExporter  ─► .html = viewerApp + Three.js + fonts + base64 GLB
```

`Project` is the single source of truth for the title, annotations and explode directions, and contains no Three.js objects. Offsets are relative: 1 equals the longest side of the assembly.

Two rules keep exports small and offline:

- `viewerApp` never imports Editor code or CAD parsers. Everything in `loaders/editor/` is registered by `editorApp` only.
- Modules that end up in an exported file don't use `import()` or `import.meta`. `moduleInliner` stops the export if one does.

### Extension points

| Addition | Where it plugs in |
|---|---|
| Another model format | `registerAdapter()` in `editorApp`. Build a Three.js group, pass it to `packScene()`, return `loadGlb()` |
| Explode by mating relations | `registerExplodeStrategy()`, a pure function from bounding boxes to offsets |
| 2D views, 2D sections, PDF | `registerExporter()`, the **Save & export** dialog lists it automatically |
| Cloud storage, watermark, link protection | Use `ViewerApp` as the open core and write a wrapper like `EditorApp` |

## Known limits

- Large CAD files take time to tessellate in the browser. On a laptop, a 0.4 MB STEP file with 18 parts took about 1.5 seconds and a 15 MB file with 211 parts nearly 2 minutes. Very large assemblies can run out of memory; export fewer parts or a GLB.
- The CAD engine lists the parts of nested sub-assemblies without their tree. Most files still give each part its own name, but some (multi-body parts, older Pro/ENGINEER files) name parts after the sub-assembly. Rename them under **Edit**.
- STEP assemblies that only reference external part files cannot be opened. Export the assembly as a single file.
- OBJ files have no assembly tree, only a flat list of parts. Curves and points are skipped.
- Draco-compressed GLB files and KTX2 textures are not supported. The app says so when it meets one.
- glTF animations are not played, and rigged models are shown in their rest pose.
- Automatic explode uses bounding boxes and does not know mating relations, so complex assemblies usually need a few manual corrections.
- Section hatching is only correct for closed meshes. IGES files made of open surfaces can show gaps.
- An exported file is about 1.8 MB plus 4/3 of the GLB size. The app warns above 25 MB and 100 MB.
- Exported files need a browser with import maps (Chrome/Edge 96, Firefox 108, Safari 16.4 or later). Older browsers show a message asking to update.
