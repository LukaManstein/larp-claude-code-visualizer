// vizzes/acidwarp.js — Acid Warp: moving interference field
//
// ── DESIGN PRINCIPLES ──────────────────────────────────────────────────────
//
// STRUCTURAL PARAMETERS MUST MOVE SLOWLY.
// Any audio signal that touches ring frequency, field scale, or zero-crossing
// position will judder the entire scene if it moves fast. The smoothing for
// structural parameters uses a very slow time constant (dt * 1.5) so changes
// take ~half a second to arrive. This is breathing, not twitching.
// Fast smoothing (dt * 20) is fine for bloom and palette — those don't move
// zero-crossings so frame-to-frame variation is invisible.
//
// BRIGHTNESS AND COLOR ARE DECOUPLED.
// colorT (palette index) is driven by `rings` — the sin() of the field value.
// This means color journeys within each band from one hue at the edge toward
// a different hue at the peak center. You see topology, nested contours.
// bright is a separate power curve on abs(rings) — controls how wide the lit
// region is vs how much black surrounds it. These two are independent.
//
// BEAT IMPACT IS A PROPAGATING SHOCKWAVE RING QUEUE.
// White core: single fast-decaying gaussian at the impact point (~300ms).
//   Kept as a single value — only the most recent beat matters, it's gone fast.
// Shockwave rings: up to 4 concurrent rings stored in a queue. Each beat pushes
//   a new ring entry with its own origin, shockTime (starts at 0, counts up),
//   and glow (starts at 1, decays over ~4.5s). Rings are NEVER reset by new
//   beats — they travel independently until their glow fades below threshold.
//   This means rings from 3-4 beats ago are still rolling outward when new ones
//   launch, producing visible concentric ripples propagating across the scene.
//
// SNARE IS A CONTRAST PUSH.
// Snare steepens the brightness power curve — color islands shrink toward their
// hot centers, blacks deepen. Nothing moves spatially. Eases back over ~150ms.
//
// ───────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz } from './base.js';

const MAX_RINGS = 4;

const VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uAmplitude;

// White core — single most-recent beat, fast decay
uniform float uBeatPulse;
uniform float uBeatX;
uniform float uBeatY;

// Ring queue — up to 4 independent traveling rings
uniform float uRingX[4];
uniform float uRingY[4];
uniform float uRingTime[4];
uniform float uRingGlow[4];

uniform float uSnarePulse;
uniform float uPaletteOffset;
uniform vec3  uPalette[8];
uniform vec2  uSrc[4];
uniform float uFreq[4];

varying vec2 vUv;

#define PI  3.14159265359
#define TAU 6.28318530718

vec3 palette(float t) {
  t = fract(t);
  float s = t * 6.0;
  float f = fract(s);
  float bright = smoothstep(0.0, 0.3, f) * smoothstep(1.0, 0.7, f);
  int i = int(s);
  vec3 hue = vec3(0.0);
  if (i == 0) hue = vec3(1.0, 0.0, 0.0); // red
  if (i == 1) hue = vec3(0.0, 1.0, 0.0); // green
  if (i == 2) hue = vec3(0.0, 0.0, 1.0); // blue
  if (i == 3) hue = vec3(0.0, 1.0, 1.0); // cyan
  if (i == 4) hue = vec3(1.0, 0.0, 1.0); // magenta
  if (i == 5) hue = vec3(1.0, 1.0, 0.0); // yellow
  return hue * bright;
}

void sampleField(vec2 p, out float colorT, out float peak) {
  float field = 0.0;
  for (int i = 0; i < 4; i++) {
    field += sin(length(p - uSrc[i]) * uFreq[i] * TAU);
  }
  field += sin((p.x * 0.7 + p.y * 1.1) * 8.0 + uTime * 0.07) * 0.6;
  vec2 pc = p - vec2(0.888, 0.5);
  field += sin(atan(pc.y, pc.x) * 3.0 + length(pc) * 4.0 - uTime * 0.05) * 0.4;
  field /= 6.0;

  float rings = sin(field * PI * 2.0);
  float bright = pow(abs(rings), 1.8);

  colorT = field * 1.5;
  peak   = bright;
}

void main() {
  vec2 p = vec2(vUv.x * 1.777, vUv.y);

  float colorT, peak;
  sampleField(p, colorT, peak);

  vec3 col   = palette(colorT + uPaletteOffset);
  vec3 final = col * peak;

  // White core — most recent beat, fast decay, tight radius
  vec2  whiteOrigin = vec2(uBeatX * 1.777, uBeatY);
  float wbd2        = dot(p - whiteOrigin, p - whiteOrigin);
  float whiteCore   = clamp(exp(-wbd2 * 1800.0) * uBeatPulse * 3.0, 0.0, 1.0);
  final = mix(final, vec3(1.0), whiteCore);

  // Ring queue — 4 independent traveling rings, glow=0 slots invisible
  float ringAccum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2  rOrigin    = vec2(uRingX[i] * 1.777, uRingY[i]);
    float rDist      = length(p - rOrigin);
    float ringRadius = uRingTime[i] * 0.25;
    float ringWidth  = 0.08;
    float ringDelta  = rDist - ringRadius;
    float ring       = exp(-(ringDelta * ringDelta) / (2.0 * ringWidth * ringWidth));
    ringAccum += ring * uRingGlow[i] * 2.5;
  }
  vec3 ringColor = palette(colorT + uPaletteOffset);
  float ra = clamp(ringAccum, 0.0, 2.0);
  final = final * (1.0 + ra) + ringColor * ra * 0.4;

  gl_FragColor = vec4(final, 1.0);
}
`;

export class AcidWarpViz extends BaseViz {
  constructor(canvas, threeRenderer, audioData, config) {
    super(canvas, threeRenderer, audioData, config);
    this._time          = 0;
    this._paletteOffset = 0;

    this._beatPulse = 0;
    this._beatX     = 0.5;
    this._beatY     = 0.5;

    this._rings = [];

    this._snarePulse = 0;

    this._sBass = 0;
    this._sMid  = 0;
    this._sHigh = 0;
    this._sAmp  = 0;

    this._sources = [
      { cx: 0.45, cy: 0.30, rx: 0.35, ry: 0.22, px: 0.00, py: 1.57, sx: 0.055, sy: 0.067 },
      { cx: 1.10, cy: 0.65, rx: 0.40, ry: 0.28, px: 2.09, py: 0.52, sx: 0.038, sy: 0.049 },
      { cx: 0.85, cy: 0.25, rx: 0.30, ry: 0.35, px: 4.19, py: 3.14, sx: 0.071, sy: 0.031 },
      { cx: 0.50, cy: 0.78, rx: 0.45, ry: 0.18, px: 1.05, py: 2.62, sx: 0.044, sy: 0.059 },
    ];

    this._baseFreqs = [2.1, 2.7, 3.3, 1.9];
  }

  static defaultConfig() {
    return {
      colors: {
        palette: [
          '#ff0000', '#ff8800', '#ffff00', '#00ff00',
          '#00ffff', '#0000ff', '#ff00ff', '#ff0066',
        ],
        background: '#000000',
      },
      postFx: {
        bloomStrength:  0.6,
        bloomThreshold: 0.5,
        bloomRadius:    0.5,
      },
      paletteSpeed: 0.04,
      driftSpeed:   1.0,
    };
  }

  _hexToVec3(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return new THREE.Vector3(r, g, b);
  }

  init() {
    const w = this.canvas.width;
    const h = this.canvas.height;

    // this.renderer is the shared WebGLRenderer — do not recreate or dispose it.

    this.scene  = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const pal = this.config.colors.palette.map(h => this._hexToVec3(h));
    while (pal.length < 8) pal.push(pal[pal.length - 1]);

    this._uniforms = {
      uTime:          { value: 0 },
      uBass:          { value: 0 },
      uMid:           { value: 0 },
      uHigh:          { value: 0 },
      uAmplitude:     { value: 0 },
      uBeatPulse:     { value: 0 },
      uBeatX:         { value: 0.5 },
      uBeatY:         { value: 0.5 },
      uRingX:         { value: [0, 0, 0, 0] },
      uRingY:         { value: [0, 0, 0, 0] },
      uRingTime:      { value: [0, 0, 0, 0] },
      uRingGlow:      { value: [0, 0, 0, 0] },
      uSnarePulse:    { value: 0 },
      uPaletteOffset: { value: 0 },
      uPalette:       { value: pal.slice(0, 8) },
      uSrc:           { value: [
        new THREE.Vector2(), new THREE.Vector2(),
        new THREE.Vector2(), new THREE.Vector2(),
      ]},
      uFreq:          { value: [...this._baseFreqs] },
    };

    this._geometry = new THREE.PlaneGeometry(2, 2);
    this._material = new THREE.ShaderMaterial({
      vertexShader:   VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms:       this._uniforms,
    });
    this.scene.add(new THREE.Mesh(this._geometry, this._material));

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const cfg = this.config.postFx;
    this._bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      cfg.bloomStrength, cfg.bloomRadius, cfg.bloomThreshold
    );
    this.composer.addPass(this._bloomPass);
  }

  update(audioData, deltaTime) {
    const dt = Math.min(deltaTime / 1000, 0.05);
    this._time += dt;

    const fastAttack = 1.0 - Math.pow(0.05, dt * 20);
    const fastDecay  = 1.0 - Math.pow(0.05, dt * 4);
    const fastLerp   = (cur, tgt) => cur + (tgt - cur) * (tgt > cur ? fastAttack : fastDecay);
    const slowAttack = 1.0 - Math.pow(0.05, dt * 1.5);
    const slowDecay  = 1.0 - Math.pow(0.05, dt * 1.0);
    const slowLerp   = (cur, tgt) => cur + (tgt - cur) * (tgt > cur ? slowAttack : slowDecay);

    this._sBass = fastLerp(this._sBass, audioData.bass);
    this._sMid  = slowLerp(this._sMid,  audioData.mid);
    this._sHigh = fastLerp(this._sHigh, audioData.high);
    this._sAmp  = fastLerp(this._sAmp,  audioData.energy);

    const driftMult = this.config.driftSpeed * (1.0 + this._sBass * 0.15);
    for (let i = 0; i < 4; i++) {
      const s = this._sources[i];
      s.px += s.sx * driftMult * dt;
      s.py += s.sy * driftMult * dt;
      this._uniforms.uSrc.value[i].set(
        s.cx + Math.cos(s.px) * s.rx,
        s.cy + Math.sin(s.py) * s.ry
      );
    }

    const freqScale = 1.0 + this._sMid * 0.12;
    for (let i = 0; i < 4; i++) {
      this._uniforms.uFreq.value[i] = this._baseFreqs[i] * freqScale;
    }

    this._paletteOffset += dt * (this.config.paletteSpeed + this._sHigh * 0.02);

    if (audioData.triggers.kick) {
      this._beatPulse = 1.0;
      const x = 0.15 + Math.random() * 0.7;
      const y = 0.15 + Math.random() * 0.7;
      this._beatX = x;
      this._beatY = y;
      this._rings.push({ x, y, shockTime: 0, glow: 1.0 });
      if (this._rings.length > MAX_RINGS) this._rings.shift();
    } else {
      this._beatPulse *= Math.pow(0.001, dt / 0.3);
    }

    for (const r of this._rings) {
      r.shockTime += dt;
      r.glow *= Math.pow(0.001, dt / 8.0);
    }
    this._rings = this._rings.filter(r => r.glow > 0.001);

    if (audioData.triggers.snare) {
      this._snarePulse = 1.0;
    } else {
      this._snarePulse *= Math.pow(0.001, dt / 0.15);
    }

    this._bloomPass.strength  = this.config.postFx.bloomStrength;
    this._bloomPass.threshold = this.config.postFx.bloomThreshold - this._snarePulse * 0.1;

    const rx = [0, 0, 0, 0];
    const ry = [0, 0, 0, 0];
    const rt = [0, 0, 0, 0];
    const rg = [0, 0, 0, 0];
    for (let i = 0; i < this._rings.length; i++) {
      rx[i] = this._rings[i].x;
      ry[i] = this._rings[i].y;
      rt[i] = this._rings[i].shockTime;
      rg[i] = this._rings[i].glow;
    }

    this._uniforms.uTime.value          = this._time;
    this._uniforms.uBass.value          = this._sBass;
    this._uniforms.uMid.value           = this._sMid;
    this._uniforms.uHigh.value          = this._sHigh;
    this._uniforms.uAmplitude.value     = this._sAmp;
    this._uniforms.uBeatPulse.value     = this._beatPulse;
    this._uniforms.uBeatX.value         = this._beatX;
    this._uniforms.uBeatY.value         = this._beatY;
    this._uniforms.uRingX.value         = rx;
    this._uniforms.uRingY.value         = ry;
    this._uniforms.uRingTime.value      = rt;
    this._uniforms.uRingGlow.value      = rg;
    this._uniforms.uSnarePulse.value    = this._snarePulse;
    this._uniforms.uPaletteOffset.value = this._paletteOffset;

    this.composer.render();
  }

  onResize(width, height) {
    if (!this.composer) return;
    this.composer.setSize(width, height);
  }

  destroy() {
    if (this.composer) {
      this.composer.renderTarget1?.dispose();
      this.composer.renderTarget2?.dispose();
      this.composer.passes.forEach(pass => {
        pass.dispose?.();
        if (pass.renderTargetsHorizontal) pass.renderTargetsHorizontal.forEach(t => t.dispose());
        if (pass.renderTargetsVertical)   pass.renderTargetsVertical.forEach(t => t.dispose());
        if (pass.renderTargetBright)      pass.renderTargetBright.dispose();
        if (pass.fsQuad)                  pass.fsQuad.dispose();
      });
      this.composer = null;
    }
    if (this._geometry) { this._geometry.dispose(); this._geometry = null; }
    if (this._material) { this._material.dispose(); this._material = null; }
    // Do NOT dispose this.renderer — it is shared, engine owns it.
  }
}
