// vizzes/base.js — BaseViz interface all visualizations implement

export class BaseViz {
  // threeRenderer is the shared THREE.WebGLRenderer owned by engine/renderer.js.
  // Vizzes use it but must NOT call dispose() on it — the engine owns its lifetime.
  constructor(canvas, threeRenderer, audioData, config) {
    this.canvas = canvas;
    this.renderer = threeRenderer; // shared — do not dispose
    this.audioData = audioData;
    this.config = { ...this.constructor.defaultConfig(), ...config };
    this.scene = null;
    this.camera = null;
    this.composer = null;
  }

  init() { }
  update(audioData, deltaTime) { }
  onResize(width, height) { }

  destroy() {
    // Subclasses override this to dispose their own scene, composer, geometry,
    // materials, and render targets. Do NOT dispose this.renderer here —
    // it is shared across all vizzes and owned by the engine.
  }

  static defaultConfig() { return {}; }
}
