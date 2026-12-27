import { EXPLODE } from '../config.js';
import { fromBase64 } from '../core/bytes.js';
import { downloadBlob, registerExporter } from '../exporters/exporterRegistry.js';
import { htmlExporter } from '../exporters/htmlExporter.js';
import { projectExporter, readProjectFile } from '../exporters/projectFile.js';
import { ExplodeEditor } from '../features/explodeEditor.js';
import { buildDemoPump } from '../loaders/demoPump.js';
import { objAdapter } from '../loaders/editor/objAdapter.js';
import { occtAdapter } from '../loaders/editor/occtAdapter.js';
import { gltfAdapter, loadGlb } from '../loaders/gltfAdapter.js';
import { fileExtension, loadModelFiles, registerAdapter, supportedExtensions } from '../loaders/modelLoaderAdapter.js';
import { h } from '../ui/dom.js';
import { DropZone } from '../ui/editor/dropZone.js';
import { ExportDialog } from '../ui/editor/exportDialog.js';
import { PartForm } from '../ui/editor/partForm.js';
import { titleForm } from '../ui/editor/titleForm.js';
import { TopBar } from '../ui/editor/topBar.js';
import { describeStartError } from './standaloneShell.js';
import { ViewerApp } from './viewerApp.js';

registerAdapter(gltfAdapter);
registerAdapter(objAdapter);
registerAdapter(occtAdapter);
registerExporter(htmlExporter);
registerExporter(projectExporter);

/**
 * The editor: wraps ViewerApp and adds file opening, content editing, explode editing and export.
 */
export class EditorApp {
  editing = false;
  /** A .json project waiting for the user to pick its model file. */
  pendingProject = null;
  #dirty = false;
  #busy = false;
  /** Passed to the model adapters so long operations can say what they are doing. */
  #progress = {
    onStatus: async (message) => {
      this.busyText.textContent = message;
      await nextPaint();
    },
  };

  constructor(root) {
    this.app = new ViewerApp(root);
    const { app } = this;
    this.readOnlyBody = app.card.renderBody;

    this.topBar = new TopBar({
      onOpen: () => this.dropZone.browse(),
      onDemo: () => this.#guard(() => this.openDemo()),
      onToggleEdit: () => {
        this.setEditing(!this.editing);
        if (this.editing && !app.selected) app.toaster.show('Click a part to edit its annotation or explode direction.');
      },
      onExport: () => this.exportDialog.open(this.#exportContext()),
    });
    this.pendingBar = h('div', { class: 'pending-bar glass', hidden: true });
    this.busyText = h('span', {});
    this.busyVeil = h('div', { class: 'busy-veil', hidden: true, role: 'status' }, h('span', { class: 'spinner' }), this.busyText);
    root.append(this.topBar.element, this.pendingBar, this.busyVeil);
    app.extraObstacles.push(this.topBar.chip, this.topBar.actions, this.pendingBar);

    const accept = [...supportedExtensions().map((ext) => `.${ext}`), '.bin', '.mtl', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.json'].join(',');
    this.dropZone = new DropZone(root, { accept, onFiles: (files) => this.#guard(() => this.openFiles(files)) });
    this.exportDialog = new ExportDialog(root, (exporter, options) => this.#runExport(exporter, options));

    this.explodeEditor = new ExplodeEditor(app.viewer, app.selection);
    this.explodeEditor.on('drag', (part) => {
      this.partForm.syncOffsets(part);
      app.explode.refresh();
    });
    this.explodeEditor.on('commit', () => this.#offsetsChanged());

    this.partForm = new PartForm({
      onRecordChange: () => {
        const { selected } = app;
        app.card.setHeading(app.record(selected).name || 'Untitled part');
        app.annotations.refreshNames();
        this.#touch();
      },
      onTab: (tab) => this.#setTab(tab),
      onOffset: (part, axis, value) => {
        part.explodeOffset[axis] = value;
        this.#offsetsChanged();
        this.explodeEditor.sync();
        this.partForm.syncOffsets(part);
      },
      onResetPart: (part) => {
        app.explode.computeOffsets(app.project.explodeStrategy, [part]);
        this.#afterRecompute(part);
      },
      onRecompute: (strategy) => {
        app.project.explodeStrategy = strategy;
        app.explode.computeOffsets(strategy);
        this.#afterRecompute(app.selected);
        app.frameSubject();
      },
    });

    app.on('model', () => this.#onModel());
    app.on('select', () => this.#syncExplodeEditor());
    window.addEventListener('beforeunload', (event) => {
      if (this.#dirty) event.preventDefault();
    });
  }

  openDemo(saved = null) {
    this.pendingProject = null;
    this.app.setModel(buildDemoPump(), saved);
    this.#showPending();
  }

  /** @param {File[]} files */
  async openFiles(files) {
    const projectFile = files.find((file) => fileExtension(file.name) === 'json');
    const others = files.filter((file) => file !== projectFile);
    if (!projectFile) {
      await this.#openModel(await loadModelFiles(others, this.#progress), this.pendingProject);
      return;
    }

    const project = await readProjectFile(projectFile);
    if (project.model.kind === 'demo') {
      this.openDemo(project);
      this.app.toaster.show('Opened a project based on the sample model.', 'success');
    } else if (others.length) {
      await this.#openModel(await loadModelFiles(others, this.#progress), project);
    } else if (project.model.data) {
      const model = await loadGlb(fromBase64(project.model.data), project.model.name);
      await this.#openModel(model, project);
    } else if (this.app.model?.ref.fingerprint === project.model.fingerprint) {
      await this.#openModel(await loadGlb(this.app.model.bytes, project.model.name), project);
    } else {
      this.pendingProject = project;
      this.#showPending();
    }
  }

  setEditing(editing) {
    const { app } = this;
    this.editing = editing;
    app.root.classList.toggle('is-editing', editing);
    this.topBar.setEditing(editing);
    app.card.renderBody = editing
      ? (record, part) => this.partForm.render(record, part, app.project.explodeStrategy)
      : this.readOnlyBody;
    if (editing) app.title.setContent(...titleForm(app.project, () => this.#touch()));
    else app.title.render(app.project);
    this.#redrawCard();
    this.#syncExplodeEditor();
  }

  async #openModel(model, saved) {
    const match = this.app.setModel(model, saved);
    this.pendingProject = null;
    this.#showPending();
    if (!match) {
      const hint = this.app.assembly.parts.length > 1
        ? 'Click Explode to separate the parts.'
        : 'It is a single part, so there is nothing to explode.';
      this.app.toaster.show(`Opened ${model.ref.name}. ${hint}`, 'success');
    } else if (match.matched < match.total) {
      this.app.toaster.show(
        `Only ${match.matched} of ${match.total} saved parts matched. This may not be the model file this project was made with.`, 'error');
    } else {
      this.app.toaster.show(`Project opened, all ${match.total} parts matched.`, 'success');
    }
    if (model.notice) this.app.toaster.show(model.notice, 'warning');
  }

  #onModel() {
    const { app } = this;
    this.#dirty = false;
    this.topBar.setModel(app.model.ref, app.assembly.parts.length);
    if (this.editing) this.setEditing(true); // redraw the forms for the new project
  }

  /** Redraws the info card after a mode or tab change without moving the camera. */
  #redrawCard() {
    const { app } = this;
    if (app.selected) app.card.show(app.record(app.selected), app.selected, app.assembly.parts.length);
  }

  #setTab(tab) {
    this.partForm.tab = tab;
    this.#redrawCard();
    this.#syncExplodeEditor();
  }

  /** Shows the gizmo only while a part's explode direction is being edited. */
  #syncExplodeEditor() {
    const { app } = this;
    const active = this.editing && app.selected && this.partForm.tab === 'explode';
    const wasFollowing = app.cameraFollows;
    app.cameraFollows = !active;
    if (active) {
      if (app.explode.goal < 1) app.explode.setAmount(1, EXPLODE.toggleMs);
      this.explodeEditor.attach(app.selected);
    } else {
      this.explodeEditor.detach();
    }
    app.refreshAppearance();
    if (wasFollowing !== app.cameraFollows && app.assembly) app.frameSubject();
  }

  #offsetsChanged() {
    const { app } = this;
    app.explode.refresh();
    app.updateReach();
    app.storeOffsets();
    this.#touch();
  }

  #afterRecompute(part) {
    this.#offsetsChanged();
    this.explodeEditor.sync();
    if (part) this.partForm.syncOffsets(part);
  }

  #exportContext() {
    return { project: this.app.project, modelBytes: this.app.model.bytes };
  }

  async #runExport(exporter, options) {
    try {
      const { blob, fileName } = await exporter.run(this.#exportContext(), options);
      downloadBlob(blob, fileName);
      if (exporter === projectExporter) this.#dirty = false;
      this.app.toaster.show(`Created ${fileName}.`, 'success');
    } catch (error) {
      console.error(error);
      this.app.toaster.show(`The file could not be created. ${error.message}`, 'error');
    }
  }

  #showPending() {
    const project = this.pendingProject;
    this.pendingBar.hidden = !project;
    if (!project) return;
    this.pendingBar.replaceChildren(
      h('p', {}, 'Project "', h('strong', {}, project.title), '" uses the model ', h('strong', {}, project.model.name), '. Select that file to continue.'),
      h('button', { type: 'button', class: 'button is-primary', onclick: () => this.dropZone.browse() }, 'Select model file'),
      h('button', { type: 'button', class: 'button', onclick: () => { this.pendingProject = null; this.#showPending(); } }, 'Cancel'));
  }

  #touch() {
    this.#dirty = true;
  }

  /** Runs a file-opening action: confirms before discarding edits, shows a busy state and reports errors clearly. */
  async #guard(action) {
    if (this.#busy) return;
    if (this.#dirty && !window.confirm('Unsaved changes in the current project will be lost. Open anyway?')) return;
    this.#busy = true;
    this.busyVeil.hidden = false;
    await this.#progress.onStatus('Reading model…');
    try {
      await action();
    } catch (error) {
      console.error(error);
      this.app.toaster.show(error.message ?? String(error), 'error');
    } finally {
      this.#busy = false;
      this.busyVeil.hidden = true;
    }
  }
}

/** Lets the busy screen appear before heavy work blocks the page. */
const nextPaint = () => new Promise((resolve) => setTimeout(resolve, 30));

export function startEditor(root) {
  try {
    const editor = new EditorApp(root);
    editor.openDemo();
    return editor;
  } catch (error) {
    console.error(error);
    root.replaceChildren(h('p', { class: 'boot-error' }, describeStartError(error)));
    return null;
  }
}
