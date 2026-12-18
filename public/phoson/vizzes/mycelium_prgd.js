// vizzes/mycelium.js — Mycelium: Leave a Trace
//
// A bioluminescent, mycelial network of purple-to-cyan threads grows across a black void. 
// Central nodes form at intersections, thickening as the structure expands.
//
// The network reacts to audio: kicks trigger light pulses that surge from nodes through "synapses" 
// before fading; snares cause brief chromatic glitches. Older, darker layers gradually fade to make 
// room for bright new growth—a self-renewing palimpsest.
// 
// Aesthetic: A quiet biological intelligence revealed through rhythmic electrical events.
//
// Ribbon mesh per trail — quad strip following tip heading, tunable width
// CircleGeometry nodes at junctions — scale with weight, bloom swells them
// Pulse only from weighted junctions, travels along ribbon vertex colors
// Tail fade — dims when far from junctions

import * as THREE from 'three';
import { EffectComposer }  from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass }      from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass }      from 'three/addons/postprocessing/ShaderPass.js';
import { BaseViz }         from './base.js';

// --- Tunables ---
const SEED_COUNT        = 5;
const MAX_TRAILS        = 80;
const MAX_PTS           = 1200;   
const MAX_LIFESPAN      = 10.0;    
const STEP_SIZE         = 0.012;
const TIP_SPEED         = 0.0045;
const DRIFT             = 0.015;
const BOUNDARY          = 0.95;
const ANAST_DIST        = 0.025;
const ANAST_EVERY       = 3; // Check for junctions every X steps
const PULSE_SPEED       = 1.4;
const PULSE_WIDTH       = 0.3;

// --- Shaders ---
const MYCELIUM_SHADER = {
  uniforms: {
    uTime: { value: 0 },
    uKickTime: { value: -10 },
    uPulseOrigin: { value: 0 },
    uMaxLife: { value: MAX_LIFESPAN },
    uColorRoot: { value: new THREE.Color(0x18003a) }, 
    uColorTip: { value: new THREE.Color(0x00ffff) }
  },
  vertexShader: `
    uniform float uTime;
    uniform float uMaxLife;
    attribute float aTime;
    attribute float aDist;
    varying float vAge;
    varying float vDist;
    varying float vLife;
    void main() {
      vDist = aDist;
      vAge = uTime - aTime;
      vLife = clamp(1.0 - (vAge / uMaxLife), 0.0, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uKickTime;
    uniform float uPulseOrigin;
    uniform vec3 uColorRoot;
    uniform vec3 uColorTip;
    varying float vDist;
    varying float vLife;
    void main() {
      if (vLife <= 0.0) discard;
      float pulseFront = (uTime - uKickTime) * ${PULSE_SPEED.toFixed(2)};
      float distFromOrigin = abs(vDist - uPulseOrigin);
      float pulse = smoothstep(pulseFront - ${PULSE_WIDTH.toFixed(2)}, pulseFront, distFromOrigin) * smoothstep(pulseFront + ${PULSE_WIDTH.toFixed(2)}, pulseFront, distFromOrigin);
      vec3 baseCol = mix(uColorRoot, uColorTip, vLife);
      vec3 finalCol = baseCol * vLife + (vec3(0.5, 0.9, 1.0) * pulse * vLife * 2.2);
      gl_FragColor = vec4(finalCol, vLife);
    }
  `
};

const CA_SHADER = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uStrength; varying vec2 vUv;
    void main() {
      vec2 d = vUv - 0.5;
      gl_FragColor = vec4(
        texture2D(tDiffuse, vUv + d * uStrength).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - d * uStrength).b, 1.0);
    }`
};

// --- Spatial Grid for Junctions ---
class Grid {
  constructor(cell) { this.cell = cell; this.m = new Map(); }
  _k(x, y) { return `${Math.floor(x/this.cell)},${Math.floor(y/this.cell)}`; }
  add(x, y, data) {
    const k = this._k(x, y);
    if (!this.m.has(k)) this.m.set(k, []);
    this.m.get(k).push({ x, y, data });
  }
  near(x, y, r) {
    const out = [], c = this.cell;
    const x0 = Math.floor((x-r)/c), x1 = Math.floor((x+r)/c);
    const y0 = Math.floor((y-r)/c), y1 = Math.floor((y+r)/c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const b = this.m.get(`${cx},${cy}`);
        if (b) b.forEach(it => { if ((it.x-x)**2 + (it.y-y)**2 <= r*r) out.push(it); });
      }
    }
    return out;
  }
}

class Trail {
  constructor(scene, x, y, angle, id) {
    this.id = id; this.ptCount = 0; this._totalDist = 0;
    this._geo = new THREE.BufferGeometry();
    this._pos = new Float32Array(MAX_PTS * 6);
    this._times = new Float32Array(MAX_PTS * 2);
    this._dists = new Float32Array(MAX_PTS * 2);
    this._idx = new Uint32Array((MAX_PTS - 1) * 6);
    this._geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3).setUsage(THREE.DynamicDrawUsage));
    this._geo.setAttribute('aTime', new THREE.BufferAttribute(this._times, 1).setUsage(THREE.DynamicDrawUsage));
    this._geo.setAttribute('aDist', new THREE.BufferAttribute(this._dists, 1).setUsage(THREE.DynamicDrawUsage));
    this._geo.setIndex(new THREE.BufferAttribute(this._idx, 1));
    this._mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(MYCELIUM_SHADER.uniforms),
      vertexShader: MYCELIUM_SHADER.vertexShader, fragmentShader: MYCELIUM_SHADER.fragmentShader,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this._mesh = new THREE.Mesh(this._geo, this._mat);
    this._mesh.frustumCulled = false;
    scene.add(this._mesh);
  }
  addPoint(x, y, angle, time) {
    if (this.ptCount >= MAX_PTS) return false;
    const i = this.ptCount;
    if (i > 0) {
      const px = this._pos[(i-1)*6], py = this._pos[(i-1)*6+1];
      this._totalDist += Math.sqrt((x-px)**2 + (y-py)**2);
    }
    const hw = 0.003, ox = -Math.sin(angle)*hw, oy = Math.cos(angle)*hw;
    const v0 = i*2, v1 = i*2+1;
    this._pos.set([x+ox, y+oy, 0], v0*3); this._pos.set([x-ox, y-oy, 0], v1*3);
    this._times[v0] = this._times[v1] = time;
    this._dists[v0] = this._dists[v1] = this._totalDist;
    if (i > 0) {
      const t = (i-1)*6, a = (i-1)*2, b = (i-1)*2+1, c = i*2, d = i*2+1;
      this._idx.set([a, b, c, b, d, c], t);
    }
    this.ptCount++;
    this._geo.attributes.position.needsUpdate = true;
    this._geo.attributes.aTime.needsUpdate = true;
    this._geo.attributes.aDist.needsUpdate = true;
    this._geo.index.needsUpdate = true;
    this._geo.setDrawRange(0, (this.ptCount-1)*6);
    return true;
  }
  firePulse(time, originDist) {
    this._mat.uniforms.uKickTime.value = time;
    this._mat.uniforms.uPulseOrigin.value = originDist || 0;
  }
}

export class MyceliumViz extends BaseViz {
  constructor(canvas, audioData, config) {
    super(canvas, audioData, config);
    this._time = 0; this._tips = []; this._trails = []; this._trailIdIdx = 0;
    this._grid = new Grid(ANAST_DIST * 1.2);
    this._snarePulse = 0;
  }
  init() {
    const w = this.canvas.width, h = this.canvas.height;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setSize(w, h, false);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this._bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 1.5, 0.4, 0.1);
    this.composer.addPass(this._bloom);
    this._caPass = new ShaderPass(CA_SHADER);
    this.composer.addPass(this._caPass);
    for (let i = 0; i < SEED_COUNT; i++) this._spawnTip(0, 0, (i/SEED_COUNT)*Math.PI*2);
  }
  _spawnTip(x, y, angle) {
    if (this._trails.length >= MAX_TRAILS) return;
    const trail = new Trail(this.scene, x, y, angle, this._trailIdIdx++);
    this._trails.push(trail);
    this._tips.push({ x, y, angle, trail, alive: true, stepAcc: 0, checkAcc: 0 });
  }
  update(frame, deltaTime) {
    const dt = Math.min(deltaTime / 1000, 0.05);
    this._time += dt;
    if (frame.triggers.kick) {
      this._trails.forEach(t => { if(Math.random() > 0.3) t.firePulse(this._time, Math.random() * t._totalDist); });
      if (this._tips.length < MAX_TRAILS) {
        const parent = this._tips[Math.floor(Math.random()*this._tips.length)];
        if(parent && parent.alive) this._spawnTip(parent.x, parent.y, parent.angle + (Math.random()-0.5));
      }
    }
    this._snarePulse = frame.triggers.snare ? 1.0 : this._snarePulse * Math.pow(0.001, dt/0.1);
    this._caPass.uniforms.uStrength.value = this._snarePulse * 0.006;

    this._tips.forEach(tip => {
      if (!tip.alive) return;
      tip.angle += (Math.random() - 0.5) * DRIFT;
      const moveX = Math.cos(tip.angle) * TIP_SPEED;
      const moveY = Math.sin(tip.angle) * TIP_SPEED;
      tip.x += moveX; tip.y += moveY;

      // --- BOUNDARY REFLECTION ---
      if (Math.abs(tip.x) > BOUNDARY) { tip.angle = Math.PI - tip.angle; tip.x = Math.sign(tip.x) * BOUNDARY; }
      if (Math.abs(tip.y) > BOUNDARY) { tip.angle = -tip.angle; tip.y = Math.sign(tip.y) * BOUNDARY; }

      tip.stepAcc += TIP_SPEED;
      if (tip.stepAcc >= STEP_SIZE) {
        tip.trail.addPoint(tip.x, tip.y, tip.angle, this._time);
        tip.trail._mat.uniforms.uTime.value = this._time;
        this._grid.add(tip.x, tip.y, { trailId: tip.trail.id });
        tip.stepAcc = 0;
        
        // --- ANASTOMOSIS / JUNCTION CHECK ---
        tip.checkAcc++;
        if (tip.checkAcc >= ANAST_EVERY) {
          tip.checkAcc = 0;
          const hits = this._grid.near(tip.x, tip.y, ANAST_DIST);
          for (const hit of hits) {
            if (hit.data.trailId !== tip.trail.id) {
              // On junction: slightly deviate angle or pulse
              tip.angle += (Math.random() - 0.5) * 0.5;
              if (Math.random() > 0.9) tip.trail.firePulse(this._time, tip.trail._totalDist);
              break; 
            }
          }
        }
      }
    });
    this.composer.render();
  }
}
