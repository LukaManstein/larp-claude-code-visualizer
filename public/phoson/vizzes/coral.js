// vizzes/coral.js — Deep ocean canyon tunnel viz
//
// The waveform snapshot IS the cross-section ring shape.
// POINTS waveform samples → POINTS vertices arranged around a U-canyon profile.
// Each sample's value radially displaces its vertex outward from the neutral curve.
// Rings are connected to adjacent rings with triangles → tunnel mesh.
// New ring captured every CAPTURE_MS, old rings recede into distance.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz } from './base.js';

const RINGS        = 48;
const POINTS       = 64;    // waveform samples per ring = vertices per ring
const RING_SPACING = 3.0;
const FLY_SPEED    = 6.0;   // units/sec
const CAPTURE_MS   = 60;
const HALF_WIDTH   = 5.0;
const FLOOR_Y      = -5.0;
const WALL_TOP_Y   =  4.5;
const DISP_SCALE   =  4.0;  // waveform -1..+1 → ±4 world units of radial displacement

export class CoralViz extends BaseViz {

  static defaultConfig() {
    return {
      flySpeed:      FLY_SPEED,
      captureEvery:  CAPTURE_MS,
      dispScale:     DISP_SCALE,
      beatBoost:     0.5,
      bloomStrength:  0.4,
      bloomRadius:    0.4,
      bloomThreshold: 0.2,
    };
  }

  constructor(canvas, threeRenderer, audioData, config) {
    super(canvas, audioData, config);
    this._threeRenderer = threeRenderer;
    this._cfg        = { ...CoralViz.defaultConfig(), ...(config || {}) };
    this._captureAge = 0;
    this._beatPulse  = 0;
    this._groupZ     = 0;

    // Ring buffer: each slot stores POINTS vertex positions (x,y pairs)
    // These are the ACTUAL vertex positions after waveform shaping — not raw waveform
    this._ringVerts = Array.from({ length: RINGS }, () => new Float32Array(POINTS * 2));
    this._histHead  = 0;

    // Pre-compute neutral curve and outward normals once
    this._neutral = this._buildNeutral();
    this._norms   = this._buildNormals(this._neutral);

    // Seed with flat (silent) rings
    for (let r = 0; r < RINGS; r++) {
      this._stampRing(r, new Float32Array(POINTS)); // zeros = flat neutral curve
    }
  }

  // ── Neutral U-canyon cross-section ───────────────────────────────────────
  _buildNeutral() {
    const pts = [];
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      const x = (t - 0.5) * 2.0 * HALF_WIDTH;
      const u = Math.abs(t - 0.5) * 2.0;
      const y = FLOOR_Y + (WALL_TOP_Y - FLOOR_Y) * Math.pow(u, 1.3);
      pts.push({ x, y });
    }
    return pts;
  }

  _buildNormals(pts) {
    return pts.map((p, i) => {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(POINTS - 1, i + 1)];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const len = Math.sqrt(tx * tx + ty * ty) || 1;
      let nx =  ty / len;
      let ny = -tx / len;
      if (p.x < -0.1 && nx > 0) { nx = -nx; ny = -ny; }
      if (p.x >  0.1 && nx < 0) { nx = -nx; ny = -ny; }
      if (Math.abs(p.x) <= 0.1 && ny > 0) { nx = -nx; ny = -ny; }
      return { nx, ny };
    });
  }

  // ── Stamp a waveform snapshot into a ring buffer slot ────────────────────
  // waveform: Float32Array of audio samples (-1..+1)
  // Computes final x,y vertex positions for this ring
  _stampRing(slot, waveform) {
    const verts  = this._ringVerts[slot];
    const scale  = this._cfg.dispScale * (1.0 + this._beatPulse * this._cfg.beatBoost);
    const srcLen = waveform.length;

    for (let i = 0; i < POINTS; i++) {
      const p    = this._neutral[i];
      const n    = this._norms[i];
      // Sample waveform at this point's position along the cross-section
      const src  = Math.floor((i / POINTS) * srcLen);
      const wave = srcLen > 0 ? (waveform[src] || 0) : 0;
      const disp = wave * scale;

      verts[i * 2]     = p.x + n.nx * disp;
      verts[i * 2 + 1] = p.y + n.ny * disp;
    }
  }

  // ── Build the tunnel mesh from the ring buffer ───────────────────────────
  // One big BufferGeometry: RINGS × POINTS vertices, connected ring-to-ring
  _buildMesh() {
    const R   = RINGS;
    const N   = POINTS;
    const pos = new Float32Array(R * N * 3);
    const idx = [];

    for (let r = 0; r < R; r++) {
      const histIdx = (this._histHead + r) % R;
      const verts   = this._ringVerts[histIdx];
      const z       = (r + 1) * RING_SPACING;

      for (let i = 0; i < N; i++) {
        const base    = (r * N + i) * 3;
        pos[base]     = verts[i * 2];
        pos[base + 1] = verts[i * 2 + 1];
        pos[base + 2] = z;
      }
    }

    // Connect ring r to ring r+1
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < N - 1; i++) {
        const a = r * N + i;
        const b = r * N + i + 1;
        const c = (r + 1) * N + i;
        const d = (r + 1) * N + i + 1;
        idx.push(a, b, c);
        idx.push(b, d, c);
      }
    }

    const geo     = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setIndex(idx);
    // No computeVertexNormals — flatShading does it per-face

    return geo;
  }

  // ── init ─────────────────────────────────────────────────────────────────
  init() {
    const el = this._threeRenderer.domElement;
    const w  = el.width  || el.clientWidth  || 1280;
    const h  = el.height || el.clientHeight || 720;
    const cfg = this._cfg;

    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color(0x000810);
    this._scene.fog = new THREE.FogExp2(0x000810, 0.016);

    this._camera = new THREE.PerspectiveCamera(80, w / h, 0.1, 400);
    this._camera.position.set(0, 0, 0);
    this._camera.lookAt(0, 1, 10);

    const light = new THREE.DirectionalLight(0xaaddff, 4.0);
    light.position.set(0, 20, 15);
    this._scene.add(light);
    this._scene.add(new THREE.AmbientLight(0x001830, 0.3));

    // One mesh, one material
    this._mat = new THREE.MeshPhongMaterial({
      color:       0x1a3a50,
      specular:    0x4499cc,
      shininess:   15,
      flatShading: true,
      side:        THREE.DoubleSide,
    });

    const geo   = this._buildMesh();
    this._mesh  = new THREE.Mesh(geo, this._mat);
    this._scene.add(this._mesh);

    this._composer = new EffectComposer(this._threeRenderer);
    this._composer.addPass(new RenderPass(this._scene, this._camera));
    this._bloom = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      cfg.bloomStrength,
      cfg.bloomRadius,
      cfg.bloomThreshold
    );
    this._composer.addPass(this._bloom);
  }

  // ── Update mesh positions from current ring buffer ───────────────────────
  _updateMesh() {
    const R   = RINGS;
    const N   = POINTS;
    const pos = this._mesh.geometry.attributes.position;
    const arr = pos.array;

    for (let r = 0; r < R; r++) {
      const histIdx = (this._histHead + r) % R;
      const verts   = this._ringVerts[histIdx];
      // Z is fixed per visual slot — the GROUP moves, not individual Z values
      for (let i = 0; i < N; i++) {
        const base    = (r * N + i) * 3;
        arr[base]     = verts[i * 2];
        arr[base + 1] = verts[i * 2 + 1];
        // arr[base + 2] = Z — never changes
      }
    }

    pos.needsUpdate = true;
  }

  // ── update ───────────────────────────────────────────────────────────────
  update(frame, deltaTime) {
    if (!this._scene) return;

    const dt  = Math.min(deltaTime / 1000, 0.05);
    const cfg = this._cfg;

    // Beat pulse
    if (frame.triggers?.kick) {
      this._beatPulse = 1.0;
    } else {
      this._beatPulse *= Math.exp(-dt / 0.13);
    }

    // Capture new waveform snapshot
    this._captureAge += deltaTime;
    if (this._captureAge >= cfg.captureEvery || frame.triggers?.kick) {
      this._captureAge = 0;
      // Advance head — new ring goes at the FRONT (nearest to camera = slot 0)
      this._histHead = (this._histHead - 1 + RINGS) % RINGS;
      this._stampRing(this._histHead, frame.waveform || new Float32Array(POINTS));
      this._updateMesh();
    }

    // Fly-through: slide entire mesh toward camera
    // Snap back by one spacing when we've moved a full ring — invisible because
    // ring buffer just rotated so geometry is identical
    this._groupZ += cfg.flySpeed * dt;
    if (this._groupZ >= RING_SPACING) {
      this._groupZ -= RING_SPACING;
    }
    this._mesh.position.z = this._groupZ;

    this._bloom.strength = cfg.bloomStrength + this._beatPulse * 0.3;
    this._composer.render();
  }

  onResize(width, height) {
    if (!this._camera) return;
    this._camera.aspect = width / height;
    this._camera.updateProjectionMatrix();
    this._composer.setSize(width, height);
  }

  destroy() {
    this._mesh?.geometry.dispose();
    this._mat?.dispose();
    this._composer?.dispose();
  }
}
