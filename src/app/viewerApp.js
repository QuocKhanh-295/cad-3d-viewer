import { EXPLODE, MODEL_SIZE } from '../config.js';
import { Emitter } from '../core/emitter.js';
import { createProject, fromSceneOffset, mergeSavedProject, toSceneOffset } from '../core/project.js';
import { AnnotationLayer } from '../features/annotations.js';
import { SectionController } from '../features/clipping.js';
import { ExplodeController } from '../features/explode.js';
import { SelectionController } from '../features/selection.js';
import { Assembly } from '../scene/assembly.js';
import { CameraRig } from '../scene/cameraRig.js';
import { PartAppearance } from '../scene/partAppearance.js';
import { Viewer } from '../scene/viewer.js';
import { h, isTyping } from '../ui/dom.js';
import { ControlDock } from '../ui/panels/controlDock.js';
import { InfoCard } from '../ui/panels/infoCard.js';
import { OrientationPrompt } from '../ui/panels/orientationPrompt.js';
import { TitlePanel } from '../ui/panels/titlePanel.js';
import { Toaster } from '../ui/panels/toast.js';
import { ViewCluster } from '../ui/panels/viewCluster.js';

/**
 * View-only core: wires the scene, features and panels together. This is exactly what gets embedded
 * in exported HTML files, so it must never import editor code.
 *
 * Events: `model` (a new model was loaded), `select` (Part|null), `change` (project data changed).
 */
export class ViewerApp extends Emitter {
  /** @type {import('../core/project.js').Project} */
  project = null;
  /** @type {Assembly} */
  assembly = null;
  selected = null;
  /** While editing explode directions, keep the whole assembly in view instead of following the dragged part. */
  cameraFollows = true;
  /** Extra panels (the editor toolbar) that the 3D labels must avoid. */
  extraObstacles = [];

  constructor(root) {
    super();
    this.root = root;
    root.classList.add('viewer-root');
    this.stage = h('div', { class: 'stage' });
    root.append(this.stage);

    this.viewer = new Viewer(this.stage);
    this.section = new SectionController(this.viewer);
    this.selection = new SelectionController(this.viewer, this.section);

    this.title = new TitlePanel();
    this.card = new InfoCard({ onClose: () => this.select(null), onStep: (step) => this.step(step) });
    this.toaster = new Toaster();
    this.dock = new ControlDock({
      onToggleExplode: (goal) => this.explode.setAmount(goal, EXPLODE.toggleMs),
      onSlideExplode: (goal) => this.explode.setAmount(goal, EXPLODE.sliderMs),
      onToggleLabels: () => this.setLabels(!this.annotations.visible),
      onSection: (change) => this.#changeSection(change),
    });
    this.views = new ViewCluster({
      onView: (name) => this.setView(name),
      onProjection: () => this.setParallel(!this.viewer.rig.parallel),
      onReset: () => this.resetView(),
    });
    root.append(
      this.card.element,
      h('div', { class: 'bottom-bar' }, this.title.element, this.dock.element, this.views.element),
      this.toaster.element,
      new OrientationPrompt().element,
    );

    this.annotations = new AnnotationLayer(this.viewer, {
      onPick: (part) => this.select(part),
      onHover: (part) => this.selection.setHovered(part),
      obstacles: () => [this.dock.element, this.views.element, this.title.element, this.card.element, ...this.extraObstacles]
        .filter((element) => element.offsetParent !== null),
    });

    this.selection.on('pick', (part) => this.select(part));
    this.selection.on('hover', () => this.#refreshStates());
    this.section.on('change', () => this.dock.setSection(this.section));

    let last = 0;
    this.viewer.on('frame', (now) => {
      this.appearance?.update(Math.min(64, now - last));
      last = now;
      this.section.syncAppearance();
    });
    this.viewer.on('resize', ({ width }) => this.#onResize(width));
    // The CSS needs the dock's real height to place the info card right above it on phones.
    new ResizeObserver(() => root.style.setProperty('--dock-height', `${this.dock.element.offsetHeight}px`)).observe(this.dock.element);
    window.addEventListener('keydown', (event) => this.#onKey(event));

    this.views.setProjection(true);
    this.dock.setLabels(true);
    this.dock.setSection(this.section);
  }

  /**
   * Displays a model. `saved` is the stored project configuration to apply to it.
   * @param {import('../loaders/modelLoaderAdapter.js').LoadedModel} model
   * @returns {{matched: number, total: number}|null} how many parts matched, when `saved` is given
   */
  setModel(model, saved = null) {
    const assembly = new Assembly(model); // throws before the current model is touched
    this.#teardown();

    this.model = model;
    this.assembly = assembly;
    this.project = createProject(model, assembly);
    this.viewer.scene.add(assembly.group);
    this.appearance = new PartAppearance(assembly, this.viewer, this.section.planes);
    this.explode = new ExplodeController(assembly, this.viewer);

    this.explode.computeOffsets('auto');
    for (const part of assembly.parts) if (part.authoredExplode) part.explodeOffset.copy(part.authoredExplode);
    this.#storeOffsets();
    const match = saved ? mergeSavedProject(this.project, saved) : null;
    if (match) this.applyStoredOffsets();

    this.explode.on('change', (change) => this.#onExplodeChange(change));
    this.section.attach(assembly, this.explode, this.appearance);
    this.selection.attach(assembly);
    this.annotations.attach(assembly, this.explode, this.section, (part) => this.record(part).name);
    this.viewer.floor.position.y = assembly.bounds(0).min.y - 0.02;
    this.updateReach();

    this.title.render(this.project);
    this.dock.setExplode(0, 0);
    this.stageWidth = this.stage.clientWidth;
    this.viewer.rig.applyView(this.#overview('iso'));
    this.appearance.materialize();
    this.#refreshStates();
    this.emit('model', { match });
    return match;
  }

  /** Annotation record of a part. */
  record(part) {
    return this.project.parts[part.index];
  }

  select(part) {
    if (part === this.selected) return;
    this.selected = part;
    if (part) this.card.show(this.record(part), part, this.assembly.parts.length);
    else this.card.hide();
    this.#refreshStates();
    this.emit('select', part);
    this.frameSubject();
  }

  step(direction) {
    const { parts } = this.assembly;
    const from = this.selected ? this.selected.index : direction > 0 ? -1 : 0;
    this.select(parts[(from + direction + parts.length) % parts.length]);
  }

  /** Flies to the selected part, or to the whole assembly when nothing is selected. Keeps the view direction. */
  frameSubject(direction = null) {
    const { rig } = this.viewer;
    const { theta, phi } = direction ?? rig.getView();
    rig.flyTo(() => this.#subjectView(theta, phi));
  }

  setView(name) {
    this.frameSubject(CameraRig.direction(name));
  }

  resetView() {
    if (this.selected) this.select(null);
    this.setView('iso');
  }

  setParallel(parallel) {
    const { rig } = this.viewer;
    rig.parallel = parallel;
    this.views.setProjection(parallel);
    const view = rig.getView();
    const fov = rig.fov;
    rig.flyTo(() => ({ ...view, fov }));
  }

  setLabels(visible) {
    this.annotations.setVisible(visible);
    this.dock.setLabels(visible);
  }

  /** Applies the offsets stored in the project to the scene. */
  applyStoredOffsets() {
    for (const part of this.assembly.parts) toSceneOffset(this.record(part).explode, part.explodeOffset);
    this.explode.refresh();
    this.updateReach();
  }

  /** Radius that must stay drawable, so near/far never clip parts that have moved far out. */
  updateReach() {
    let reach = 60;
    for (const part of this.assembly.parts) reach = Math.max(reach, part.explodeOffset.length() + MODEL_SIZE);
    this.viewer.rig.sceneRadius = reach;
    this.viewer.rig.refreshProjection();
  }

  /** Writes the offsets used in the scene back to the project data. */
  storeOffsets() {
    this.#storeOffsets();
    this.emit('change');
  }

  refreshAppearance() {
    this.#refreshStates();
  }

  #storeOffsets() {
    for (const part of this.assembly.parts) this.record(part).explode = fromSceneOffset(part.explodeOffset);
  }

  #changeSection(change) {
    const { section } = this;
    if (change === 'toggle') section.set({ enabled: !section.enabled });
    else if (change === 'flip') section.set({ flipped: !section.flipped });
    else section.set(change);
  }

  #refreshStates() {
    const { selected } = this;
    const { hovered } = this.selection;
    this.appearance?.setStates((part) => {
      if (part === selected) return 'selected';
      if (part === hovered) return 'hover';
      if (!selected) return 'normal';
      return this.cameraFollows ? 'dimmed' : 'context';
    });
    this.annotations.setState({ selected, hovered, card: selected ? this.card.element : null });
  }

  #onExplodeChange({ from, to }) {
    const { rig } = this.viewer;
    this.dock.setExplode(to, this.explode.goal);
    if (from === to || rig.flying || !this.cameraFollows) return;
    if (this.selected) {
      rig.adjust({ shift: this.selected.center(to).sub(this.selected.center(from)) });
      return;
    }
    // Grow the frame as much as the assembly grows, preserving the viewer's relative zoom.
    const { theta, phi } = rig.getView();
    const before = rig.fit(this.assembly.corners(from), { theta, phi });
    const after = rig.fit(this.assembly.corners(to), { theta, phi });
    rig.adjust({ shift: after.target.sub(before.target), scale: after.height / before.height });
  }

  #subjectView(theta, phi) {
    const focus = this.selected && this.cameraFollows;
    const { amount } = this.explode;
    return this.viewer.rig.fit(focus ? this.selected.corners(amount) : this.assembly.corners(amount), {
      theta,
      phi,
      padding: this.#padding(),
      margin: focus ? 1.5 : 1.08,
      minHeight: focus ? MODEL_SIZE * 0.04 : undefined,
    });
  }

  #overview(name) {
    const { theta, phi } = CameraRig.direction(name);
    return this.#subjectView(theta, phi);
  }

  /** Viewport area covered by panels, so the model stays centered in the free space. */
  #padding() {
    const { clientWidth: width, clientHeight: height } = this.stage;
    const compact = width < 860;
    const cardOpen = !this.card.element.hidden;
    if (compact) {
      const above = cardOpen ? this.card.element.offsetHeight : this.title.element.offsetHeight;
      return { top: 72, right: 16, left: 16, bottom: Math.min(height * 0.64, this.dock.element.offsetHeight + above + 36) };
    }
    const bottom = this.dock.element.parentElement.offsetHeight + 24;
    return { top: 76, left: 48, right: cardOpen ? this.card.element.offsetWidth + 56 : 48, bottom: Math.min(bottom, height * 0.3) };
  }

  /** Reframes on width changes; height changes are ignored because mobile address bars keep showing and hiding. */
  #onResize(width) {
    if (!this.assembly || width === this.stageWidth) return;
    this.stageWidth = width;
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.frameSubject(), 160);
  }

  #onKey(event) {
    if (!this.assembly || event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      if (isTyping(event.target)) event.target.blur();
      else this.select(null);
      return;
    }
    if (isTyping(event.target)) return;
    const onSlider = event.target instanceof HTMLInputElement; // arrow keys then belong to the slider
    if (this.selected && !onSlider && event.key === 'ArrowRight') this.step(1);
    else if (this.selected && !onSlider && event.key === 'ArrowLeft') this.step(-1);
    else if (event.key === 'e' || event.key === 'E') this.explode.toggle();
    else if (event.key === 'l' || event.key === 'L') this.setLabels(!this.annotations.visible);
    else if (event.key === 'c' || event.key === 'C') this.#changeSection('toggle');
  }

  #teardown() {
    if (!this.assembly) return;
    if (this.selected) {
      this.selected = null;
      this.card.hide();
      this.emit('select', null);
    }
    if (this.section.enabled) this.section.set({ enabled: false });
    this.viewer.rig.cancelFlight();
    this.section.detach();
    this.explode.dispose();
    this.appearance.dispose();
    this.assembly.dispose();
    this.cameraFollows = true;
  }
}
