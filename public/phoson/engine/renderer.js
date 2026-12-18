// engine/renderer.js — Canvas management, viz lifecycle, compositing

import * as THREE from 'three';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.activeViz = null;
    this._rafId = null;
    this._lastTime = 0;
    this._onFrame = null; // callback(deltaTime, timestamp)

    // Single shared WebGL renderer — one context for the lifetime of the app.
    // Passed into each viz so they render through it rather than creating their
    // own. iOS Safari caps WebGL contexts at 8 system-wide and is slow to
    // release disposed ones — one context eliminates all of that.
    this.threeRenderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.threeRenderer.setPixelRatio(1);

    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    // Cap pixel ratio at 1.5 — fragment-heavy shaders at full 2× retina are
    // brutal on mobile GPUs. Visually indistinguishable at normal viewing distance.
    const dpr = Math.min(devicePixelRatio, 1.5);
    const w = Math.round(window.innerWidth  * dpr);
    const h = Math.round(window.innerHeight * dpr);
    this.canvas.width  = w;
    this.canvas.height = h;
    this.canvas.style.width  = window.innerWidth  + 'px';
    this.canvas.style.height = window.innerHeight + 'px';
    this.threeRenderer.setSize(w, h, false);
    if (this.activeViz?.onResize) {
      this.activeViz.onResize(w, h);
    }
  }

  setViz(viz) {
    if (this.activeViz) {
      this.activeViz.destroy();
    }
    // Reset shared renderer state between vizzes. EffectComposer sets
    // autoClear = false and other state that can persist and corrupt the
    // next viz's first frames if not explicitly cleared here.
    this.threeRenderer.autoClear = true;
    this.threeRenderer.clear();
    this.activeViz = viz;
    viz.init();
  }

  setFrameCallback(fn) {
    this._onFrame = fn;
  }

  // fix — initialize _lastTime to null, skip delta on first frame
  start() {
    const loop = (timestamp) => {
      const delta = this._lastTime ? timestamp - this._lastTime : 0;
      this._lastTime = timestamp;
      if (this._onFrame) this._onFrame(delta, timestamp);
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }  

  stop() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }
}
