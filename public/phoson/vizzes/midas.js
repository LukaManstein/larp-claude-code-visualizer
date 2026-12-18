// vizzes/midas.js — Midas: liquid gold plasma shader via Three.js

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz } from './base.js';

const NUM_GLINTS = 3;

const VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// NOTE: GLSL_NUM_GLINTS must match the JS NUM_GLINTS constant above.
// GLSL doesn't see JS constants — keep these in sync manually.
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
uniform float uSnareAges[4];    // age in seconds of each hit, 999=inactive
uniform vec2 uSnareOrigins[4];  // corner origin for each hit in uv space
uniform float uPaletteOffset;
uniform vec3 uPalette[16];
uniform vec2 uGlints[${NUM_GLINTS}];
uniform float uGlintPhases[${NUM_GLINTS}];
uniform float uSpecularPulse;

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
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i + vec2(0,0)), f - vec2(0,0));
  float b = dot(hash2(i + vec2(1,0)), f - vec2(1,0));
  float c = dot(hash2(i + vec2(0,1)), f - vec2(0,1));
  float d = dot(hash2(i + vec2(1,1)), f - vec2(1,1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  v += amp * vnoise(p * freq);        amp *= 0.52; freq *= 2.03;
  v += amp * vnoise(p * freq);        amp *= 0.52; freq *= 1.97;
  v += amp * vnoise(p * freq);        amp *= 0.52; freq *= 2.11;
  v += amp * vnoise(p * freq);
  return v;
}

float warpedFbm(vec2 p, float t) {
  // Time evolves the warp *shape* via the seed offsets, not p itself.
  // Adding t to the seed vec2 rotates/shifts what the warp field looks like
  // without translating the sample point — so structures churn in place
  // rather than drifting in a consistent direction.
  vec2 q = vec2(
    fbm(p + vec2(t * 0.031, t * 0.017)),
    fbm(p + vec2(5.2 + t * 0.019, 1.3 - t * 0.023))
  );
  vec2 r = vec2(
    fbm(p + 3.5 * q + vec2(1.7 - t * 0.013, 9.2 + t * 0.011)),
    fbm(p + 3.5 * q + vec2(8.3 + t * 0.021, 2.8 - t * 0.017))
  );
  return fbm(p + 4.0 * r + vec2(t * 0.015, -t * 0.011));
}

// ── Palette — 16 stops ──
vec3 palette(float t) {
  t = fract(t);
  float s = t * 15.0;
  int i = int(s);
  float f = fract(s);
  f = f * f * (3.0 - 2.0 * f); // smoothstep
  // Pick adjacent stops and mix
  vec3 a = uPalette[i];
  vec3 b = uPalette[min(i + 1, 15)];
  return mix(a, b, f);
}

void main() {
  vec2 uv = vUv;
  vec2 uvC = uv - 0.5;
  vec2 aspect = vec2(1.777, 1.0);

  vec2 p = uv * aspect * 1.8;

  float audioTimeShift = uBass * 0.4 + uAmplitude * 0.2;
  float t = uTime + audioTimeShift;

  // ── Snare ripple — water droplet rings from a random corner ──
  // Each hit has its own origin (corner) and expands independently.
  float totalRipple = 0.0;
  float rSpeed   = 0.22;
  float rWidth   = 0.014;
  float rSpacing = 0.048;
  for (int hi = 0; hi < 4; hi++) {
    float age = uSnareAges[hi];
    if (age > 5.0) continue;
    // Distance from this pixel to this hit's corner origin
    vec2 originUv = uSnareOrigins[hi];
    vec2 delta = (uv - originUv) * aspect;
    float rippleDist = length(delta);
    vec2 rippleDir = normalize(delta + vec2(0.0001));
    float envelope = exp(-age * 0.9);
    for (int ri = 0; ri < 5; ri++) {
      float ringR = age * rSpeed + float(ri) * rSpacing;
      float dist  = abs(rippleDist - ringR);
      float ring  = exp(-dist * dist / (rWidth * rWidth));
      float atten = exp(-float(ri) * 0.35);
      float spread = 1.0 / (ringR * 3.0 + 1.0);
      totalRipple += ring * atten * spread * envelope;
    }
  }
  // Ripple direction is per-pixel per-hit above; apply aggregate displacement
  // using the last active hit's direction as a proxy — good enough for displacement
  vec2 avgDir = normalize((uv - vec2(0.5)) * aspect + vec2(0.0001));
  vec2 pRippled = p + avgDir * totalRipple * 0.11 * aspect * 1.8;

  float field = warpedFbm(pRippled, t);

  // ── Shockwave — field displacement on beat ──
  vec2 shockOrigin = vec2(uShockwaveX, uShockwaveY) - 0.5;
  shockOrigin *= aspect;
  float shockDist = length(uvC * aspect - shockOrigin);
  float shockRadius = uShockwaveTime * 1.4;
  float shockRing = exp(-pow((shockDist - shockRadius) / 0.3, 2.0));
  float shockEffect = shockRing * uBeatShockwave * 0.4;
  field += shockEffect * 0.3;

  // ── Map field to 0..1 ──
  float fieldN = field + 0.5;
  // 3.0 snaps the dingy mid-range toward black — field is either dark or a
  // real color, not desaturated mud. Raise multiplier to compensate.
  fieldN = pow(clamp(fieldN, 0.0, 1.0), 3.0);

  // ── Palette mapping ──
  vec3 col = palette(fieldN * 0.92 + uPaletteOffset);

  col *= fieldN * 2.8; // vivid when colors appear, black stays black

  // Shockwave ring brightens surface where it passes
  col += shockEffect * 0.6 * fieldN;

  // ── Specular flare on beat — peaks catch the light ──
  float peakMask = smoothstep(0.72, 1.0, fieldN);
  col += vec3(1.0, 0.95, 0.75) * peakMask * uSpecularPulse * 1.4;

  // ── Glint points ──
  vec3 glintColor = vec3(1.0, 0.98, 0.88);
  for (int gi = 0; gi < ${NUM_GLINTS}; gi++) {
    vec2 gPos = uGlints[gi];
    vec2 gd = (uv - gPos) * aspect * 1.8;
    float gdx = abs(gd.x);
    float gdy = abs(gd.y);
    float core = exp(-dot(gd, gd) / 0.0012);
    float armX = exp(-gdy * gdy / 0.00008) * exp(-gdx * gdx / 0.006);
    float armY = exp(-gdx * gdx / 0.00008) * exp(-gdy * gdy / 0.006);
    float star = core + (armX + armY) * 0.5;
    col += glintColor * star * uSpecularPulse * uGlintPhases[gi];
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export class MidasViz extends BaseViz {
  constructor(canvas, threeRenderer, audioData, config) {
    super(canvas, threeRenderer, audioData, config);
    this._time = 0;
    this._beatPulse = 0;
    this._snarePulse = 0;
    this._paletteOffset = 0;
    this._beatShockwave = 0;
    this._shockwaveTime = 0;
    this._shockwaveX = 0.5;
    this._shockwaveY = 0.5;
    this._specularPulse = 0;
    // Ring buffer of snare hit ages — 4 slots, 999 = inactive
    this._snareAges = [999, 999, 999, 999];
    this._snareOrigins = [
      new THREE.Vector2(0, 0), new THREE.Vector2(0, 0),
      new THREE.Vector2(0, 0), new THREE.Vector2(0, 0),
    ];
    this._snareSlot = 0;
    this._glints = Array.from({ length: NUM_GLINTS }, () => new THREE.Vector2(0.5, 0.5));
    this._glintPhases = Array.from({ length: NUM_GLINTS }, () => 1.0);
    this._sBass = 0;
    this._sMid = 0;
    this._sHigh = 0;
    this._sAmplitude = 0;
  }

  static defaultConfig() {
    return {
      colors: {
        // 16 stops — room to sculpt properly.
        // Structure: void → bronze rising → bronze peak → bronze fading →
        //            dark gap → gold rising → gold peak → gold fading → void (seam)
        // All darks are pure warm-black (red channel only, no green) to kill the olive cast.
        palette: [
          '#050200', //  0: void — near-pure black, warm tint
          '#0e0500', //  1: deep shadow — just a breath of warmth
          '#2a0e00', //  2: bronze stirring in the deep
          '#5a2200', //  3: dark bronze emerging
          '#8c3d00', //  4: bronze mid — getting hotter
          '#c85800', //  5: bronze surface — saturated copper-orange
          '#e06a00', //  6: bronze peak — hot, glowing orange
          '#7a3200', //  7: bronze fading back, darker orange
          '#1a0800', //  8: dark gap — black with orange memory
          '#050200', //  9: void again
          '#1a0c00', // 10: gold stirring
          '#4a2e00', // 11: dark gold emerging — deep amber
          '#8a6000', // 12: gold mid — rich amber
          '#c89010', // 13: gold surface — warm gold
          '#f0b820', // 14: gold peak — bright warm gold
          '#050200', // 15: void — seam back to stop 0
        ],
        background: '#000000',
      },
      postFx: {
        bloomStrength: 0.9,
        bloomThreshold: 0.45,
        bloomRadius: 0.6,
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

    // this.renderer is the shared WebGLRenderer from engine/renderer.js —
    // do not recreate it here, do not dispose it in destroy().

    this.scene  = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const palette = this.config.colors.palette.map(h => this._hexToVec3(h));
    while (palette.length < 16) palette.push(palette[palette.length - 1]);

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
      uSnareAges:      { value: [999, 999, 999, 999] },
      uSnareOrigins:   { value: this._snareOrigins },
      uPaletteOffset:  { value: 0 },
      uPalette:        { value: palette.slice(0, 16) },
      uSpecularPulse:  { value: 0 },
      uGlints:         { value: this._glints },
      uGlintPhases:    { value: this._glintPhases },
    };

    this._geometry = new THREE.PlaneGeometry(2, 2);
    this._material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: this._uniforms,
    });

    this.scene.add(new THREE.Mesh(this._geometry, this._material));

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
    const dt = Math.min(deltaTime / 1000, 0.05);
    this._time += dt;

    const attack = 1.0 - Math.pow(0.05, dt * 20);
    const decay  = 1.0 - Math.pow(0.05, dt * 4);
    const lerpTo = (cur, target) => cur + (target - cur) * (target > cur ? attack : decay);
    this._sBass      = lerpTo(this._sBass,      audioData.bass);
    this._sMid       = lerpTo(this._sMid,       audioData.mid);
    this._sHigh      = lerpTo(this._sHigh,      audioData.high);
    this._sAmplitude = lerpTo(this._sAmplitude, audioData.energy);

    this._paletteOffset += dt * (0.008 + audioData.spectralCentroid * 0.018);

    if (audioData.triggers.kick) {
      this._beatPulse     = 1.0;
      this._beatShockwave = 1.0;
      this._shockwaveTime = 0;
      this._specularPulse = 1.0;
      this._shockwaveX = 0.2 + Math.random() * 0.6;
      this._shockwaveY = 0.2 + Math.random() * 0.6;
      for (let i = 0; i < NUM_GLINTS; i++) {
        this._glints[i].set(
          0.1 + Math.random() * 0.8,
          0.1 + Math.random() * 0.8
        );
        this._glintPhases[i] = 0.4 + Math.random() * 0.6;
      }
    } else {
      this._beatPulse     *= 0.80;
      this._beatShockwave *= 0.94;
      this._shockwaveTime += dt;
      this._specularPulse *= 0.93;
    }

    if (audioData.triggers.snare) {
      this._snarePulse = 1.0;
      // Pick a random corner as the ripple origin
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
      const c = corners[Math.floor(Math.random() * 4)];
      this._snareOrigins[this._snareSlot].set(c[0], c[1]);
      this._snareAges[this._snareSlot] = 0;
      this._snareSlot = (this._snareSlot + 1) % 4;
    } else {
      this._snarePulse *= 0.65;
    }
    // Advance all active hit ages every frame
    for (let i = 0; i < 4; i++) {
      if (this._snareAges[i] < 999) this._snareAges[i] += dt;
    }

    this._bloomPass.strength  = this.config.postFx.bloomStrength;
    this._bloomPass.threshold = this.config.postFx.bloomThreshold;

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
    this._uniforms.uSnareAges.value     = this._snareAges;
    this._uniforms.uSnareOrigins.value  = this._snareOrigins;
    this._uniforms.uPaletteOffset.value = this._paletteOffset;
    this._uniforms.uSpecularPulse.value = this._specularPulse;
    this._uniforms.uGlints.value        = this._glints;
    this._uniforms.uGlintPhases.value   = this._glintPhases;

    this.composer.render();
  }

  onResize(width, height) {
    if (!this.renderer) return;
    this.composer?.setSize(width, height);
    this._bloomPass?._width  && (this._bloomPass.resolution.set(width, height));
  }

  destroy() {
    // Dispose EffectComposer render targets — GPU-resident textures that are
    // NOT cleaned up by renderer.dispose(). Every viz switch leaks these without
    // explicit disposal. UnrealBloomPass alone creates 5–7 render targets.
    if (this.composer) {
      this.composer.renderTarget1?.dispose();
      this.composer.renderTarget2?.dispose();
      this.composer.passes.forEach(pass => {
        pass.dispose?.(); // Three.js r152+ — most passes implement this
        // Explicit fallback for older Three.js / UnrealBloomPass:
        if (pass.renderTargetsHorizontal) pass.renderTargetsHorizontal.forEach(t => t.dispose());
        if (pass.renderTargetsVertical)   pass.renderTargetsVertical.forEach(t => t.dispose());
        if (pass.renderTargetBright)      pass.renderTargetBright.dispose();
        if (pass.fsQuad)                  pass.fsQuad.dispose();
      });
      // after disposing, add:
      this._geometry = null;
      this._material = null;
      this.composer = null;
    }

    if (this._geometry) this._geometry.dispose();
    if (this._material) this._material.dispose();

    // Do NOT dispose this.renderer — it is shared, engine/renderer.js owns it.
  }
}
