import {
  AmbientLight, DirectionalLight, Mesh, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Scene, ShaderMaterial, Color, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { COLORS } from '../config.js';
import { Animator } from '../core/animator.js';
import { Emitter } from '../core/emitter.js';
import { CameraRig } from './cameraRig.js';

/**
 * The 3D stage: renderer, camera, lights, floor grid and render loop.
 * It redraws only when something changed (`invalidate`), so devices stay cool while the user is just reading.
 *
 * Events: `frame` (every frame, before drawing), `render` (right after drawing), `resize`.
 */
export class Viewer extends Emitter {
  #dirty = true;
  #rafId = 0;

  constructor(container) {
    super();
    this.container = container;

    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'stage-canvas';
    this.canvas.setAttribute('aria-label', '3D model viewport');
    container.append(this.canvas);

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(30, 1, 0.1, 1000);
    this.animator = new Animator();
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => this.invalidate());
    this.rig = new CameraRig(this.camera, this.controls, this.animator, () => this.invalidate());

    this.#buildLighting();
    this.floor = createFloorGrid();
    this.scene.add(this.floor);

    this.resizeObserver = new ResizeObserver(() => this.#resize());
    this.resizeObserver.observe(container);
    this.#resize();
    this.#rafId = requestAnimationFrame(this.#loop);
  }

  invalidate() {
    this.#dirty = true;
  }

  dispose() {
    cancelAnimationFrame(this.#rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  #loop = (now) => {
    this.#rafId = requestAnimationFrame(this.#loop);
    this.animator.update(now);
    if (!this.rig.flying) this.controls.update();
    this.emit('frame', now);
    if (!this.#dirty) return;
    this.#dirty = false;
    this.renderer.render(this.scene, this.camera);
    this.emit('render', now);
  };

  #resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.rig.resize(width, height);
    this.emit('resize', { width, height });
    this.invalidate();
  }

  #buildLighting() {
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.62;
    room.dispose();
    pmrem.dispose();

    const key = new DirectionalLight(0xffffff, 1.7);
    key.position.set(6, 12, 9);
    // A cool rim light from behind separates the model from the dark background.
    const rim = new DirectionalLight(COLORS.accent, 1.5);
    rim.position.set(-9, 5, -10);
    this.scene.add(key, rim, new AmbientLight(0x9cc7ff, 0.25));
  }
}

/** Floor grid that fades with distance; lines are antialiased with screen-space derivatives. */
function createFloorGrid() {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: 2,
    uniforms: { uColor: { value: new Color(COLORS.accent) }, uRadius: { value: 26 } },
    vertexShader: /* glsl */ `
      varying vec2 vPlane;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPlane = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uRadius;
      varying vec2 vPlane;
      float grid(float cell) {
        vec2 p = vPlane / cell;
        vec2 width = fwidth(p);
        vec2 line = abs(fract(p - 0.5) - 0.5) / max(width, 1e-5);
        float density = max(width.x, width.y);
        return (1.0 - min(min(line.x, line.y), 1.0)) * (1.0 - smoothstep(0.25, 0.6, density));
      }
      void main() {
        float fade = 1.0 - smoothstep(uRadius * 0.25, uRadius, length(vPlane));
        float alpha = (grid(1.0) * 0.10 + grid(5.0) * 0.20) * fade;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const floor = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
  floor.scale.setScalar(120);
  floor.renderOrder = -1;
  return floor;
}
