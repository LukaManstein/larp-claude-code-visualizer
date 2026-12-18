// vizzes/plasma.js — Acid Warp: GPU plasma shader via Three.js

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz } from './base.js';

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
uniform float uBeatPulse;
uniform float uBeatShockwave;
uniform float uShockwaveX;      // beat origin x, 0-1 in uv space
uniform float uShockwaveY;      // beat origin y, 0-1 in uv space
uniform float uShockwaveTime;
uniform float uSnarePulse;
uniform float uPaletteOffset;
uniform vec3 uPalette[8];

varying vec2 vUv;

#define PI 3.14159265359

// ── Value noise — smoother than hash, avoids directional artifacts ──
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  // Quintic interpolation — smoother than cubic, zero first and second derivative at edges
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i + vec2(0,0)), f - vec2(0,0));
  float b = dot(hash2(i + vec2(1,0)), f - vec2(1,0));
  float c = dot(hash2(i + vec2(0,1)), f - vec2(0,1));
  float d = dot(hash2(i + vec2(1,1)), f - vec2(1,1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// ── Domain-warped FBM — the key to non-radial, genuinely flowing plasma ──
// Each octave shifts the sample point using the output of the previous one.
// The warp amounts are deliberately asymmetric (x/y different) to prevent
// circular or radial symmetry from emerging.
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  // 4 octaves, each at a prime-ish frequency multiple to avoid beating
  v += amp * vnoise(p * freq);        amp *= 0.52; freq *= 2.03;
  v += amp * vnoise(p * freq);        amp *= 0.52; freq *= 1.97;
  v += amp * vnoise(p * freq);        amp *= 0.52; freq *= 2.11;
  v += amp * vnoise(p * freq);
  return v; // roughly -0.5 to 0.5
}

float warpedFbm(vec2 p, float t) {
  // First warp — shift p by an fbm offset that evolves at its own rate
  vec2 q = vec2(
    fbm(p + vec2(0.0, 0.0) + t * 0.031),
    fbm(p + vec2(5.2, 1.3) + t * 0.027)
  );
  // Second warp — shift by q, producing the folded, creased look of real plasma
  vec2 r = vec2(
    fbm(p + 3.5 * q + vec2(1.7, 9.2) + t * 0.019),
    fbm(p + 3.5 * q + vec2(8.3, 2.8) + t * 0.023)
  );
  // Sample final field — the two-warp domain deformation gives fluid creases
  return fbm(p + 4.0 * r + t * 0.015);
}

// ── Palette ──
vec3 palette(float t, vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec3 c4, vec3 c5, vec3 c6, vec3 c7) {
  t = fract(t);
  float s = t * 7.0;
  int i = int(s);
  float f = fract(s);
  // Smoothstep for soft color transitions
  f = f * f * (3.0 - 2.0 * f);
  vec3 colors[8];
  colors[0] = c0; colors[1] = c1; colors[2] = c2; colors[3] = c3;
  colors[4] = c4; colors[5] = c5; colors[6] = c6; colors[7] = c7;
  if (i == 0) return mix(colors[0], colors[1], f);
  if (i == 1) return mix(colors[1], colors[2], f);
  if (i == 2) return mix(colors[2], colors[3], f);
  if (i == 3) return mix(colors[3], colors[4], f);
  if (i == 4) return mix(colors[4], colors[5], f);
  if (i == 5) return mix(colors[5], colors[6], f);
  return mix(colors[6], colors[7], f);
}

void main() {
  vec2 uv = vUv;                         // 0..1, no centering — use full canvas
  vec2 uvC = uv - 0.5;                   // centered only for shockwave distance
  vec2 aspect = vec2(1.777, 1.0);        // 16:9

  // Scale into a range that produces good-sized plasma structures
  // 1.8 gives structures roughly 1/3 the screen width — feels open, not busy
  vec2 p = uv * aspect * 1.8;

  // Audio gently shifts the base time rate — not speed directly, which causes jerk
  // Bass adds a small constant offset to how fast the domain evolves
  // This means the *rate of change* of audio barely moves the warp, not the warp itself
  float audioTimeShift = uBass * 0.4 + uAmplitude * 0.2;
  float t = uTime + audioTimeShift;

  float field = warpedFbm(p, t);  // roughly -0.5 to 0.5

  // ── Shockwave — fired from a random canvas position, not always center ──
  vec2 shockOrigin = vec2(uShockwaveX, uShockwaveY) - 0.5;
  shockOrigin *= aspect;
  float shockDist = length(uvC * aspect - shockOrigin);
  float shockRadius = uShockwaveTime * 1.4;
  float shockRing = exp(-pow((shockDist - shockRadius) / 0.3, 2.0));
  float shockEffect = shockRing * uBeatShockwave * 0.4;
  // Shockwave ripples the field value — displaces it, doesn't add radial color
  field += shockEffect * 0.3;

  // ── Map field to 0..1 with soft crushing into black ──
  // field is -0.5..0.5, so field+0.5 is 0..1
  float fieldN = field + 0.5;

  // Soft power curve: push dark values toward zero (more black space),
  // but don't hard-clip. pow() exponent > 1 = more darkness.
  // Using a smooth version: no threshold discontinuity.
  // 1.8 gives generous black space; adjust up for more black, down for less.
  fieldN = pow(clamp(fieldN, 0.0, 1.0), 1.8);

  // Beat adds a gentle lift to the whole field brightness — not a swell from center
  // It raises all lit areas uniformly, so the whole frame brightens briefly
  fieldN = fieldN + uBeatPulse * 0.12 * fieldN; // only lifts pixels that are already lit

  // ── Snare: chromatic aberration — offset r/b channels along a consistent axis ──
  // Use a fixed oblique axis (not radial from center) to avoid feeling centered
  vec2 aberAxis = normalize(vec2(0.7, 0.4));
  float snareAb = uSnarePulse * 0.022;
  float kickAb  = uBeatPulse  * 0.006;
  float totalAb = snareAb + kickAb;

  // Sample field at offset positions for r and b channels
  float fieldR = warpedFbm(p + aberAxis * totalAb * aspect * 1.8, t) + 0.5;
  float fieldB = warpedFbm(p - aberAxis * totalAb * aspect * 1.8, t) + 0.5;
  fieldR = pow(clamp(fieldR, 0.0, 1.0), 1.8);
  fieldB = pow(clamp(fieldB, 0.0, 1.0), 1.8);

  // ── Palette lookup ──
  vec3 colC = palette(fieldN  + uPaletteOffset,
    uPalette[0], uPalette[1], uPalette[2], uPalette[3],
    uPalette[4], uPalette[5], uPalette[6], uPalette[7]);
  vec3 colR = palette(fieldR + uPaletteOffset,
    uPalette[0], uPalette[1], uPalette[2], uPalette[3],
    uPalette[4], uPalette[5], uPalette[6], uPalette[7]);
  vec3 colB = palette(fieldB + uPaletteOffset,
    uPalette[0], uPalette[1], uPalette[2], uPalette[3],
    uPalette[4], uPalette[5], uPalette[6], uPalette[7]);

  vec3 col = colC;
  col.r = mix(col.r, colR.r, min(totalAb * 40.0, 0.6));
  col.b = mix(col.b, colB.b, min(totalAb * 40.0, 0.6));

  // ── Single multiply fade into black — fieldN IS the fade ──
  // No separate smoothstep gate needed; the pow() above already handles the
  // smooth crush to zero. Multiplying col by fieldN makes black areas black.
  col *= fieldN * 2.2; // 2.2 compensates for the darkening from pow(1.8)

  // Shockwave brightens the ring region — gated by fieldN so black stays black
  col += shockEffect * 0.6 * fieldN;

  gl_FragColor = vec4(col, 1.0);
}
`;

export class PlasmaViz extends BaseViz {
  constructor(canvas, audioData, config) {
    super(canvas, audioData, config);
    this._time = 0;
    this._beatPulse = 0;
    this._snarePulse = 0;
    this._paletteOffset = 0;
    this._beatShockwave = 0;
    this._shockwaveTime = 0;
    this._shockwaveX = 0.5;
    this._shockwaveY = 0.5;
    // Smoothed audio
    this._sBass = 0;
    this._sMid = 0;
    this._sHigh = 0;
    this._sAmplitude = 0;
  }

  static defaultConfig() {
    return {
      colors: {
        // Triadic: deep teal / burnt amber / dusty violet
        palette: [
          '#051c22', // near-black teal base
          '#0a4455', // dark teal
          '#0d7a8a', // mid teal
          '#00c8e0', // bright cyan highlight
          '#1a0800', // near-black amber base
          '#4a2200', // dark amber
          '#c86400', // rich amber
          '#ff9500', // bright orange-gold highlight
        ],
        background: '#000000',
      },
      postFx: {
        bloomStrength: 0.8,
        bloomThreshold: 0.4,
        bloomRadius: 0.7,
      },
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

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const palette = this.config.colors.palette.map(h => this._hexToVec3(h));
    while (palette.length < 8) palette.push(palette[palette.length - 1]);

    this._uniforms = {
      uTime:           { value: 0 },
      uBass:           { value: 0 },
      uMid:            { value: 0 },
      uHigh:           { value: 0 },
      uAmplitude:      { value: 0 },
      uBeatPulse:      { value: 0 },
      uBeatShockwave:  { value: 0 },
      uShockwaveX:     { value: 0.5 },
      uShockwaveY:     { value: 0.5 },
      uShockwaveTime:  { value: 0 },
      uSnarePulse:     { value: 0 },
      uPaletteOffset:  { value: 0 },
      uPalette:        { value: palette.slice(0, 8) },
    };

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: this._uniforms,
    });

    this.scene.add(new THREE.Mesh(geometry, material));

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const cfg = this.config.postFx;
    this._bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      cfg.bloomStrength,
      cfg.bloomRadius,
      cfg.bloomThreshold
    );
    this.composer.addPass(this._bloomPass);
  }

  update(audioData, deltaTime) {
    const dt = deltaTime / 1000;
    this._time += dt;

    // Smooth audio — same attack/decay scheme as before
    const attack = 1.0 - Math.pow(0.05, dt * 20);
    const decay  = 1.0 - Math.pow(0.05, dt * 4);
    const lerpTo = (cur, target) => cur + (target - cur) * (target > cur ? attack : decay);
    this._sBass      = lerpTo(this._sBass,      audioData.bass);
    this._sMid       = lerpTo(this._sMid,       audioData.mid);
    this._sHigh      = lerpTo(this._sHigh,      audioData.high);
    this._sAmplitude = lerpTo(this._sAmplitude, audioData.amplitude);

    // Palette drifts slowly — high energy nudges it slightly
    this._paletteOffset += dt * (0.025 + this._sHigh * 0.015);

    // Beat: fire shockwave from a random point on the canvas
    if (audioData.beat) {
      this._beatPulse     = 1.0;
      this._beatShockwave = 1.0;
      this._shockwaveTime = 0;
      // Random origin — distributed across canvas, not always center
      this._shockwaveX = 0.2 + Math.random() * 0.6;
      this._shockwaveY = 0.2 + Math.random() * 0.6;
    } else {
      this._beatPulse     *= 0.80;
      this._beatShockwave *= 0.94;
      this._shockwaveTime += dt;
    }

    // Snare: fast decay
    if (audioData.snare) {
      this._snarePulse = 1.0;
    } else {
      this._snarePulse *= 0.65;
    }

    // Bloom: dark at rest, punches bright on kick/snare
    this._bloomPass.strength  = this.config.postFx.bloomStrength + this._beatPulse * 0.6 + this._snarePulse * 0.3;
    this._bloomPass.threshold = this.config.postFx.bloomThreshold - this._beatPulse * 0.25 - this._snarePulse * 0.15;

    this._uniforms.uTime.value          = this._time;
    this._uniforms.uBass.value          = this._sBass;
    this._uniforms.uMid.value           = this._sMid;
    this._uniforms.uHigh.value          = this._sHigh;
    this._uniforms.uAmplitude.value     = this._sAmplitude;
    this._uniforms.uBeatPulse.value     = this._beatPulse;
    this._uniforms.uBeatShockwave.value = this._beatShockwave;
    this._uniforms.uShockwaveX.value    = this._shockwaveX;
    this._uniforms.uShockwaveY.value    = this._shockwaveY;
    this._uniforms.uShockwaveTime.value = this._shockwaveTime;
    this._uniforms.uSnarePulse.value    = this._snarePulse;
    this._uniforms.uPaletteOffset.value = this._paletteOffset;

    this.composer.render();
  }

  onResize(width, height) {
    if (!this.renderer) return;
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
  }

  destroy() {
    if (this.renderer) this.renderer.dispose();
  }
}
