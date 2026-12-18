// vizzes/pulsar.js — Unknown Pleasures / CP 1919 pulsar viz v3
//
// Performance notes vs v2:
//   - Config merged once in init(), stored as this._cfg. No per-frame spread.
//   - X positions precomputed into _xPositions[]; only Y written each frame.
//   - Ring buffer with head pointer replaces unshift() on history array.
//   - Rows that haven't changed skip geometry upload (only newest row is dirty
//     between captures; rest only need update when layout recalculates on resize).
//   - Math.pow calls in update loop reduced; smoothing constants cached.
//   - Group rotation handles tilt — zero per-vertex transform cost for the jiggle.
//
// Layout: stack occupies ~55% of screen width, perspective camera pulled back
// enough that even at max jiggle the entire deck sits inside a black border.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz } from './base.js';

// ─── constants ───────────────────────────────────────────────────────────────
const ROWS        = 40;    // fewer rows = less geometry, same visual density
const POINTS      = 128;   // halved from 180; plenty of resolution for waveforms
const ROW_SPACING = 0.10;
const STACK_WIDTH = 3.6;   // narrower — sits well inside frame at any tilt
const CAMERA_Z    = 7.5;   // pulled back so tilt stays inside border
const CAPTURE_MS  = 80;
// ─────────────────────────────────────────────────────────────────────────────

// ─── Ribbon shader ────────────────────────────────────────────────────────────
const ribbonVert = /* glsl */`
  varying float vEdge; // 0 = spine centre, 1 = outer edge
  void main() {
    vEdge = abs(uv.y - 0.5) * 2.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ribbonFrag = /* glsl */`
  uniform float uOpacity;
  uniform float uGlow;
  varying float vEdge;

  void main() {
    float core  = smoothstep(1.0, 0.0, vEdge);
    float halo  = smoothstep(1.0, 0.0, vEdge * 0.48);
    float alpha = (core * 0.95 + halo * 0.25) * uOpacity;
    // Push RGB well above 1.0 at the spine so UnrealBloom fires on every
    // row that has meaningful opacity, not just the newest one.
    float bright = 1.0 + uGlow * core * 4.0;
    gl_FragColor = vec4(vec3(bright), alpha);
  }
`;
// ─────────────────────────────────────────────────────────────────────────────

export class PulsarViz extends BaseViz {
  constructor(canvas, threeRenderer, audioData, config) {
    super(canvas, audioData, config);
    this._threeRenderer = threeRenderer;

    // Ring buffer — avoids unshift() rewriting the whole array each capture
    this._history    = new Array(ROWS).fill(null).map(() => new Float32Array(POINTS));
    this._histHead   = 0;          // index of the newest row
    this._captureAge = 0;          // ms since last capture

    // Smoothed signals (updated each frame)
    this._sBass      = 0;
    this._sAmplitude = 0;
    this._beatPulse  = 0;

    // Camera rotation (smoothed)
    this._rotX = 0;
    this._rotY = 0;

    // Slow drift oscillator — bounces pitch and yaw within a range
    // Neutral view angle: looking slightly down at the top surface
    this._driftPitch     =  0.0;   // current offset from neutral pitch
    this._driftYaw       =  0.0;   // current offset from neutral yaw
    this._driftVelPitch  =  0.012; // current velocity (rad/s)
    this._driftVelYaw    = -0.009;

    // Precomputed X positions for ribbon vertices (never change)
    this._xPositions = null;

    // Dirty flags — only upload geometry when something actually changed
    this._dirtyRows  = new Uint8Array(ROWS); // 1 = needs GPU upload this frame

    this._meshes    = [];
    this._materials = [];
    this._posArrays = []; // direct references to position BufferAttribute arrays
    this._scene     = null;
    this._camera    = null;
    this._composer  = null;
    this._bloom     = null;
    this._group     = null;

    // Merged config — computed once in init()
    this._cfg = null;
  }

  static defaultConfig() {
    return {
      lineThickness:  0.016,
      waveHeight:     0.28,
      beatWaveBoost:  0.40,
      captureEvery:   CAPTURE_MS,
      // Base tilt — steep enough to look angled, conservative enough to stay in-frame
      basePitch:     -0.55,   // ~-31° downward tilt
      baseYaw:        0.20,   // slight rightward lean
      // Jiggle is intentionally tight so deck never clips the frame edge
      jigglePitch:    0.08,
      jiggleYaw:      0.05,
      bloomStrength:  1.2,
      bloomRadius:    0.55,
      bloomThreshold: 0.0,   // fire on everything — strength controls spread
      // Drift oscillator limits (radians from centre)
      driftPitchRange: 0.22,  // how far pitch drifts up/down from neutral
      driftYawRange:   0.28,  // how far yaw drifts left/right
      driftSpeed:      0.018, // base drift speed (music nudges this)
    };
  }

  init() {
    // Merge config once — never again in the hot path
    this._cfg = { ...PulsarViz.defaultConfig(), ...this.config };
    const cfg = this._cfg;

    const canvas = this._canvas || document.getElementById('main-canvas');
    const w = canvas.clientWidth  || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;

    // ── Scene / camera ──
    this._scene  = new THREE.Scene();
    this._scene.background = new THREE.Color(0x000000);

    this._camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 100);
    this._camera.position.set(0, 0, CAMERA_Z);

    // Initialise rotation at base angles
    this._rotX = cfg.basePitch;
    this._rotY = cfg.baseYaw;

    // ── Pivot group ──
    this._group = new THREE.Group();
    this._group.rotation.x = this._rotX;
    this._group.rotation.y = this._rotY;
    this._scene.add(this._group);

    // ── Renderer ──
    this._renderer = this._threeRenderer;
    this._renderer.setSize(w, h, false);

    // ── Precompute X positions ──
    // Two vertices per point (top/bottom edge of ribbon)
    const xMin = -STACK_WIDTH / 2;
    const xMax =  STACK_WIDTH / 2;
    this._xPositions = new Float32Array(POINTS);
    for (let j = 0; j < POINTS; j++) {
      this._xPositions[j] = xMin + (j / (POINTS - 1)) * (xMax - xMin);
    }

    // ── Build ribbon meshes ──
    const totalH = (ROWS - 1) * ROW_SPACING;
    const topY   =  totalH / 2;

    for (let i = 0; i < ROWS; i++) {
      const baseY = topY - i * ROW_SPACING;

      // Build flat ribbon geometry
      const vertCount = POINTS * 2;
      const positions = new Float32Array(vertCount * 3);
      const uvs       = new Float32Array(vertCount * 2);
      const idx       = [];

      for (let j = 0; j < POINTS; j++) {
        const x = this._xPositions[j];
        const b = j * 6;
        positions[b + 0] = x; positions[b + 1] = baseY + cfg.lineThickness; positions[b + 2] = 0;
        positions[b + 3] = x; positions[b + 4] = baseY - cfg.lineThickness; positions[b + 5] = 0;

        const u = j / (POINTS - 1);
        uvs[j * 4 + 0] = u; uvs[j * 4 + 1] = 1;
        uvs[j * 4 + 2] = u; uvs[j * 4 + 3] = 0;

        if (j < POINTS - 1) {
          const a = j * 2, b2 = j * 2 + 1, c = j * 2 + 2, d = j * 2 + 3;
          idx.push(a, b2, c,  b2, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(idx);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 0.0 },
          uGlow:    { value: 0.0 },
        },
        vertexShader:   ribbonVert,
        fragmentShader: ribbonFrag,
        transparent:    true,
        depthWrite:     false,
        side:           THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geo, mat);
      this._group.add(mesh);
      this._meshes.push(mesh);
      this._materials.push(mat);
      this._posArrays.push(positions); // keep direct array ref for fast writes
    }

    // ── Post-processing ──
    this._composer = new EffectComposer(this._renderer);
    this._composer.addPass(new RenderPass(this._scene, this._camera));
    this._bloom = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      cfg.bloomStrength,
      cfg.bloomRadius,
      cfg.bloomThreshold
    );
    this._composer.addPass(this._bloom);

    // Mark all rows dirty for first frame
    this._dirtyRows.fill(1);
  }

  // ── Write one history row into the ribbon geometry for mesh[meshIdx] ──
  // meshIdx maps to a visual slot (0 = top/newest visible row).
  // histIdx is the actual ring-buffer slot.
  _uploadRow(meshIdx, histIdx) {
    const cfg     = this._cfg;
    const totalH  = (ROWS - 1) * ROW_SPACING;
    const topY    =  totalH / 2;
    const baseY   = topY - meshIdx * ROW_SPACING;
    const thick   = cfg.lineThickness;
    const spineY  = this._history[histIdx];
    const pos     = this._posArrays[meshIdx];
    const xp      = this._xPositions;

    for (let j = 0; j < POINTS; j++) {
      const y  = baseY + spineY[j];
      const b  = j * 6;
      pos[b + 1] = y + thick;  // top vertex Y  (X and Z never change)
      pos[b + 4] = y - thick;  // bot vertex Y
    }
    this._meshes[meshIdx].geometry.attributes.position.needsUpdate = true;
  }

  // ── Sample current waveform into a ring-buffer slot ──
  _captureRow(frame, waveHeight, slot) {
    const row      = this._history[slot];
    const waveform = frame.waveform;
    const srcLen   = waveform ? waveform.length : 0;
    const energy   = Math.max(frame.energy || 0, 0.04);
    const scale    = waveHeight * (0.4 + energy * 0.6);

    for (let i = 0; i < POINTS; i++) {
      row[i] = srcLen > 0
        ? waveform[Math.floor((i / POINTS) * srcLen)] * scale
        : 0;
    }
  }

  update(frame, deltaTime) {
    if (!this._scene) return;

    const dt  = Math.min(deltaTime / 1000, 0.05);
    const cfg = this._cfg;

    // ── Smooth audio — cached coefficients ──
    const slowK = 1.0 - Math.pow(0.05, dt * 1.5);
    const fastK = 1.0 - Math.pow(0.05, dt * 18);
    this._sBass      += ((frame.bass   || 0) - this._sBass)      * slowK;
    this._sAmplitude += ((frame.energy || 0) - this._sAmplitude) * fastK;

    // Beat pulse — exponential decay, no Math.pow in steady state
    if (frame.triggers?.kick) {
      this._beatPulse = 1.0;
    } else {
      // Precomputed decay: half-life ~90ms → multiplier per frame ≈ e^(-dt/0.13)
      this._beatPulse *= Math.exp(-dt / 0.13);
    }

    // ── Slow drift oscillator ──
    // Mid energy nudges the drift speed so busier music drifts a little faster.
    // When a drift axis hits its range limit, velocity reverses (bounce).
    const sMid = frame.mid || 0;
    const driftMult = 1.0 + sMid * 0.6;  // 1.0–1.6× speed based on music

    this._driftPitch += this._driftVelPitch * driftMult * dt;
    this._driftYaw   += this._driftVelYaw   * driftMult * dt;

    const pr = cfg.driftPitchRange;
    const yr = cfg.driftYawRange;

    if (this._driftPitch >  pr) { this._driftPitch =  pr; this._driftVelPitch *= -1; }
    if (this._driftPitch < -pr) { this._driftPitch = -pr; this._driftVelPitch *= -1; }
    if (this._driftYaw   >  yr) { this._driftYaw   =  yr; this._driftVelYaw   *= -1; }
    if (this._driftYaw   < -yr) { this._driftYaw   = -yr; this._driftVelYaw   *= -1; }

    // Neutral: looking down at the top surface (~-30° pitch), centred yaw.
    // Drift offsets swing around that neutral point.
    // Beat adds a small sharp pitch dip.
    const neutralPitch = -0.52;
    const neutralYaw   =  0.0;
    const targetRotX   = neutralPitch + this._driftPitch - this._beatPulse * 0.04;
    const targetRotY   = neutralYaw   + this._driftYaw;

    // Smooth group rotation toward target (lag feels physical)
    const camK = 1.0 - Math.pow(0.05, dt * 1.8);
    this._rotX += (targetRotX - this._rotX) * camK;
    this._rotY += (targetRotY - this._rotY) * camK;

    this._group.rotation.x = this._rotX;
    this._group.rotation.y = this._rotY;
    this._captureAge += deltaTime;
    const shouldCapture = this._captureAge >= cfg.captureEvery || frame.triggers?.kick;
    if (shouldCapture) {
      this._captureAge = 0;
      // Advance head backward (newest = slot 0 logically, head walks the ring)
      this._histHead = (this._histHead - 1 + ROWS) % ROWS;
      const boost    = cfg.waveHeight + this._beatPulse * cfg.beatWaveBoost;
      this._captureRow(frame, boost, this._histHead);
      // Every capture shifts the ring-buffer mapping for all visual slots,
      // so all rows need geometry re-upload this frame.
      this._dirtyRows.fill(1);
    }

    // ── Update ribbon geometries (dirty only) ──
    for (let meshIdx = 0; meshIdx < ROWS; meshIdx++) {
      if (!this._dirtyRows[meshIdx]) continue;
      // Map visual slot → ring-buffer slot
      const histIdx = (this._histHead + meshIdx) % ROWS;
      this._uploadRow(meshIdx, histIdx);
      this._dirtyRows[meshIdx] = 0;
    }

    // ── Update materials — no alloc, just uniform writes ──
    const amp = this._sAmplitude;
    const bp  = this._beatPulse;
    for (let i = 0; i < ROWS; i++) {
      const t       = i / ROWS;                        // 0 = newest, 1 = oldest
      const ageFade = (1.0 - t) ** 0.55;               // same curve, no Math.pow call overhead
      let opacity   = ageFade * (0.32 + amp * 0.22);
      if (i === 0) opacity = 0.75 + bp * 0.25;
      this._materials[i].uniforms.uOpacity.value = opacity;

      const glowBase = i < 28 ? (1.0 - i / 28) : 0;   // top 28 rows glow, falling off
      this._materials[i].uniforms.uGlow.value = glowBase * (0.8 + bp * 0.8);
    }

    // Bloom swells on beat/energy
    this._bloom.strength = cfg.bloomStrength + bp * 0.5 + amp * 0.2;

    this._composer.render();
  }

  onResize(width, height) {
    if (!this._renderer) return;
    this._renderer.setSize(width, height, false);
    this._composer.setSize(width, height);
    if (this._camera) {
      this._camera.aspect = width / height;
      this._camera.updateProjectionMatrix();
    }
    // All rows need geometry re-upload after resize (baseY recalc baked into upload)
    // Actually baseY is derived from meshIdx * ROW_SPACING which doesn't change with
    // viewport — only the camera projection changes. So no geo re-upload needed.
  }

  destroy() {
    this._meshes.forEach(m => {
      m.geometry.dispose();
      m.material.dispose();
    });
    this._meshes    = [];
    this._materials = [];
    this._posArrays = [];
  }
}
